import { randomUUID } from 'node:crypto';
import { json, withTransaction } from '../../../database/pg';
import { setFinanceLegalEntityContext, sha256, writeFinanceAudit } from '../core';

export class SettlementInfrastructureError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = 'SettlementInfrastructureError';
  }
}

export type PayoutUseCase = 'HOTEL_PAYOUT' | 'PAYER_COLLECTION';
export type PayoutTriggerType = 'ON_DEMAND' | 'SCHEDULED_FALLBACK';
export type ReconciliationStatus = 'OPEN' | 'IN_REVIEW' | 'RESOLVED' | 'CANCELLED';

export interface PayoutTimingRule {
  timezone: string;
  cutoffLocalTime: string;
  dueDays: number;
}

const assertText = (value: string, field: string): string => {
  const normalized = value.trim();
  if (!normalized) throw new SettlementInfrastructureError('INVALID_INPUT', `${field} is required`);
  return normalized;
};

const assertDate = (value: Date, field: string): void => {
  if (Number.isNaN(value.getTime())) throw new SettlementInfrastructureError('INVALID_DATE', `${field} must be valid`);
};

const parseClock = (value: string): { hour: number; minute: number; second: number } => {
  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (!match) throw new SettlementInfrastructureError('INVALID_CUTOFF', 'cutoffLocalTime must be HH:mm or HH:mm:ss');
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = Number(match[3] ?? 0);
  if (hour > 23 || minute > 59 || second > 59) throw new SettlementInfrastructureError('INVALID_CUTOFF', 'cutoffLocalTime is outside clock range');
  return { hour, minute, second };
};

const zonedParts = (date: Date, timezone: string) => {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).formatToParts(date);
    const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value);
    return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute'), second: get('second') };
  } catch {
    throw new SettlementInfrastructureError('INVALID_TIMEZONE', `unsupported timezone ${timezone}`);
  }
};

const localDateTimeToUtc = (parts: { year: number; month: number; day: number; hour: number; minute: number; second: number }, timezone: string): Date => {
  let guess = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  for (let i = 0; i < 3; i += 1) {
    const observed = zonedParts(new Date(guess), timezone);
    const observedUtc = Date.UTC(observed.year, observed.month - 1, observed.day, observed.hour, observed.minute, observed.second);
    const targetUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    const delta = targetUtc - observedUtc;
    guess += delta;
    if (delta === 0) break;
  }
  return new Date(guess);
};

export function calculateDueDateAndCutoff(baseAt: Date, rule: PayoutTimingRule): { cutoffAt: Date; dueAt: Date } {
  assertDate(baseAt, 'baseAt');
  if (!Number.isInteger(rule.dueDays) || rule.dueDays < 0 || rule.dueDays > 365) {
    throw new SettlementInfrastructureError('INVALID_DUE_DAYS', 'dueDays must be an integer from 0 to 365');
  }
  const clock = parseClock(rule.cutoffLocalTime);
  const local = zonedParts(baseAt, rule.timezone);
  let localDay = new Date(Date.UTC(local.year, local.month - 1, local.day));
  const afterCutoff = local.hour > clock.hour ||
    (local.hour === clock.hour && local.minute > clock.minute) ||
    (local.hour === clock.hour && local.minute === clock.minute && local.second >= clock.second);
  if (afterCutoff) localDay = new Date(localDay.getTime() + 86_400_000);
  const cutoffLocal = {
    year: localDay.getUTCFullYear(), month: localDay.getUTCMonth() + 1, day: localDay.getUTCDate(),
    hour: clock.hour, minute: clock.minute, second: clock.second,
  };
  const cutoffAt = localDateTimeToUtc(cutoffLocal, rule.timezone);
  const dueLocalDay = new Date(localDay.getTime() + rule.dueDays * 86_400_000);
  const dueAt = localDateTimeToUtc({
    year: dueLocalDay.getUTCFullYear(), month: dueLocalDay.getUTCMonth() + 1, day: dueLocalDay.getUTCDate(),
    hour: clock.hour, minute: clock.minute, second: clock.second,
  }, rule.timezone);
  return { cutoffAt, dueAt };
}

