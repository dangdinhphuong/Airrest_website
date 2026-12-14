import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, db, freshDb } from './support/db';
import { connectDb, withTransaction } from '../database/pg';
import {
  claimFinancialOutbox,
  FinanceCoreError,
  getFinancialTrace,
  markFinancialOutboxFailed,
  markFinancialOutboxPublished,
  postFinancialJournal,
  recordFinancialEvent,
  reversePostedJournal,
  setFinanceLegalEntityContext,
} from '../services/finance/core';
import { cleanupFinanceCoreSeed, seedFinanceCore } from '../database/scripts/seedFinanceCore';

const financeTables = `finance_outbox, finance_audit_events, finance_journal_lines, finance_journals,
  finance_events, finance_periods, finance_legal_entities`;

async function setupEntity(status: 'OPEN' | 'CLOSED' = 'OPEN') {
  const entityId = randomUUID();
  const periodId = randomUUID();
  await db.query('INSERT INTO finance_legal_entities (id, entity_ref, display_name) VALUES ($1,$2,$3)', [entityId, `LE-${entityId}`, 'Synthetic test entity']);
  await db.query(
    `INSERT INTO finance_periods (id, legal_entity_id, period_key, starts_on, ends_on, status)
     VALUES ($1,$2,$3,'2026-01-01','2026-12-31',$4)`,
    [periodId, entityId, `P-${periodId}`, status],
  );
  return { entityId, periodId };
}

const makePost = (entityId: string, periodId: string, key: string = randomUUID(), amount = 201_000) => ({
  event: {
    legalEntityId: entityId,
    eventType: 'FIS01.TEST_POST',
    sourceType: 'SYNTHETIC_TEST',
    sourceId: `SRC-${key}`,
    idempotencyKey: key,
    payload: { amountMinor: amount, fixture: true },
    correlationId: `CORR-${key}`,
    occurredAt: new Date('2026-06-01T00:00:00Z'),
    effectiveAt: new Date('2026-06-01T00:00:00Z'),
  },
  financePeriodId: periodId,
  lines: [
    { accountCode: 'SYN.DEBIT', currency: 'VND', debitMinor: amount },
    { accountCode: 'SYN.CREDIT', currency: 'VND', creditMinor: amount },
  ],
  actor: { type: 'TEST', ref: 'ACTOR_FINANCE_MAKER_01' },
  requestId: `REQ-${key}`,
});

