import { json, withTransaction } from '../../../database/pg';
import { setFinanceLegalEntityContext } from '../core';

export type PassengerVerificationStatus = 'VERIFIED' | 'REJECTED' | 'REVIEW_REQUIRED';
export type SubsidyReservationState = 'CREATED' | 'RESERVED' | 'CONSUMED' | 'RELEASED' | 'EXPIRED';

export class EntitlementNeutralError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = 'EntitlementNeutralError';
  }
}

const text = (value: string, field: string) => {
  const normalized = value.trim();
  if (!normalized) throw new EntitlementNeutralError('ENTITLEMENT_INVALID_INPUT', `${field} is required`);
  return normalized;
};

export const normalizeAirportCode = (value: string): string => {
  const code = text(value, 'airportCode').toUpperCase();
  if (!/^[A-Z0-9]{3,8}$/.test(code)) throw new EntitlementNeutralError('ENTITLEMENT_INVALID_AIRPORT', 'airportCode must contain 3-8 uppercase letters or digits');
  return code;
};

export const assertPolicyWindow = (from: Date, to?: Date): void => {
  if (Number.isNaN(from.getTime()) || (to && Number.isNaN(to.getTime())) || (to && to <= from)) {
    throw new EntitlementNeutralError('ENTITLEMENT_INVALID_EFFECTIVE_WINDOW', 'policy effective window is invalid');
  }
};

export const assertReservationTransition = (from: SubsidyReservationState, to: SubsidyReservationState): void => {
  const allowed: Record<SubsidyReservationState, readonly SubsidyReservationState[]> = {
    CREATED: ['RESERVED', 'RELEASED', 'EXPIRED'],
    RESERVED: ['CONSUMED', 'RELEASED', 'EXPIRED'],
    CONSUMED: [], RELEASED: [], EXPIRED: [],
  };
  if (from !== to && !allowed[from].includes(to)) {
    throw new EntitlementNeutralError('ENTITLEMENT_INVALID_TRANSITION', `invalid reservation transition ${from} -> ${to}`);
  }
};

export async function createAirportSubsidyPolicyVersion(input: {
  legalEntityId: string; airportCode: string; policyCode: string; versionNo: number;
  status?: 'DRAFT' | 'ACTIVE'; effectiveFrom: Date; effectiveTo?: Date;
  verificationRules?: Record<string, unknown>; provenance?: Record<string, unknown>; createdByActorRef: string;
}): Promise<{ id: string }> {
  assertPolicyWindow(input.effectiveFrom, input.effectiveTo);
  if (!Number.isInteger(input.versionNo) || input.versionNo <= 0) throw new EntitlementNeutralError('ENTITLEMENT_INVALID_INPUT', 'versionNo must be a positive integer');
  const airportCode = normalizeAirportCode(input.airportCode);
  const policyCode = text(input.policyCode, 'policyCode');
  const actor = text(input.createdByActorRef, 'createdByActorRef');
  return withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, input.legalEntityId);
    const row = (await tx.query<{ id: string }>(
      `INSERT INTO finance_airport_subsidy_policy_versions
       (legal_entity_id, airport_code, policy_code, version_no, status, effective_from, effective_to, verification_rules, provenance, created_by_actor_ref)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10) RETURNING id`,
      [input.legalEntityId, airportCode, policyCode, input.versionNo, input.status ?? 'DRAFT', input.effectiveFrom, input.effectiveTo ?? null,
       json(input.verificationRules ?? {}), json(input.provenance ?? {}), actor],
    )).rows[0];
    if (!row) throw new EntitlementNeutralError('ENTITLEMENT_CREATE_FAILED', 'policy version was not created');
    return row;
  });
}

export async function findEffectiveAirportSubsidyPolicy(input: { legalEntityId: string; airportCode: string; policyCode: string; at: Date }) {
  const airportCode = normalizeAirportCode(input.airportCode);
  return withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, input.legalEntityId);
    return (await tx.query<{ id: string; versionNo: number; verificationRules: Record<string, unknown>; provenance: Record<string, unknown> }>(
      `SELECT id, version_no AS "versionNo", verification_rules AS "verificationRules", provenance
       FROM finance_airport_subsidy_policy_versions
       WHERE legal_entity_id=$1 AND airport_code=$2 AND policy_code=$3 AND status='ACTIVE'
         AND effective_from <= $4 AND (effective_to IS NULL OR $4 < effective_to)
       ORDER BY effective_from DESC LIMIT 1`,
      [input.legalEntityId, airportCode, text(input.policyCode, 'policyCode'), input.at],
    )).rows[0];
  });
}