export async function createPayoutTimingRule(input: {
  legalEntityId: string;
  ruleRef: string;
  useCase: PayoutUseCase;
  timezone: string;
  cutoffLocalTime: string;
  dueDays: number;
  effectiveFrom: Date;
  effectiveTo?: Date;
  metadata?: Record<string, unknown>;
}): Promise<{ id: string }> {
  assertText(input.ruleRef, 'ruleRef');
  assertText(input.timezone, 'timezone');
  parseClock(input.cutoffLocalTime);
  calculateDueDateAndCutoff(input.effectiveFrom, { timezone: input.timezone, cutoffLocalTime: input.cutoffLocalTime, dueDays: input.dueDays });
  if (input.effectiveTo && input.effectiveTo <= input.effectiveFrom) throw new SettlementInfrastructureError('INVALID_EFFECTIVE_WINDOW', 'effectiveTo must be after effectiveFrom');
  return withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, input.legalEntityId);
    const row = (await tx.query<{ id: string }>(
      `INSERT INTO finance_payout_timing_rules
       (legal_entity_id, rule_ref, use_case, timezone, cutoff_local_time, due_days, effective_from, effective_to, rule_metadata)
       VALUES ($1,$2,$3,$4,$5::time,$6,$7,$8,$9::jsonb) RETURNING id`,
      [input.legalEntityId, input.ruleRef.trim(), input.useCase, input.timezone.trim(), input.cutoffLocalTime.trim(), input.dueDays,
        input.effectiveFrom, input.effectiveTo ?? null, json(input.metadata ?? {})],
    )).rows[0];
    if (!row) throw new SettlementInfrastructureError('CREATE_FAILED', 'timing rule was not created');
    return row;
  });
}

export async function createScheduledPayoutConfig(input: {
  legalEntityId: string;
  scheduleRef: string;
  hotelRef: string;
  timezone: string;
  cadence: 'DAILY' | 'WEEKLY';
  weekdayIso?: number;
  localTime: string;
  timingRuleId?: string;
  metadata?: Record<string, unknown>;
}): Promise<{ id: string }> {
  assertText(input.scheduleRef, 'scheduleRef');
  assertText(input.hotelRef, 'hotelRef');
  assertText(input.timezone, 'timezone');
  parseClock(input.localTime);
  zonedParts(new Date(), input.timezone);
  if (input.cadence === 'WEEKLY' && (!Number.isInteger(input.weekdayIso) || input.weekdayIso! < 1 || input.weekdayIso! > 7)) {
    throw new SettlementInfrastructureError('INVALID_WEEKDAY', 'weekdayIso must be 1..7 for weekly schedules');
  }
  if (input.cadence === 'DAILY' && input.weekdayIso !== undefined) throw new SettlementInfrastructureError('INVALID_WEEKDAY', 'daily schedules do not use weekdayIso');
  return withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, input.legalEntityId);
    const row = (await tx.query<{ id: string }>(
      `INSERT INTO finance_payout_schedule_configs
       (legal_entity_id, schedule_ref, hotel_ref, timezone, cadence, weekday_iso, local_time, timing_rule_id, metadata)
       VALUES ($1,$2,$3,$4,$5,$6,$7::time,$8,$9::jsonb) RETURNING id`,
      [input.legalEntityId, input.scheduleRef.trim(), input.hotelRef.trim(), input.timezone.trim(), input.cadence,
        input.weekdayIso ?? null, input.localTime.trim(), input.timingRuleId ?? null, json(input.metadata ?? {})],
    )).rows[0];
    if (!row) throw new SettlementInfrastructureError('CREATE_FAILED', 'scheduled payout config was not created');
    return row;
  });
}

interface CreatePayoutRequestInput {
  legalEntityId: string;
  requestRef: string;
  hotelRef: string;
  sourceType: string;
  sourceRef: string;
  requestedAt: Date;
  dueAt?: Date;
  cutoffAt?: Date;
  idempotencyKey: string;
  metadata?: Record<string, unknown>;
  actorRef: string;
  triggerType?: PayoutTriggerType;
  scheduleConfigId?: string;
  scheduledFor?: Date;
}

