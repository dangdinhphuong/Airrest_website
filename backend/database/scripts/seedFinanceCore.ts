import { env } from '../../config/env';
import { closeDb, connectDb, db, withTransaction } from '../pg';
import { runMigrations } from '../migrate';
import {
  postFinancialJournal,
  recordFinancialEvent,
  reversePostedJournal,
  setFinanceLegalEntityContext,
  writeFinanceAudit,
} from '../../services/finance/core';

export const FIS01_IDS = {
  entityA: '00000000-0000-4000-8000-000000000101',
  entityB: '00000000-0000-4000-8000-000000000102',
  openPeriodA: '00000000-0000-4000-8000-000000000201',
  closedPeriodA: '00000000-0000-4000-8000-000000000202',
  openPeriodB: '00000000-0000-4000-8000-000000000203',
} as const;

const ensureSafeTarget = (): void => {
  const local = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(env.DATABASE_URL);
  if (env.NODE_ENV !== 'test' || !local) {
    throw new Error('FIS-01 seed chỉ chạy với NODE_ENV=test và PostgreSQL local');
  }
};

export async function cleanupFinanceCoreSeed(): Promise<void> {
  ensureSafeTarget();
  await db.query(`TRUNCATE TABLE
    finance_outbox, finance_audit_events, finance_journal_lines, finance_journals,
    finance_events, finance_periods, finance_legal_entities RESTART IDENTITY CASCADE`);
}

async function ensureEntity(id: string, ref: string, name: string): Promise<void> {
  await withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, id);
    await tx.query(
      `INSERT INTO finance_legal_entities (id, entity_ref, display_name)
       VALUES ($1,$2,$3) ON CONFLICT (id) DO NOTHING`,
      [id, ref, name],
    );
  });
}

async function ensurePeriod(entityId: string, id: string, key: string, status: 'OPEN' | 'CLOSED'): Promise<void> {
  await withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, entityId);
    await tx.query(
      `INSERT INTO finance_periods (id, legal_entity_id, period_key, starts_on, ends_on, status)
       VALUES ($1,$2,$3,'2026-01-01','2026-12-31',$4)
       ON CONFLICT (id) DO NOTHING`,
      [id, entityId, key, status],
    );
  });
}