describe('FIS-01 Financial Core Neutral Kernel', () => {
  beforeAll(async () => {
    if (!process.env.RUN_DB_TESTS) return;
    await freshDb();
  });

  beforeEach(async () => {
    if (!process.env.RUN_DB_TESTS) return;
    await db.query(`TRUNCATE TABLE ${financeTables} RESTART IDENTITY CASCADE`);
  });

  afterAll(async () => {
    if (process.env.RUN_DB_TESTS) await closeDb();
  });

  it.runIf(Boolean(process.env.RUN_DB_TESTS))('FIS-TC-01 posts a balanced VND journal and preserves exact amount', async () => {
    const { entityId, periodId } = await setupEntity();
    const amount = 9_000_000_000_001;
    const result = await postFinancialJournal(makePost(entityId, periodId, 'balanced-vnd', amount));
    expect(result.duplicate).toBe(false);
    const sums = (
      await db.query<{ debit: number; credit: number }>(
        `SELECT sum(debit_minor)::bigint AS debit, sum(credit_minor)::bigint AS credit
         FROM finance_journal_lines WHERE journal_id = $1`,
        [result.journalId],
      )
    ).rows[0]!;
    expect(sums).toEqual({ debit: amount, credit: amount });
  });

  it.runIf(Boolean(process.env.RUN_DB_TESTS))('FIS-TC-02 rejects an unbalanced journal and rolls back event, journal and outbox atomically', async () => {
    const { entityId, periodId } = await setupEntity();
    const input = makePost(entityId, periodId, 'unbalanced');
    input.lines[1]!.creditMinor = 200_000;
    await expect(postFinancialJournal(input)).rejects.toThrow(/balance/i);
    expect((await db.query<{ n: number }>('SELECT count(*) AS n FROM finance_events')).rows[0]!.n).toBe(0);
    expect((await db.query<{ n: number }>('SELECT count(*) AS n FROM finance_journals')).rows[0]!.n).toBe(0);
    expect((await db.query<{ n: number }>('SELECT count(*) AS n FROM finance_outbox')).rows[0]!.n).toBe(0);
  });

  it.runIf(Boolean(process.env.RUN_DB_TESTS))('FIS-TC-03/04 duplicate and replay create one financial effect', async () => {
    const { entityId, periodId } = await setupEntity();
    const input = makePost(entityId, periodId, 'same-event');
    const first = await postFinancialJournal(input);
    await closeDb();
    await connectDb();
    const replay = await postFinancialJournal(input);
    expect(first.duplicate).toBe(false);
    expect(replay.duplicate).toBe(true);
    expect(replay.journalId).toBe(first.journalId);
    expect((await db.query<{ n: number }>('SELECT count(*) AS n FROM finance_events')).rows[0]!.n).toBe(1);
    expect((await db.query<{ n: number }>('SELECT count(*) AS n FROM finance_journals')).rows[0]!.n).toBe(1);
    expect((await db.query<{ n: number }>('SELECT count(*) AS n FROM finance_outbox')).rows[0]!.n).toBe(1);
  });

  it.runIf(Boolean(process.env.RUN_DB_TESTS))('same idempotency key with different payload is rejected', async () => {
    const { entityId, periodId } = await setupEntity();
    const first = makePost(entityId, periodId, 'payload-conflict', 100_000);
    await postFinancialJournal(first);
    const second = makePost(entityId, periodId, 'payload-conflict', 100_001);
    second.event.sourceId = first.event.sourceId;
    await expect(postFinancialJournal(second)).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
  });

  it.runIf(Boolean(process.env.RUN_DB_TESTS))('concurrent duplicate requests converge to one event, journal and outbox', async () => {
    const { entityId, periodId } = await setupEntity();
    const input = makePost(entityId, periodId, 'concurrent-same');
    const results = await Promise.all(Array.from({ length: 20 }, () => postFinancialJournal(input)));
    expect(new Set(results.map((r) => r.eventId)).size).toBe(1);
    expect(new Set(results.map((r) => r.journalId)).size).toBe(1);
    expect(results.filter((r) => !r.duplicate)).toHaveLength(1);
    expect((await db.query<{ n: number }>('SELECT count(*) AS n FROM finance_outbox')).rows[0]!.n).toBe(1);
  });

  it.runIf(Boolean(process.env.RUN_DB_TESTS))('explicit transaction rollback leaves no financial event', async () => {
    const { entityId } = await setupEntity();
    await expect(
      withTransaction(async (tx) => {
        await setFinanceLegalEntityContext(tx, entityId);
        await recordFinancialEvent(tx, {
          legalEntityId: entityId,
          eventType: 'FIS01.ROLLBACK',
          sourceType: 'SYNTHETIC_TEST',
          sourceId: 'ROLLBACK-001',
          idempotencyKey: 'rollback-001',
          payload: { rollback: true },
          occurredAt: new Date(),
          effectiveAt: new Date(),
        });
        throw new Error('intentional rollback');
      }),
    ).rejects.toThrow('intentional rollback');
    expect((await db.query<{ n: number }>('SELECT count(*) AS n FROM finance_events')).rows[0]!.n).toBe(0);
  });

  it.runIf(Boolean(process.env.RUN_DB_TESTS))('FIS-TC-05 rejects update/delete and late line mutation on POSTED journal', async () => {
    const { entityId, periodId } = await setupEntity();
    const posted = await postFinancialJournal(makePost(entityId, periodId, 'immutable'));
    await expect(db.query("UPDATE finance_journals SET memo = 'tamper' WHERE id = $1", [posted.journalId])).rejects.toThrow(/immutable/i);
    await expect(db.query('DELETE FROM finance_journals WHERE id = $1', [posted.journalId])).rejects.toThrow(/immutable/i);
    await expect(db.query('UPDATE finance_journal_lines SET debit_minor = debit_minor + 1 WHERE journal_id = $1 AND debit_minor > 0', [posted.journalId])).rejects.toThrow(/immutable/i);
    await expect(
      db.query(
        `INSERT INTO finance_journal_lines (journal_id, legal_entity_id, line_no, account_code, currency, debit_minor, credit_minor)
         VALUES ($1,$2,99,'SYN.LATE','VND',1,0)`,
        [posted.journalId, entityId],
      ),
    ).rejects.toThrow(/immutable/i);
  });

  it.runIf(Boolean(process.env.RUN_DB_TESTS))('FIS-TC-06 exact reversal swaps lines and blocks a second reversal', async () => {
    const { entityId, periodId } = await setupEntity();
    const posted = await postFinancialJournal(makePost(entityId, periodId, 'reverse-original'));
    const reversal = await reversePostedJournal({
      legalEntityId: entityId,
      originalJournalId: posted.journalId,
      financePeriodId: periodId,
      idempotencyKey: 'reverse-once',
      actor: { type: 'TEST', ref: 'ACTOR_FINANCE_CHECKER_01' },
    });
    const rows = (
      await db.query<{ lineNo: number; debitMinor: number; creditMinor: number }>(
        'SELECT line_no, debit_minor, credit_minor FROM finance_journal_lines WHERE journal_id = $1 ORDER BY line_no',
        [reversal.journalId],
      )
    ).rows;
    expect(rows).toEqual([
      { lineNo: 1, debitMinor: 0, creditMinor: 201_000 },
      { lineNo: 2, debitMinor: 201_000, creditMinor: 0 },
    ]);
    await expect(
      reversePostedJournal({
        legalEntityId: entityId,
        originalJournalId: posted.journalId,
        financePeriodId: periodId,
        idempotencyKey: 'reverse-twice',
        actor: { type: 'TEST' },
      }),
    ).rejects.toThrow();
  });

  it.runIf(Boolean(process.env.RUN_DB_TESTS))('FIS-TC-07 outbox retry reuses the same row and published rows are not reclaimed', async () => {
    const { entityId, periodId } = await setupEntity();
    const posted = await postFinancialJournal(makePost(entityId, periodId, 'outbox-retry'));
    const firstClaim = await claimFinancialOutbox(entityId, 1, 30);
    expect(firstClaim).toHaveLength(1);
    expect(firstClaim[0]!.id).toBe(posted.outboxId);
    expect(firstClaim[0]!.attempts).toBe(1);
    await markFinancialOutboxFailed(entityId, posted.outboxId, 'simulated delivery failure', 0);
    const secondClaim = await claimFinancialOutbox(entityId, 1, 30);
    expect(secondClaim[0]!.id).toBe(posted.outboxId);
    expect(secondClaim[0]!.attempts).toBe(2);
    await markFinancialOutboxPublished(entityId, posted.outboxId);
    expect(await claimFinancialOutbox(entityId, 1, 30)).toHaveLength(0);
    expect((await db.query<{ n: number }>('SELECT count(*) AS n FROM finance_outbox WHERE finance_event_id = $1', [posted.eventId])).rows[0]!.n).toBe(1);
  });

  it.runIf(Boolean(process.env.RUN_DB_TESTS))('FIS-TC-08 rejects posting into CLOSED period and protects CLOSED period from direct update', async () => {
    const { entityId, periodId } = await setupEntity('CLOSED');
    await expect(postFinancialJournal(makePost(entityId, periodId, 'closed-period'))).rejects.toThrow(/OPEN finance period/i);
    await expect(db.query("UPDATE finance_periods SET status = 'OPEN' WHERE id = $1", [periodId])).rejects.toThrow(/CLOSED finance period/i);
  });

  it.runIf(Boolean(process.env.RUN_DB_TESTS))('audit trail and event -> journal -> outbox trace are complete', async () => {
    const { entityId, periodId } = await setupEntity();
    const posted = await postFinancialJournal(makePost(entityId, periodId, 'trace'));
    const trace = await getFinancialTrace(entityId, posted.eventId);
    expect(trace).toEqual({ eventId: posted.eventId, journalId: posted.journalId, outboxIds: [posted.outboxId] });
    const audit = (await db.query<{ action: string; entityId: string }>('SELECT action, entity_id FROM finance_audit_events WHERE legal_entity_id = $1', [entityId])).rows;
    expect(audit).toContainEqual({ action: 'FINANCE.JOURNAL.POSTED', entityId: posted.journalId });
    await expect(db.query("UPDATE finance_audit_events SET action = 'TAMPER' WHERE legal_entity_id = $1", [entityId])).rejects.toThrow(/immutable/i);
  });

  it.runIf(Boolean(process.env.RUN_DB_TESTS))('FIS-TC-09 RLS prevents a restricted role scoped to entity A from reading entity B', async () => {
    const a = await setupEntity();
    const b = await setupEntity();
    await postFinancialJournal(makePost(a.entityId, a.periodId, 'rls-a'));
    await postFinancialJournal(makePost(b.entityId, b.periodId, 'rls-b'));

    const role = `fis_rls_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
    const password = `P-${randomUUID()}`;
    await db.query(`CREATE ROLE ${role} LOGIN PASSWORD '${password.replaceAll("'", "''")}'`);
    await db.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
    await db.query(`GRANT SELECT ON finance_legal_entities, finance_periods, finance_events, finance_journals, finance_journal_lines, finance_audit_events, finance_outbox TO ${role}`);

    const url = new URL(process.env.DATABASE_URL!);
    url.username = role;
    url.password = password;
    const client = new pg.Client({ connectionString: url.toString() });
    await client.connect();
    try {
      await client.query(`SET app.finance_legal_entity_id = '${a.entityId}'`);
      const visibleEvents = await client.query('SELECT legal_entity_id FROM finance_events ORDER BY created_at');
      expect(visibleEvents.rows).toHaveLength(1);
      expect(visibleEvents.rows[0]!.legal_entity_id).toBe(a.entityId);
      const bRows = await client.query('SELECT id FROM finance_events WHERE legal_entity_id = $1', [b.entityId]);
      expect(bRows.rows).toHaveLength(0);
    } finally {
      await client.end();
      await db.query(`REVOKE ALL PRIVILEGES ON finance_legal_entities, finance_periods, finance_events, finance_journals, finance_journal_lines, finance_audit_events, finance_outbox FROM ${role}`);
      await db.query(`REVOKE USAGE ON SCHEMA public FROM ${role}`);
      await db.query(`DROP ROLE ${role}`);
    }
  });

  it.runIf(Boolean(process.env.RUN_DB_TESTS))('FIS-TC-10 kernel contains no activated business posting policy in seeded event types', async () => {
    const { entityId, periodId } = await setupEntity();
    await postFinancialJournal(makePost(entityId, periodId, 'neutral-policy'));
    const eventTypes = (await db.query<{ eventType: string }>('SELECT event_type FROM finance_events')).rows.map((r) => r.eventType);
    expect(eventTypes).toEqual(['FIS01.TEST_POST']);
    for (const value of eventTypes) {
      expect(value).not.toMatch(/SUBSIDY|PAYOUT|REVENUE|DIRECT_COLLECTION|AR_|AP_/i);
    }
  });

  it.runIf(Boolean(process.env.RUN_DB_TESTS))('service rejects unsafe or fractional minor-unit amounts before DB write', async () => {
    const { entityId, periodId } = await setupEntity();
    const input = makePost(entityId, periodId, 'fractional', 100_000);
    input.lines[0]!.debitMinor = 100_000.5;
    await expect(postFinancialJournal(input)).rejects.toBeInstanceOf(FinanceCoreError);
    expect((await db.query<{ n: number }>('SELECT count(*) AS n FROM finance_events')).rows[0]!.n).toBe(0);
  });

  it.runIf(Boolean(process.env.RUN_DB_TESTS))('synthetic seed is reproducible, balanced and safely cleanable', async () => {
    const first = await seedFinanceCore();
    expect(first.duplicateReplayRejected).toBe(1);
    expect(first.unbalancedRejected).toBe(1);
    const firstCounts = (
      await db.query<{ entities: number; periods: number; events: number; journals: number; lines: number; audits: number; outbox: number }>(
        `SELECT
           (SELECT count(*) FROM finance_legal_entities)::int AS entities,
           (SELECT count(*) FROM finance_periods)::int AS periods,
           (SELECT count(*) FROM finance_events)::int AS events,
           (SELECT count(*) FROM finance_journals)::int AS journals,
           (SELECT count(*) FROM finance_journal_lines)::int AS lines,
           (SELECT count(*) FROM finance_audit_events)::int AS audits,
           (SELECT count(*) FROM finance_outbox)::int AS outbox`,
      )
    ).rows[0]!;
    expect(firstCounts).toEqual({ entities: 2, periods: 3, events: 4, journals: 3, lines: 6, audits: 4, outbox: 3 });
    const balance = (
      await db.query<{ debit: number; credit: number }>(
        'SELECT sum(debit_minor)::bigint AS debit, sum(credit_minor)::bigint AS credit FROM finance_journal_lines',
      )
    ).rows[0]!;
    expect(balance.debit).toBe(balance.credit);
    expect((await db.query<{ n: number }>("SELECT count(*) AS n FROM finance_outbox WHERE status = 'PENDING'")).rows[0]!.n).toBeGreaterThanOrEqual(1);
    expect((await db.query<{ n: number }>("SELECT count(*) AS n FROM finance_outbox WHERE status = 'FAILED'")).rows[0]!.n).toBeGreaterThanOrEqual(1);
    expect((await db.query<{ n: number }>("SELECT count(*) AS n FROM finance_outbox WHERE status = 'DEAD'")).rows[0]!.n).toBeGreaterThanOrEqual(1);

    await seedFinanceCore();
    const secondCounts = (
      await db.query<{ entities: number; periods: number; events: number; journals: number; lines: number; audits: number; outbox: number }>(
        `SELECT
           (SELECT count(*) FROM finance_legal_entities)::int AS entities,
           (SELECT count(*) FROM finance_periods)::int AS periods,
           (SELECT count(*) FROM finance_events)::int AS events,
           (SELECT count(*) FROM finance_journals)::int AS journals,
           (SELECT count(*) FROM finance_journal_lines)::int AS lines,
           (SELECT count(*) FROM finance_audit_events)::int AS audits,
           (SELECT count(*) FROM finance_outbox)::int AS outbox`,
      )
    ).rows[0]!;
    expect(secondCounts).toEqual(firstCounts);
    await cleanupFinanceCoreSeed();
    expect((await db.query<{ n: number }>('SELECT count(*) AS n FROM finance_legal_entities')).rows[0]!.n).toBe(0);
  });
});