export async function requestPayout(input: CreatePayoutRequestInput): Promise<{ id: string; duplicate: boolean }> {
  assertText(input.requestRef, 'requestRef');
  assertText(input.hotelRef, 'hotelRef');
  assertText(input.sourceType, 'sourceType');
  assertText(input.sourceRef, 'sourceRef');
  assertText(input.idempotencyKey, 'idempotencyKey');
  assertText(input.actorRef, 'actorRef');
  assertDate(input.requestedAt, 'requestedAt');
  const triggerType = input.triggerType ?? 'ON_DEMAND';
  if (triggerType === 'SCHEDULED_FALLBACK' && (!input.scheduleConfigId || !input.scheduledFor)) {
    throw new SettlementInfrastructureError('INVALID_SCHEDULE_TRIGGER', 'scheduled fallback requires scheduleConfigId and scheduledFor');
  }
  const immutablePayload = {
    requestRef: input.requestRef.trim(), hotelRef: input.hotelRef.trim(), sourceType: input.sourceType.trim(), sourceRef: input.sourceRef.trim(),
    triggerType, requestedAt: input.requestedAt.toISOString(), dueAt: input.dueAt?.toISOString() ?? null, cutoffAt: input.cutoffAt?.toISOString() ?? null,
    scheduleConfigId: input.scheduleConfigId ?? null, scheduledFor: input.scheduledFor?.toISOString() ?? null, metadata: input.metadata ?? {},
  };
  const payloadHash = sha256(immutablePayload);
  return withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, input.legalEntityId);
    const inserted = (await tx.query<{ id: string }>(
      `INSERT INTO finance_payout_requests
       (legal_entity_id, request_ref, hotel_ref, source_type, source_ref, trigger_type, requested_at, due_at, cutoff_at,
        schedule_config_id, scheduled_for, idempotency_key, payload_hash, metadata)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb)
       ON CONFLICT (legal_entity_id, idempotency_key) DO NOTHING RETURNING id`,
      [input.legalEntityId, immutablePayload.requestRef, immutablePayload.hotelRef, immutablePayload.sourceType, immutablePayload.sourceRef,
        triggerType, input.requestedAt, input.dueAt ?? null, input.cutoffAt ?? null, input.scheduleConfigId ?? null, input.scheduledFor ?? null,
        input.idempotencyKey.trim(), payloadHash, json(input.metadata ?? {})],
    )).rows[0];
    if (inserted) {
      await writeFinanceAudit(tx, {
        legalEntityId: input.legalEntityId, actor: { type: 'USER', ref: input.actorRef }, action: 'FINANCE.PAYOUT.REQUESTED',
        entityType: 'PAYOUT_REQUEST', entityId: inserted.id, after: immutablePayload,
        metadata: { triggerType, execution: false },
      });
      return { id: inserted.id, duplicate: false };
    }
    const existing = (await tx.query<{ id: string; payloadHash: string }>(
      `SELECT id, payload_hash FROM finance_payout_requests WHERE legal_entity_id=$1 AND idempotency_key=$2 FOR UPDATE`,
      [input.legalEntityId, input.idempotencyKey.trim()],
    )).rows[0];
    if (!existing) throw new SettlementInfrastructureError('IDEMPOTENCY_LOOKUP_FAILED', 'payout request disappeared during replay');
    if (existing.payloadHash !== payloadHash) throw new SettlementInfrastructureError('IDEMPOTENCY_CONFLICT', 'idempotency key has different payout request data');
    return { id: existing.id, duplicate: true };
  });
}