export async function seedFinanceCore(): Promise<{
  journalId: string;
  reversalJournalId: string;
  duplicateReplayRejected: number;
  unbalancedRejected: number;
}> {
  ensureSafeTarget();
  await runMigrations();
  await cleanupFinanceCoreSeed();
  await ensureEntity(FIS01_IDS.entityA, 'LE_SYN_AIRREST_01', 'Synthetic Entity A');
  await ensureEntity(FIS01_IDS.entityB, 'LE_SYN_PARTNER_01', 'Synthetic Entity B');
  await ensurePeriod(FIS01_IDS.entityA, FIS01_IDS.openPeriodA, 'SYN-2026-OPEN-A', 'OPEN');
  await ensurePeriod(FIS01_IDS.entityA, FIS01_IDS.closedPeriodA, 'SYN-2026-CLOSED-A', 'CLOSED');
  await ensurePeriod(FIS01_IDS.entityB, FIS01_IDS.openPeriodB, 'SYN-2026-OPEN-B', 'OPEN');

  const primaryInput = {
    event: {
      legalEntityId: FIS01_IDS.entityA,
      eventType: 'FIS01.SYNTHETIC_POST',
      sourceType: 'SYNTHETIC',
      sourceId: 'SYN-POST-001',
      idempotencyKey: 'fis01-seed-post-001',
      payload: { amountMinor: 201_000, fixture: true },
      correlationId: 'fis01-seed-correlation-001',
      occurredAt: new Date('2026-06-01T00:00:00Z'),
      effectiveAt: new Date('2026-06-01T00:00:00Z'),
    },
    financePeriodId: FIS01_IDS.openPeriodA,
    lines: [
      { accountCode: 'SYN.DEBIT', currency: 'VND', debitMinor: 201_000 },
      { accountCode: 'SYN.CREDIT', currency: 'VND', creditMinor: 201_000 },
    ],
    actor: { type: 'SYSTEM', ref: 'ACTOR_FINANCE_MAKER_01' },
    requestId: 'fis01-seed-request-001',
  };
  const posted = await postFinancialJournal(primaryInput);
  const replay = await postFinancialJournal(primaryInput);
  if (!replay.duplicate || replay.journalId !== posted.journalId) {
    throw new Error('FIS-01 seed replay fixture did not deduplicate');
  }

  let unbalancedRejected = 0;
  try {
    await postFinancialJournal({
      ...primaryInput,
      event: {
        ...primaryInput.event,
        sourceId: 'SYN-UNBALANCED-001',
        idempotencyKey: 'fis01-seed-unbalanced-001',
        payload: { amountMinor: 201_000, fixture: 'unbalanced' },
      },
      lines: [
        { accountCode: 'SYN.DEBIT', currency: 'VND', debitMinor: 201_000 },
        { accountCode: 'SYN.CREDIT', currency: 'VND', creditMinor: 200_000 },
      ],
    });
  } catch {
    unbalancedRejected = 1;
  }
  if (unbalancedRejected !== 1) throw new Error('FIS-01 seed unbalanced fixture was not rejected');

  await postFinancialJournal({
    event: {
      legalEntityId: FIS01_IDS.entityB,
      eventType: 'FIS01.SYNTHETIC_ISOLATION',
      sourceType: 'SYNTHETIC',
      sourceId: 'SYN-ISO-001',
      idempotencyKey: 'fis01-seed-entity-b-001',
      payload: { amountMinor: 330_000, fixture: true },
      occurredAt: new Date('2026-06-01T00:00:00Z'),
      effectiveAt: new Date('2026-06-01T00:00:00Z'),
    },
    financePeriodId: FIS01_IDS.openPeriodB,
    lines: [
      { accountCode: 'SYN.DEBIT', currency: 'VND', debitMinor: 330_000 },
      { accountCode: 'SYN.CREDIT', currency: 'VND', creditMinor: 330_000 },
    ],
    actor: { type: 'SYSTEM', ref: 'ACTOR_FINANCE_MAKER_01' },
  });

  await withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, FIS01_IDS.entityA);
    const { event } = await recordFinancialEvent(tx, {
      legalEntityId: FIS01_IDS.entityA,
      eventType: 'FIS01.NO_POST_METADATA',
      sourceType: 'SYNTHETIC',
      sourceId: 'SYN-NOPOST-001',
      idempotencyKey: 'fis01-seed-no-post-001',
      payload: { fixture: true, posting: false },
      occurredAt: new Date('2026-06-01T00:00:00Z'),
      effectiveAt: new Date('2026-06-01T00:00:00Z'),
    });
    await writeFinanceAudit(tx, {
      legalEntityId: FIS01_IDS.entityA,
      actor: { type: 'SYSTEM', ref: 'ACTOR_FINANCE_CHECKER_01' },
      action: 'FINANCE.EVENT.RECORDED_NO_POST',
      entityType: 'FINANCE_EVENT',
      entityId: event.id,
      after: { posting: false },
    });
  });

  const reversal = await reversePostedJournal({
    legalEntityId: FIS01_IDS.entityA,
    originalJournalId: posted.journalId,
    financePeriodId: FIS01_IDS.openPeriodA,
    idempotencyKey: 'fis01-seed-reversal-001',
    actor: { type: 'SYSTEM', ref: 'ACTOR_FINANCE_CHECKER_01' },
    reason: 'Synthetic exact reversal fixture',
    effectiveAt: new Date('2026-06-02T00:00:00Z'),
  });

  await withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, FIS01_IDS.entityA);
    await tx.query(
      `UPDATE finance_outbox SET status = 'FAILED', attempts = 1, available_at = now(), last_error = 'synthetic retry fixture'
       WHERE id = (SELECT id FROM finance_outbox WHERE legal_entity_id = $1 ORDER BY seq LIMIT 1)`,
      [FIS01_IDS.entityA],
    );
    await tx.query(
      `UPDATE finance_outbox SET status = 'DEAD', attempts = 5, last_error = 'synthetic dead fixture'
       WHERE id = (SELECT id FROM finance_outbox WHERE legal_entity_id = $1 ORDER BY seq DESC LIMIT 1)`,
      [FIS01_IDS.entityA],
    );
  });

  return { journalId: posted.journalId, reversalJournalId: reversal.journalId, duplicateReplayRejected: 1, unbalancedRejected };
}

async function main(): Promise<void> {
  ensureSafeTarget();
  await connectDb();
  try {
    if (process.argv.includes('--cleanup')) {
      await cleanupFinanceCoreSeed();
      console.log('FIS-01 finance seed cleanup complete');
      return;
    }
    const result = await seedFinanceCore();
    const tables = ['finance_legal_entities','finance_periods','finance_events','finance_journals','finance_journal_lines','finance_audit_events','finance_outbox'];
    const counts: Record<string, number> = {};
    for (const table of tables) counts[table] = (await db.query<{ n: number }>(`SELECT count(*) AS n FROM ${table}`)).rows[0]!.n;
    const balance = await db.query<{ currency: string; debit: number; credit: number }>(
      `SELECT currency, sum(debit_minor)::bigint AS debit, sum(credit_minor)::bigint AS credit
       FROM finance_journal_lines GROUP BY currency ORDER BY currency`,
    );
    console.log(JSON.stringify({ ...result, counts, balance: balance.rows }, null, 2));
  } finally {
    await closeDb();
  }
}

if (require.main === module) {
  void main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

