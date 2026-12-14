import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, db, freshDb } from './support/db';
import {
  claimFinancialOutbox,
  postFinancialJournal,
  reversePostedJournal,
} from '../services/finance/core';

const run = process.env.RUN_DB_TESTS ? describe : describe.skip;
const financeTables = `finance_outbox, finance_audit_events, finance_journal_lines, finance_journals,
  finance_events, finance_periods, finance_legal_entities`;

async function setupEntity() {
  const entityId = randomUUID();
  const periodId = randomUUID();
  await db.query('INSERT INTO finance_legal_entities (id, entity_ref, display_name) VALUES ($1,$2,$3)', [entityId, `STRESS-${entityId}`, 'Stress Entity']);
  await db.query(
    `INSERT INTO finance_periods (id, legal_entity_id, period_key, starts_on, ends_on, status)
     VALUES ($1,$2,$3,'2026-01-01','2026-12-31','OPEN')`,
    [periodId, entityId, `STRESS-2026-${periodId}`],
  );
  return { entityId, periodId };
}

const makePost = (entityId: string, periodId: string, key: string, amount = 100_000) => ({
  event: {
    legalEntityId: entityId,
    eventType: 'FIS01.STRESS_POST',
    sourceType: 'STRESS',
    sourceId: `SRC-${key}`,
    idempotencyKey: key,
    payload: { amountMinor: amount },
    occurredAt: new Date('2026-06-01T00:00:00Z'),
    effectiveAt: new Date('2026-06-01T00:00:00Z'),
  },
  financePeriodId: periodId,
  lines: [
    { accountCode: 'STRESS.DR', currency: 'VND', debitMinor: amount },
    { accountCode: 'STRESS.CR', currency: 'VND', creditMinor: amount },
  ],
  actor: { type: 'STRESS' },
});

run('FIS-01 concurrency stress audit', () => {
  beforeAll(async () => freshDb());
  beforeEach(async () => db.query(`TRUNCATE TABLE ${financeTables} RESTART IDENTITY CASCADE`));
  afterAll(async () => closeDb());

  it('STRESS-01 100 concurrent duplicate postings converge to one effect', async () => {
    const { entityId, periodId } = await setupEntity();
    const input = makePost(entityId, periodId, 'same-100');
    const results = await Promise.all(Array.from({ length: 100 }, () => postFinancialJournal(input)));
    expect(new Set(results.map((r) => r.eventId)).size).toBe(1);
    expect(new Set(results.map((r) => r.journalId)).size).toBe(1);
    expect(new Set(results.map((r) => r.outboxId)).size).toBe(1);
    const counts = (
      await db.query<{ events: number; journals: number; outbox: number }>(
        `SELECT
          (SELECT count(*) FROM finance_events)::int AS events,
          (SELECT count(*) FROM finance_journals)::int AS journals,
          (SELECT count(*) FROM finance_outbox)::int AS outbox`,
      )
    ).rows[0]!;
    expect(counts).toEqual({ events: 1, journals: 1, outbox: 1 });
  });

  it('STRESS-02 20 concurrent unique reversal attempts produce exactly one reversal journal', async () => {
    const { entityId, periodId } = await setupEntity();
    const original = await postFinancialJournal(makePost(entityId, periodId, 'original'));
    const attempts = await Promise.allSettled(
      Array.from({ length: 20 }, (_, index) => reversePostedJournal({
        legalEntityId: entityId,
        originalJournalId: original.journalId,
        financePeriodId: periodId,
        idempotencyKey: `reverse-${index}`,
        actor: { type: 'STRESS' },
        reason: `stress-${index}`,
        effectiveAt: new Date('2026-06-02T00:00:00Z'),
      })),
    );
    expect(attempts.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const reversals = await db.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM finance_journals WHERE reversal_of_journal_id = $1',
      [original.journalId],
    );
    expect(reversals.rows[0]!.n).toBe(1);
  });

  it('STRESS-03 20 concurrent outbox claimers never claim the same row twice', async () => {
    const { entityId, periodId } = await setupEntity();
    await Promise.all(
      Array.from({ length: 100 }, (_, index) => postFinancialJournal(makePost(entityId, periodId, `outbox-${index}`, 100_000 + index))),
    );
    const batches = await Promise.all(Array.from({ length: 20 }, () => claimFinancialOutbox(entityId, 10, 300)));
    const claimed = batches.flat().map((row) => row.id);
    expect(claimed).toHaveLength(100);
    expect(new Set(claimed).size).toBe(100);
    const processing = await db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM finance_outbox WHERE legal_entity_id = $1 AND status = 'PROCESSING'",
      [entityId],
    );
    expect(processing.rows[0]!.n).toBe(100);
  });
});
