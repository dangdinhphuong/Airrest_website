import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, db, freshDb } from './support/db';
import {
  createPayoutTimingRule,
  createScheduledPayoutConfig,
  openReconciliationCase,
  requestPayout,
  triggerScheduledPayoutFallback,
  updateReconciliationCase,
} from '../services/finance/settlement';

const run = process.env.RUN_DB_TESTS ? describe : describe.skip;
const tables = `finance_payout_reconciliation_cases, finance_payout_requests, finance_payout_schedule_configs,
  finance_payout_timing_rules, finance_audit_events, finance_outbox, finance_journal_lines, finance_journals,
  finance_events, finance_periods, finance_legal_entities`;

async function setupEntity() {
  const id = randomUUID();
  await db.query('INSERT INTO finance_legal_entities (id, entity_ref, display_name) VALUES ($1,$2,$3)', [id, `P6-${id}`, 'P6 MVP entity']);
  return id;
}

run('P6 MVP settlement infrastructure', () => {
  beforeAll(async () => freshDb());
  beforeEach(async () => db.query(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`));
  afterAll(async () => closeDb());

  it('creates an on-demand payout request idempotently without execution state', async () => {
    const legalEntityId = await setupEntity();
    const input = {
      legalEntityId, requestRef: 'REQ-ANYTIME-001', hotelRef: 'HOTEL-001', sourceType: 'BOOKING', sourceRef: 'BOOKING-001',
      requestedAt: new Date('2026-12-13T04:00:00Z'), idempotencyKey: 'p6-anytime-001', actorRef: 'hotel-user-001',
      metadata: { mvp: true },
    };
    const first = await requestPayout(input);
    const replay = await requestPayout(input);
    expect(first.duplicate).toBe(false);
    expect(replay).toEqual({ id: first.id, duplicate: true });
    const row = (await db.query<{ triggerType: string; state: string; n: number }>(
      `SELECT trigger_type, state, count(*) OVER()::int AS n FROM finance_payout_requests WHERE legal_entity_id=$1`, [legalEntityId],
    )).rows[0]!;
    expect(row).toEqual({ triggerType: 'ON_DEMAND', state: 'REQUESTED', n: 1 });
  });

  it('rejects conflicting replay of an on-demand payout request', async () => {
    const legalEntityId = await setupEntity();
    const base = {
      legalEntityId, requestRef: 'REQ-IDEM-001', hotelRef: 'HOTEL-001', sourceType: 'BOOKING', sourceRef: 'BOOKING-001',
      requestedAt: new Date('2026-12-13T04:00:00Z'), idempotencyKey: 'p6-idem-001', actorRef: 'hotel-user-001',
    };
    await requestPayout(base);
    await expect(requestPayout({ ...base, sourceRef: 'BOOKING-CHANGED' })).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
  });

  it('creates one scheduled fallback request for one schedule occurrence', async () => {
    const legalEntityId = await setupEntity();
    const rule = await createPayoutTimingRule({
      legalEntityId, ruleRef: 'HOTEL-PAYOUT-TIMING', useCase: 'HOTEL_PAYOUT', timezone: 'Asia/Bangkok',
      cutoffLocalTime: '17:00', dueDays: 2, effectiveFrom: new Date('2026-01-01T00:00:00Z'), metadata: { unresolvedPolicy: true },
    });
    const schedule = await createScheduledPayoutConfig({
      legalEntityId, scheduleRef: 'HOTEL-001-DAILY', hotelRef: 'HOTEL-001', timezone: 'Asia/Bangkok', cadence: 'DAILY',
      localTime: '18:00', timingRuleId: rule.id, metadata: { fallback: true },
    });
    const occurrence = new Date('2026-12-13T11:00:00Z');
    const first = await triggerScheduledPayoutFallback({
      legalEntityId, scheduleConfigId: schedule.id, scheduledFor: occurrence, sourceType: 'SCHEDULE', sourceRef: 'fallback-2026-12-13', actorRef: 'scheduler',
    });
    const replay = await triggerScheduledPayoutFallback({
      legalEntityId, scheduleConfigId: schedule.id, scheduledFor: occurrence, sourceType: 'SCHEDULE', sourceRef: 'fallback-2026-12-13', actorRef: 'scheduler',
    });
    expect(replay).toEqual({ id: first.id, duplicate: true });
    const row = (await db.query<{ dueAt: Date; cutoffAt: Date; triggerType: string }>(
      `SELECT due_at, cutoff_at, trigger_type FROM finance_payout_requests WHERE id=$1`, [first.id],
    )).rows[0]!;
    expect(row.triggerType).toBe('SCHEDULED_FALLBACK');
    expect(row.cutoffAt.toISOString()).toBe('2026-12-14T10:00:00.000Z');
    expect(row.dueAt.toISOString()).toBe('2026-12-16T10:00:00.000Z');
  });

  it('records manual reconciliation workflow changes and audit events', async () => {
    const legalEntityId = await setupEntity();
    const payout = await requestPayout({
      legalEntityId, requestRef: 'REQ-REC-001', hotelRef: 'HOTEL-REC', sourceType: 'BOOKING', sourceRef: 'BOOKING-REC',
      requestedAt: new Date('2026-12-13T04:00:00Z'), idempotencyKey: 'p6-rec-payout', actorRef: 'hotel-user',
    });
    const rec = await openReconciliationCase({
      legalEntityId, payoutRequestId: payout.id, caseRef: 'REC-001', reasonCode: 'AMOUNT_CHECK', ownerRef: 'finance-maker', actorRef: 'finance-maker',
      metadata: { evidenceRefs: ['manual-note-1'] },
    });
    await updateReconciliationCase({
      legalEntityId, caseId: rec.id, status: 'RESOLVED', ownerRef: 'finance-checker', resolutionCode: 'VERIFIED_MANUALLY', actorRef: 'finance-checker',
      metadata: { evidenceRefs: ['manual-note-1', 'manual-note-2'] },
    });
    const row = (await db.query<{ status: string; resolutionCode: string; resolvedAt: Date }>(
      `SELECT status, resolution_code, resolved_at FROM finance_payout_reconciliation_cases WHERE id=$1`, [rec.id],
    )).rows[0]!;
    expect(row.status).toBe('RESOLVED');
    expect(row.resolutionCode).toBe('VERIFIED_MANUALLY');
    expect(row.resolvedAt).toBeInstanceOf(Date);
    const audit = (await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM finance_audit_events WHERE legal_entity_id=$1 AND entity_type IN ('PAYOUT_REQUEST','PAYOUT_RECONCILIATION_CASE')`, [legalEntityId],
    )).rows[0]!.n;
    expect(audit).toBe(3);
  });

  it('keeps P6 schema free of execution, accounting, netting and forecasting primitives', async () => {
    const columns = (await db.query<{ columnName: string }>(
      `SELECT column_name FROM information_schema.columns WHERE table_schema='public'
       AND table_name IN ('finance_payout_timing_rules','finance_payout_schedule_configs','finance_payout_requests','finance_payout_reconciliation_cases')`,
    )).rows.map((r) => r.columnName).join(' ');
    expect(columns).not.toMatch(/bank_api|bank_account|gl_|ledger|revenue|receivable|payable|netting|forecast|executed_at|transfer_id/i);
  });
});