export async function triggerScheduledPayoutFallback(input: {
  legalEntityId: string;
  scheduleConfigId: string;
  scheduledFor: Date;
  sourceType: string;
  sourceRef: string;
  actorRef: string;
  metadata?: Record<string, unknown>;
}): Promise<{ id: string; duplicate: boolean }> {
  assertDate(input.scheduledFor, 'scheduledFor');
  return withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, input.legalEntityId);
    const schedule = (await tx.query<{ scheduleRef: string; hotelRef: string; enabled: boolean; timezone: string; localTime: string; cadence: string; weekdayIso?: number; timingRuleId?: string }>(
      `SELECT schedule_ref, hotel_ref, enabled, timezone, local_time::text, cadence, weekday_iso, timing_rule_id
       FROM finance_payout_schedule_configs WHERE id=$1 AND legal_entity_id=$2 FOR UPDATE`,
      [input.scheduleConfigId, input.legalEntityId],
    )).rows[0];
    if (!schedule) throw new SettlementInfrastructureError('SCHEDULE_NOT_FOUND', 'scheduled payout config was not found');
    if (!schedule.enabled) throw new SettlementInfrastructureError('SCHEDULE_DISABLED', 'scheduled payout config is disabled');

    let dueAt: Date | undefined;
    let cutoffAt: Date | undefined;
    if (schedule.timingRuleId) {
      const rule = (await tx.query<{ timezone: string; cutoffLocalTime: string; dueDays: number }>(
        `SELECT timezone, cutoff_local_time::text, due_days FROM finance_payout_timing_rules
         WHERE id=$1 AND legal_entity_id=$2 AND effective_from <= $3 AND (effective_to IS NULL OR $3 < effective_to)`,
        [schedule.timingRuleId, input.legalEntityId, input.scheduledFor],
      )).rows[0];
      if (rule) ({ dueAt, cutoffAt } = calculateDueDateAndCutoff(input.scheduledFor, rule));
    }
    const key = `schedule:${input.scheduleConfigId}:${input.scheduledFor.toISOString()}`;
    const requestRef = `${schedule.scheduleRef}:${input.scheduledFor.toISOString()}`;
    const immutablePayload = {
      requestRef, hotelRef: schedule.hotelRef, sourceType: input.sourceType.trim(), sourceRef: input.sourceRef.trim(),
      triggerType: 'SCHEDULED_FALLBACK' as const, requestedAt: input.scheduledFor.toISOString(), dueAt: dueAt?.toISOString() ?? null,
      cutoffAt: cutoffAt?.toISOString() ?? null, scheduleConfigId: input.scheduleConfigId, scheduledFor: input.scheduledFor.toISOString(), metadata: input.metadata ?? {},
    };
    const payloadHash = sha256(immutablePayload);
    const inserted = (await tx.query<{ id: string }>(
      `INSERT INTO finance_payout_requests
       (legal_entity_id, request_ref, hotel_ref, source_type, source_ref, trigger_type, requested_at, due_at, cutoff_at,
        schedule_config_id, scheduled_for, idempotency_key, payload_hash, metadata)
       VALUES ($1,$2,$3,$4,$5,'SCHEDULED_FALLBACK',$6,$7,$8,$9,$10,$11,$12,$13::jsonb)
       ON CONFLICT (legal_entity_id, idempotency_key) DO NOTHING RETURNING id`,
      [input.legalEntityId, requestRef, schedule.hotelRef, input.sourceType.trim(), input.sourceRef.trim(), input.scheduledFor,
        dueAt ?? null, cutoffAt ?? null, input.scheduleConfigId, input.scheduledFor, key, payloadHash, json(input.metadata ?? {})],
    )).rows[0];
    if (inserted) {
      await writeFinanceAudit(tx, {
        legalEntityId: input.legalEntityId, actor: { type: 'SYSTEM', ref: input.actorRef }, action: 'FINANCE.PAYOUT.SCHEDULED_FALLBACK_TRIGGERED',
        entityType: 'PAYOUT_REQUEST', entityId: inserted.id, after: immutablePayload, metadata: { execution: false },
      });
      return { id: inserted.id, duplicate: false };
    }
    const existing = (await tx.query<{ id: string; payloadHash: string }>(
      `SELECT id, payload_hash FROM finance_payout_requests WHERE legal_entity_id=$1 AND idempotency_key=$2 FOR UPDATE`,
      [input.legalEntityId, key],
    )).rows[0];
    if (!existing) throw new SettlementInfrastructureError('IDEMPOTENCY_LOOKUP_FAILED', 'scheduled payout request disappeared during replay');
    if (existing.payloadHash !== payloadHash) throw new SettlementInfrastructureError('IDEMPOTENCY_CONFLICT', 'scheduled payout replay has different immutable data');
    return { id: existing.id, duplicate: true };
  });
}

