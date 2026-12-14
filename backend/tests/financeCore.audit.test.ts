import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, db, freshDb } from './support/db';
import {
  claimFinancialOutbox,
  enqueueFinanceOutbox,
  markFinancialOutboxFailed,
  postFinancialJournal,
  recordFinancialEvent,
  setFinanceLegalEntityContext,
} from '../services/finance/core';
import { withTransaction } from '../database/pg';

const run = process.env.RUN_DB_TESTS ? describe : describe.skip;
const financeTables = `finance_outbox, finance_audit_events, finance_journal_lines, finance_journals,
  finance_events, finance_periods, finance_legal_entities`;

async function setupEntity(label = 'AUDIT') {
  const entityId = randomUUID();
  const periodId = randomUUID();
  await db.query('INSERT INTO finance_legal_entities (id, entity_ref, display_name) VALUES ($1,$2,$3)', [entityId, `${label}-${entityId}`, label]);
  await db.query(
    `INSERT INTO finance_periods (id, legal_entity_id, period_key, starts_on, ends_on, status)
     VALUES ($1,$2,$3,'2026-01-01','2026-12-31','OPEN')`,
    [periodId, entityId, `${label}-2026-${periodId}`],
  );
  return { entityId, periodId };
}

const postInput = (entityId: string, periodId: string, key: string, amount = 100_000) => ({
  event: {
    legalEntityId: entityId,
    eventType: 'FIS01.AUDIT_POST',
    sourceType: 'AUDIT',
    sourceId: `SRC-${key}`,
    idempotencyKey: key,
    payload: { amountMinor: amount },
    occurredAt: new Date('2026-06-01T00:00:00Z'),
    effectiveAt: new Date('2026-06-01T00:00:00Z'),
  },
  financePeriodId: periodId,
  lines: [
    { accountCode: 'AUDIT.DR', currency: 'VND', debitMinor: amount },
    { accountCode: 'AUDIT.CR', currency: 'VND', creditMinor: amount },
  ],
  actor: { type: 'AUDIT' },
});

