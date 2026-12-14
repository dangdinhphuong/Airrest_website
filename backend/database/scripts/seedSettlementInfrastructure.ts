import { env } from '../../config/env';
import { closeDb, connectDb, db } from '../pg';
import { runMigrations } from '../migrate';
import {
  createPayoutTimingRule,
  createScheduledPayoutConfig,
  openReconciliationCase,
  requestPayout,
  triggerScheduledPayoutFallback,
  updateReconciliationCase,
} from '../../services/finance/settlement';

const ENTITY_ID = '00000000-0000-4000-8000-000000000601';

const ensureSafeTarget = () => {
  const local = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(env.DATABASE_URL);
  if (env.NODE_ENV !== 'test' || !local) throw new Error('P6 seed only runs with NODE_ENV=test and local PostgreSQL');
};

export async function seedSettlementInfrastructure() {
  ensureSafeTarget();
  await runMigrations();
  await db.query(`TRUNCATE TABLE finance_payout_reconciliation_cases, finance_payout_requests, finance_payout_schedule_configs,
    finance_payout_timing_rules, finance_audit_events, finance_outbox, finance_journal_lines, finance_journals,
    finance_events, finance_periods, finance_legal_entities RESTART IDENTITY CASCADE`);
  await db.query('INSERT INTO finance_legal_entities (id, entity_ref, display_name) VALUES ($1,$2,$3)', [ENTITY_ID, 'P6-SEED-AIRREST', 'P6 synthetic AIRREST']);

  const rule = await createPayoutTimingRule({
    legalEntityId: ENTITY_ID, ruleRef: 'P6-HOTEL-PAYOUT-TIMING', useCase: 'HOTEL_PAYOUT', timezone: 'Asia/Bangkok',
    cutoffLocalTime: '17:00', dueDays: 2, effectiveFrom: new Date('2026-01-01T00:00:00Z'),
    metadata: { fixture: true, policyStatus: 'OPEN_QUESTION_UNRESOLVED' },
  });
  const schedule = await createScheduledPayoutConfig({
    legalEntityId: ENTITY_ID, scheduleRef: 'P6-HOTEL-DAILY-FALLBACK', hotelRef: 'HOTEL-DEMO-001', timezone: 'Asia/Bangkok',
    cadence: 'DAILY', localTime: '18:00', timingRuleId: rule.id, metadata: { fixture: true, fallbackOnly: true },
  });
  const anytime = await requestPayout({
    legalEntityId: ENTITY_ID, requestRef: 'P6-REQ-ANYTIME-001', hotelRef: 'HOTEL-DEMO-001', sourceType: 'BOOKING', sourceRef: 'BOOKING-DEMO-001',
    requestedAt: new Date('2026-12-13T04:00:00Z'), idempotencyKey: 'p6-seed-anytime-001', actorRef: 'hotel-demo-user', metadata: { fixture: true },
  });
  const scheduled = await triggerScheduledPayoutFallback({
    legalEntityId: ENTITY_ID, scheduleConfigId: schedule.id, scheduledFor: new Date('2026-12-13T11:00:00Z'),
    sourceType: 'SCHEDULE', sourceRef: 'P6-SEED-FALLBACK-001', actorRef: 'p6-scheduler', metadata: { fixture: true },
  });
  const reconciliation = await openReconciliationCase({
    legalEntityId: ENTITY_ID, payoutRequestId: anytime.id, caseRef: 'P6-REC-001', reasonCode: 'MANUAL_VERIFICATION', ownerRef: 'finance-demo-maker',
    actorRef: 'finance-demo-maker', metadata: { fixture: true, evidenceRef: 'P6-EVIDENCE-001' },
  });
  await updateReconciliationCase({
    legalEntityId: ENTITY_ID, caseId: reconciliation.id, status: 'IN_REVIEW', ownerRef: 'finance-demo-checker', actorRef: 'finance-demo-checker',
    metadata: { fixture: true, evidenceRef: 'P6-EVIDENCE-001' },
  });

  return { ruleId: rule.id, scheduleId: schedule.id, anytimeRequestId: anytime.id, scheduledRequestId: scheduled.id, reconciliationCaseId: reconciliation.id };
}

async function main() {
  ensureSafeTarget();
  await connectDb();
  try {
    const ids = await seedSettlementInfrastructure();
    const counts: Record<string, number> = {};
    for (const table of ['finance_payout_timing_rules','finance_payout_schedule_configs','finance_payout_requests','finance_payout_reconciliation_cases','finance_audit_events']) {
      counts[table] = (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0]!.n;
    }
    console.log(JSON.stringify({ ids, counts }, null, 2));
  } finally {
    await closeDb();
  }
}

if (require.main === module) void main().catch((error) => { console.error(error); process.exitCode = 1; });