export async function recordPassengerVerification(input: {
  legalEntityId: string; policyVersionId: string; passengerRef: string; airportCode: string;
  status: PassengerVerificationStatus; method: string; evidence?: Record<string, unknown>;
  provenance?: Record<string, unknown>; requestKey: string; verifiedAt: Date;
}): Promise<{ id: string; duplicate: boolean }> {
  const airportCode = normalizeAirportCode(input.airportCode);
  const passengerRef = text(input.passengerRef, 'passengerRef');
  const method = text(input.method, 'method');
  const requestKey = text(input.requestKey, 'requestKey');
  return withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, input.legalEntityId);
    const policy = (await tx.query<{ airportCode: string }>(
      `SELECT airport_code FROM finance_airport_subsidy_policy_versions WHERE id=$1 AND legal_entity_id=$2`,
      [input.policyVersionId, input.legalEntityId],
    )).rows[0];
    if (!policy || policy.airportCode !== airportCode) throw new EntitlementNeutralError('ENTITLEMENT_POLICY_MISMATCH', 'policy version does not match legal entity and airport');
    const inserted = (await tx.query<{ id: string }>(
      `INSERT INTO finance_passenger_verification_results
       (legal_entity_id, policy_version_id, passenger_ref, airport_code, verification_status, verification_method, evidence, provenance, request_key, verified_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10)
       ON CONFLICT (legal_entity_id, request_key) DO NOTHING RETURNING id`,
      [input.legalEntityId, input.policyVersionId, passengerRef, airportCode, input.status, method, json(input.evidence ?? {}), json(input.provenance ?? {}), requestKey, input.verifiedAt],
    )).rows[0];
    if (inserted) return { id: inserted.id, duplicate: false };
    const existing = (await tx.query<{ id: string }>(`SELECT id FROM finance_passenger_verification_results WHERE legal_entity_id=$1 AND request_key=$2`, [input.legalEntityId, requestKey])).rows[0];
    if (!existing) throw new EntitlementNeutralError('ENTITLEMENT_CONFLICT', 'verification request key conflict could not be resolved');
    return { id: existing.id, duplicate: true };
  });
}

export async function createAirportSubsidyReservation(input: {
  legalEntityId: string; policyVersionId: string; verificationResultId: string; passengerRef: string;
  airportCode: string; reservationRef: string; provenance?: Record<string, unknown>;
}): Promise<{ id: string }> {
  const airportCode = normalizeAirportCode(input.airportCode);
  return withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, input.legalEntityId);
    const verified = (await tx.query<{ passengerRef: string; airportCode: string; policyVersionId: string; verificationStatus: PassengerVerificationStatus }>(
      `SELECT passenger_ref, airport_code, policy_version_id, verification_status FROM finance_passenger_verification_results
       WHERE id=$1 AND legal_entity_id=$2`, [input.verificationResultId, input.legalEntityId],
    )).rows[0];
    if (!verified || verified.verificationStatus !== 'VERIFIED' || verified.passengerRef !== text(input.passengerRef, 'passengerRef') || verified.airportCode !== airportCode || verified.policyVersionId !== input.policyVersionId) {
      throw new EntitlementNeutralError('ENTITLEMENT_VERIFICATION_REQUIRED', 'matching VERIFIED passenger verification is required');
    }
    const row = (await tx.query<{ id: string }>(
      `INSERT INTO finance_airport_subsidy_reservations
       (legal_entity_id, policy_version_id, verification_result_id, passenger_ref, airport_code, reservation_ref, provenance)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb) RETURNING id`,
      [input.legalEntityId, input.policyVersionId, input.verificationResultId, verified.passengerRef, airportCode, text(input.reservationRef, 'reservationRef'), json(input.provenance ?? {})],
    )).rows[0];
    if (!row) throw new EntitlementNeutralError('ENTITLEMENT_CREATE_FAILED', 'subsidy reservation was not created');
    return row;
  });
}

export async function transitionAirportSubsidyReservation(input: { legalEntityId: string; reservationId: string; to: SubsidyReservationState; consumeKey?: string }) {
  return withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, input.legalEntityId);
    const current = (await tx.query<{ state: SubsidyReservationState }>(
      `SELECT state FROM finance_airport_subsidy_reservations WHERE id=$1 AND legal_entity_id=$2 FOR UPDATE`, [input.reservationId, input.legalEntityId],
    )).rows[0];
    if (!current) throw new EntitlementNeutralError('ENTITLEMENT_NOT_FOUND', 'subsidy reservation was not found');
    assertReservationTransition(current.state, input.to);
    const consumeKey = input.to === 'CONSUMED' ? text(input.consumeKey ?? '', 'consumeKey') : null;
    await tx.query(`UPDATE finance_airport_subsidy_reservations SET state=$3, consume_key=$4, updated_at=now() WHERE id=$1 AND legal_entity_id=$2`, [input.reservationId, input.legalEntityId, input.to, consumeKey]);
    return { id: input.reservationId, state: input.to };
  });
}