run('FIS-01 independent audit cases', () => {
  beforeAll(async () => freshDb());
  beforeEach(async () => db.query(`TRUNCATE TABLE ${financeTables} RESTART IDENTITY CASCADE`));
  afterAll(async () => closeDb());

  it('AUD-TC-01 rejects cross-legal-entity causation references', async () => {
    const a = await setupEntity('A');
    const b = await setupEntity('B');
    let bEventId = '';
    await withTransaction(async (tx) => {
      await setFinanceLegalEntityContext(tx, b.entityId);
      bEventId = (await recordFinancialEvent(tx, {
        legalEntityId: b.entityId,
        eventType: 'FIS01.CAUSE', sourceType: 'AUDIT', sourceId: 'B-CAUSE', idempotencyKey: 'b-cause',
        payload: {}, occurredAt: new Date(), effectiveAt: new Date(),
      })).event.id;
    });
    await expect(withTransaction(async (tx) => {
      await setFinanceLegalEntityContext(tx, a.entityId);
      await recordFinancialEvent(tx, {
        legalEntityId: a.entityId,
        eventType: 'FIS01.EFFECT', sourceType: 'AUDIT', sourceId: 'A-EFFECT', idempotencyKey: 'a-effect',
        payload: {}, causationId: bEventId, occurredAt: new Date(), effectiveAt: new Date(),
      });
    })).rejects.toThrow();
  });

  it('AUD-TC-02 untrusted DB role has no direct finance-table access by default', async () => {
    const a = await setupEntity('A');
    const b = await setupEntity('B');
    await postFinancialJournal(postInput(a.entityId, a.periodId, 'rls-a'));
    await postFinancialJournal(postInput(b.entityId, b.periodId, 'rls-b'));
    const role = `fis_audit_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
    const password = `P-${randomUUID()}`;
    await db.query(`CREATE ROLE ${role} LOGIN PASSWORD '${password.replaceAll("'", "''")}'`);
    await db.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
    const url = new URL(process.env.DATABASE_URL!);
    url.username = role;
    url.password = password;
    const client = new pg.Client({ connectionString: url.toString() });
    await client.connect();
    try {
      await client.query(`SET app.finance_legal_entity_id = '${a.entityId}'`);
      await expect(client.query('SELECT id FROM finance_events')).rejects.toThrow(/permission denied/i);
      const publicSelect = await db.query<{ allowed: boolean }>(
        `SELECT has_table_privilege('public', 'finance_events', 'SELECT') AS allowed`,
      );
      expect(publicSelect.rows[0]!.allowed).toBe(false);
    } finally {
      await client.end();
      await db.query(`REVOKE USAGE ON SCHEMA public FROM ${role}`);
      await db.query(`DROP ROLE ${role}`);
    }
  });

  it('AUD-TC-03 outbox dedupe collision cannot return another legal entity row', async () => {
    const a = await setupEntity('A');
    const b = await setupEntity('B');
    let aEvent = '';
    let bEvent = '';
    await withTransaction(async (tx) => {
      await setFinanceLegalEntityContext(tx, a.entityId);
      aEvent = (await recordFinancialEvent(tx, {
        legalEntityId: a.entityId, eventType: 'FIS01.OUTBOX', sourceType: 'AUDIT', sourceId: 'A', idempotencyKey: 'oa',
        payload: {}, occurredAt: new Date(), effectiveAt: new Date(),
      })).event.id;
    });
    await withTransaction(async (tx) => {
      await setFinanceLegalEntityContext(tx, b.entityId);
      bEvent = (await recordFinancialEvent(tx, {
        legalEntityId: b.entityId, eventType: 'FIS01.OUTBOX', sourceType: 'AUDIT', sourceId: 'B', idempotencyKey: 'ob',
        payload: {}, occurredAt: new Date(), effectiveAt: new Date(),
      })).event.id;
      await enqueueFinanceOutbox(tx, { legalEntityId: b.entityId, financeEventId: bEvent, topic: 'audit', payload: {}, dedupeKey: 'shared-dedupe' });
    });
    await expect(withTransaction(async (tx) => {
      await setFinanceLegalEntityContext(tx, a.entityId);
      await enqueueFinanceOutbox(tx, { legalEntityId: a.entityId, financeEventId: aEvent, topic: 'audit', payload: {}, dedupeKey: 'shared-dedupe' });
    })).resolves.toBeUndefined();
    const rows = await db.query<{ legalEntityId: string }>('SELECT legal_entity_id FROM finance_outbox WHERE dedupe_key = $1 ORDER BY legal_entity_id', ['shared-dedupe']);
    expect(rows.rows.map((r) => r.legalEntityId).sort()).toEqual([a.entityId, b.entityId].sort());
  });

  it('AUD-TC-04 same idempotency key with different journal effect is rejected', async () => {
    const a = await setupEntity('A');
    const first = postInput(a.entityId, a.periodId, 'same-command', 100_000);
    await postFinancialJournal(first);
    const changed = postInput(a.entityId, a.periodId, 'same-command', 100_000);
    changed.lines = [
      { accountCode: 'AUDIT.DR.CHANGED', currency: 'VND', debitMinor: 100_000 },
      { accountCode: 'AUDIT.CR.CHANGED', currency: 'VND', creditMinor: 100_000 },
    ];
    await expect(postFinancialJournal(changed)).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
  });

  it('AUD-TC-05 posting cannot commit after a concurrent period close wins', async () => {
    const a = await setupEntity('A');
    let eventId = '';
    await withTransaction(async (tx) => {
      await setFinanceLegalEntityContext(tx, a.entityId);
      eventId = (await recordFinancialEvent(tx, {
        legalEntityId: a.entityId, eventType: 'FIS01.RACE', sourceType: 'AUDIT', sourceId: 'RACE', idempotencyKey: 'race',
        payload: {}, occurredAt: new Date(), effectiveAt: new Date(),
      })).event.id;
    });
    const journalId = randomUUID();
    await db.query('INSERT INTO finance_journals (id, legal_entity_id, finance_event_id, finance_period_id) VALUES ($1,$2,$3,$4)', [journalId, a.entityId, eventId, a.periodId]);
    await db.query(`INSERT INTO finance_journal_lines (journal_id, legal_entity_id, line_no, account_code, currency, debit_minor, credit_minor)
                    VALUES ($1,$2,1,'AUDIT.DR','VND',100000,0),($1,$2,2,'AUDIT.CR','VND',0,100000)`, [journalId, a.entityId]);

    const url = process.env.DATABASE_URL!;
    const closer = new pg.Client({ connectionString: url });
    const poster = new pg.Client({ connectionString: url });
    await closer.connect();
    await poster.connect();
    try {
      await closer.query('BEGIN');
      await closer.query("UPDATE finance_periods SET status = 'CLOSED' WHERE id = $1", [a.periodId]);
      await poster.query('BEGIN');
      const postPromise = poster.query("UPDATE finance_journals SET status = 'POSTED' WHERE id = $1", [journalId]);
      await new Promise((resolve) => setTimeout(resolve, 100));
      await closer.query('COMMIT');
      await expect(postPromise).rejects.toThrow(/OPEN finance period/i);
      await poster.query('ROLLBACK');
      const state = (await db.query<{ status: string }>('SELECT status FROM finance_journals WHERE id = $1', [journalId])).rows[0]!;
      expect(state.status).toBe('DRAFT');
    } finally {
      await closer.query('ROLLBACK').catch(() => undefined);
      await poster.query('ROLLBACK').catch(() => undefined);
      await closer.end();
      await poster.end();
    }
  });

  it('AUD-TC-06 outbox PROCESSING row is reclaimed after lease expiry without creating a second row', async () => {
    const a = await setupEntity('A');
    const posted = await postFinancialJournal(postInput(a.entityId, a.periodId, 'lease'));
    const first = await claimFinancialOutbox(a.entityId, 1, 300);
    expect(first[0]!.id).toBe(posted.outboxId);
    await db.query("UPDATE finance_outbox SET lease_until = now() - interval '1 second' WHERE id = $1", [posted.outboxId]);
    const second = await claimFinancialOutbox(a.entityId, 1, 300);
    expect(second[0]!.id).toBe(posted.outboxId);
    expect(second[0]!.attempts).toBe(2);
    expect((await db.query<{ n: number }>('SELECT count(*)::int AS n FROM finance_outbox WHERE finance_event_id = $1', [posted.eventId])).rows[0]!.n).toBe(1);
    await markFinancialOutboxFailed(a.entityId, posted.outboxId, 'audit cleanup', 0, true);
  });

  it('AUD-TC-07 finance SQL functions are not SECURITY DEFINER and no FIS RPC is exposed', async () => {
    const funcs = await db.query<{ proname: string; prosecdef: boolean }>(
      `SELECT p.proname, p.prosecdef
       FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.proname LIKE 'finance_%'
       ORDER BY p.proname`,
    );
    expect(funcs.rows.length).toBeGreaterThan(0);
    expect(funcs.rows.every((f) => f.prosecdef === false)).toBe(true);
    expect(funcs.rows.some((f) => /rpc/i.test(f.proname))).toBe(false);
  });

  it('AUD-TC-08 per-currency balance cannot be satisfied by cross-currency netting', async () => {
    const a = await setupEntity('A');
    const input = postInput(a.entityId, a.periodId, 'fx-netting');
    input.lines = [
      { accountCode: 'AUDIT.DR', currency: 'VND', debitMinor: 100_000 },
      { accountCode: 'AUDIT.CR', currency: 'USD', creditMinor: 100_000 },
    ];
    await expect(postFinancialJournal(input)).rejects.toThrow(/balance/i);
  });

  it('AUD-TC-09 concurrent late line mutation cannot slip past POSTED validation', async () => {
    const a = await setupEntity('A');
    let eventId = '';
    await withTransaction(async (tx) => {
      await setFinanceLegalEntityContext(tx, a.entityId);
      eventId = (await recordFinancialEvent(tx, {
        legalEntityId: a.entityId,
        eventType: 'FIS01.LINE_RACE',
        sourceType: 'AUDIT',
        sourceId: 'LINE-RACE',
        idempotencyKey: 'line-race',
        payload: {},
        occurredAt: new Date(),
        effectiveAt: new Date(),
      })).event.id;
    });
    const journalId = randomUUID();
    await db.query(
      'INSERT INTO finance_journals (id, legal_entity_id, finance_event_id, finance_period_id) VALUES ($1,$2,$3,$4)',
      [journalId, a.entityId, eventId, a.periodId],
    );
    await db.query(
      `INSERT INTO finance_journal_lines (journal_id, legal_entity_id, line_no, account_code, currency, debit_minor, credit_minor)
       VALUES ($1,$2,1,'AUDIT.DR','VND',100000,0),($1,$2,2,'AUDIT.CR','VND',0,100000)`,
      [journalId, a.entityId],
    );

    const url = process.env.DATABASE_URL!;
    const mutator = new pg.Client({ connectionString: url });
    const poster = new pg.Client({ connectionString: url });
    await mutator.connect();
    await poster.connect();
    try {
      await mutator.query('BEGIN');
      await mutator.query(
        `INSERT INTO finance_journal_lines (journal_id, legal_entity_id, line_no, account_code, currency, debit_minor, credit_minor)
         VALUES ($1,$2,3,'AUDIT.LATE','VND',1,0)`,
        [journalId, a.entityId],
      );

      await poster.query('BEGIN');
      const posting = poster.query("UPDATE finance_journals SET status = 'POSTED' WHERE id = $1", [journalId]);
      await new Promise((resolve) => setTimeout(resolve, 100));
      await mutator.query('COMMIT');
      await expect(posting).rejects.toThrow(/balance/i);
      await poster.query('ROLLBACK');

      const state = (await db.query<{ status: string }>('SELECT status FROM finance_journals WHERE id = $1', [journalId])).rows[0]!;
      expect(state.status).toBe('DRAFT');
    } finally {
      await mutator.query('ROLLBACK').catch(() => undefined);
      await poster.query('ROLLBACK').catch(() => undefined);
      await mutator.end();
      await poster.end();
    }
  });

  it('AUD-TC-10 CLOSED finance period cannot be deleted directly', async () => {
    const a = await setupEntity('A');
    await db.query("UPDATE finance_periods SET status = 'CLOSED' WHERE id = $1", [a.periodId]);
    await expect(db.query('DELETE FROM finance_periods WHERE id = $1', [a.periodId])).rejects.toThrow(/CLOSED finance period is immutable/i);
    const remaining = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM finance_periods WHERE id = $1', [a.periodId]);
    expect(remaining.rows[0]!.n).toBe(1);
  });

  it('AUD-TC-11 same event idempotency key cannot change immutable event metadata', async () => {
    const a = await setupEntity('A');
    const base = {
      legalEntityId: a.entityId,
      eventType: 'FIS01.EVENT_METADATA',
      sourceType: 'AUDIT',
      sourceId: 'EVENT-META',
      idempotencyKey: 'event-meta',
      payload: { stable: true },
      correlationId: 'corr-a',
      occurredAt: new Date('2026-06-01T00:00:00Z'),
      effectiveAt: new Date('2026-06-01T00:00:00Z'),
    };
    await withTransaction(async (tx) => {
      await setFinanceLegalEntityContext(tx, a.entityId);
      await recordFinancialEvent(tx, base);
    });
    await expect(withTransaction(async (tx) => {
      await setFinanceLegalEntityContext(tx, a.entityId);
      await recordFinancialEvent(tx, { ...base, correlationId: 'corr-b' });
    })).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
  });

  it('AUD-TC-12 same-entity outbox dedupe key cannot alias a different financial event', async () => {
    const a = await setupEntity('A');
    const eventIds: string[] = [];
    for (const suffix of ['one', 'two']) {
      await withTransaction(async (tx) => {
        await setFinanceLegalEntityContext(tx, a.entityId);
        eventIds.push((await recordFinancialEvent(tx, {
          legalEntityId: a.entityId,
          eventType: 'FIS01.OUTBOX_ALIAS',
          sourceType: 'AUDIT',
          sourceId: `ALIAS-${suffix}`,
          idempotencyKey: `alias-${suffix}`,
          payload: { suffix },
          occurredAt: new Date(),
          effectiveAt: new Date(),
        })).event.id);
      });
    }
    await withTransaction(async (tx) => {
      await setFinanceLegalEntityContext(tx, a.entityId);
      await enqueueFinanceOutbox(tx, { legalEntityId: a.entityId, financeEventId: eventIds[0]!, topic: 'audit.alias', payload: { n: 1 }, dedupeKey: 'alias-key' });
    });
    await expect(withTransaction(async (tx) => {
      await setFinanceLegalEntityContext(tx, a.entityId);
      await enqueueFinanceOutbox(tx, { legalEntityId: a.entityId, financeEventId: eventIds[1]!, topic: 'audit.alias', payload: { n: 2 }, dedupeKey: 'alias-key' });
    })).rejects.toMatchObject({ code: 'OUTBOX_DEDUPE_CONFLICT' });
  });
});