export async function openReconciliationCase(input: {
  legalEntityId: string;
  payoutRequestId: string;
  caseRef: string;
  reasonCode: string;
  ownerRef?: string;
  metadata?: Record<string, unknown>;
  actorRef: string;
}): Promise<{ id: string }> {
  assertText(input.caseRef, 'caseRef');
  assertText(input.reasonCode, 'reasonCode');
  assertText(input.actorRef, 'actorRef');
  return withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, input.legalEntityId);
    const row = (await tx.query<{ id: string }>(
      `INSERT INTO finance_payout_reconciliation_cases
       (legal_entity_id, payout_request_id, case_ref, reason_code, owner_ref, workflow_metadata)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb) RETURNING id`,
      [input.legalEntityId, input.payoutRequestId, input.caseRef.trim(), input.reasonCode.trim(), input.ownerRef?.trim() || null, json(input.metadata ?? {})],
    )).rows[0];
    if (!row) throw new SettlementInfrastructureError('CREATE_FAILED', 'reconciliation case was not created');
    await writeFinanceAudit(tx, {
      legalEntityId: input.legalEntityId, actor: { type: 'USER', ref: input.actorRef }, action: 'FINANCE.PAYOUT.RECONCILIATION_OPENED',
      entityType: 'PAYOUT_RECONCILIATION_CASE', entityId: row.id,
      after: { payoutRequestId: input.payoutRequestId, reasonCode: input.reasonCode, ownerRef: input.ownerRef ?? null, metadata: input.metadata ?? {} },
    });
    return row;
  });
}

export async function updateReconciliationCase(input: {
  legalEntityId: string;
  caseId: string;
  status: ReconciliationStatus;
  ownerRef?: string;
  resolutionCode?: string;
  metadata?: Record<string, unknown>;
  actorRef: string;
}): Promise<void> {
  assertText(input.actorRef, 'actorRef');
  if (input.status === 'RESOLVED' && !input.resolutionCode?.trim()) throw new SettlementInfrastructureError('INVALID_RESOLUTION', 'resolutionCode is required when resolving a case');
  await withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, input.legalEntityId);
    const before = (await tx.query<{ status: ReconciliationStatus; ownerRef?: string; resolutionCode?: string; workflowMetadata: Record<string, unknown> }>(
      `SELECT status, owner_ref, resolution_code, workflow_metadata FROM finance_payout_reconciliation_cases
       WHERE id=$1 AND legal_entity_id=$2 FOR UPDATE`, [input.caseId, input.legalEntityId],
    )).rows[0];
    if (!before) throw new SettlementInfrastructureError('CASE_NOT_FOUND', 'reconciliation case was not found');
    await tx.query(
      `UPDATE finance_payout_reconciliation_cases SET status=$3, owner_ref=$4, resolution_code=$5,
       workflow_metadata=$6::jsonb, resolved_at=CASE WHEN $3='RESOLVED' THEN now() ELSE NULL END, updated_at=now()
       WHERE id=$1 AND legal_entity_id=$2`,
      [input.caseId, input.legalEntityId, input.status, input.ownerRef?.trim() || null, input.resolutionCode?.trim() || null, json(input.metadata ?? {})],
    );
    await writeFinanceAudit(tx, {
      legalEntityId: input.legalEntityId, actor: { type: 'USER', ref: input.actorRef }, action: 'FINANCE.PAYOUT.RECONCILIATION_UPDATED',
      entityType: 'PAYOUT_RECONCILIATION_CASE', entityId: input.caseId, before,
      after: { status: input.status, ownerRef: input.ownerRef ?? null, resolutionCode: input.resolutionCode ?? null, workflowMetadata: input.metadata ?? {} },
    });
  });
}
