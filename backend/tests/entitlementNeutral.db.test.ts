import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, db, freshDb } from './support/db';
import {
  createAirportSubsidyPolicyVersion,
  createAirportSubsidyReservation,
  findEffectiveAirportSubsidyPolicy,
  recordPassengerVerification,
  transitionAirportSubsidyReservation,
} from '../services/finance/entitlement';

const run = process.env.RUN_DB_TESTS ? describe : describe.skip;

async function entity() {
  const id = randomUUID();
  await db.query('INSERT INTO finance_legal_entities (id, entity_ref, display_name) VALUES ($1,$2,$3)', [id, `P3-${id}`, 'P3 Synthetic Entity']);
  return id;
}

run('P3 airport subsidy policy + passenger verification DB contracts', () => {
  beforeAll(async () => freshDb());
  beforeEach(async () => {
    await db.query(`TRUNCATE TABLE finance_airport_subsidy_reservations, finance_passenger_verification_results,
      finance_airport_subsidy_policy_versions, finance_legal_entities RESTART IDENTITY CASCADE`);
  });
  afterAll(async () => closeDb());

  it('resolves effective airport policy version with half-open dating', async () => {
    const legalEntityId = await entity();
    await createAirportSubsidyPolicyVersion({ legalEntityId, airportCode: 'HAN', policyCode: 'AIRPORT_DISRUPTION_SUBSIDY', versionNo: 1, status: 'ACTIVE', effectiveFrom: new Date('2026-01-01T00:00:00Z'), effectiveTo: new Date('2026-07-01T00:00:00Z'), createdByActorRef: 'synthetic-maker' });
    await createAirportSubsidyPolicyVersion({ legalEntityId, airportCode: 'HAN', policyCode: 'AIRPORT_DISRUPTION_SUBSIDY', versionNo: 2, status: 'ACTIVE', effectiveFrom: new Date('2026-07-01T00:00:00Z'), createdByActorRef: 'synthetic-maker' });
    expect((await findEffectiveAirportSubsidyPolicy({ legalEntityId, airportCode: 'HAN', policyCode: 'AIRPORT_DISRUPTION_SUBSIDY', at: new Date('2026-06-30T23:59:59Z') }))?.versionNo).toBe(1);
    expect((await findEffectiveAirportSubsidyPolicy({ legalEntityId, airportCode: 'HAN', policyCode: 'AIRPORT_DISRUPTION_SUBSIDY', at: new Date('2026-07-01T00:00:00Z') }))?.versionNo).toBe(2);
  });

  it('rejects overlapping ACTIVE policy windows', async () => {
    const legalEntityId = await entity();
    await createAirportSubsidyPolicyVersion({ legalEntityId, airportCode: 'HAN', policyCode: 'AIRPORT_DISRUPTION_SUBSIDY', versionNo: 1, status: 'ACTIVE', effectiveFrom: new Date('2026-01-01T00:00:00Z'), effectiveTo: new Date('2026-12-31T00:00:00Z'), createdByActorRef: 'synthetic-maker' });
    await expect(createAirportSubsidyPolicyVersion({ legalEntityId, airportCode: 'HAN', policyCode: 'AIRPORT_DISRUPTION_SUBSIDY', versionNo: 2, status: 'ACTIVE', effectiveFrom: new Date('2026-06-01T00:00:00Z'), createdByActorRef: 'synthetic-maker' })).rejects.toBeTruthy();
  });

  it('stores synthetic passenger verification and idempotently replays request key', async () => {
    const legalEntityId = await entity();
    const policy = await createAirportSubsidyPolicyVersion({ legalEntityId, airportCode: 'HAN', policyCode: 'AIRPORT_DISRUPTION_SUBSIDY', versionNo: 1, status: 'ACTIVE', effectiveFrom: new Date('2026-01-01T00:00:00Z'), createdByActorRef: 'synthetic-maker' });
    const input = { legalEntityId, policyVersionId: policy.id, passengerRef: 'SYN-PAX-001', airportCode: 'HAN', status: 'VERIFIED' as const, method: 'SYNTHETIC_DEMO_ASSERTION', evidence: { synthetic: true }, provenance: { synthetic: true }, requestKey: 'verify-001', verifiedAt: new Date('2026-06-01T00:00:00Z') };
    const first = await recordPassengerVerification(input);
    const replay = await recordPassengerVerification(input);
    expect(first.duplicate).toBe(false);
    expect(replay).toEqual({ id: first.id, duplicate: true });
  });

  it('requires matching VERIFIED result before creating subsidy reservation', async () => {
    const legalEntityId = await entity();
    const policy = await createAirportSubsidyPolicyVersion({ legalEntityId, airportCode: 'HAN', policyCode: 'AIRPORT_DISRUPTION_SUBSIDY', versionNo: 1, status: 'ACTIVE', effectiveFrom: new Date('2026-01-01T00:00:00Z'), createdByActorRef: 'synthetic-maker' });
    const review = await recordPassengerVerification({ legalEntityId, policyVersionId: policy.id, passengerRef: 'SYN-PAX-001', airportCode: 'HAN', status: 'REVIEW_REQUIRED', method: 'SYNTHETIC_DEMO_ASSERTION', requestKey: 'verify-review', verifiedAt: new Date('2026-06-01T00:00:00Z') });
    await expect(createAirportSubsidyReservation({ legalEntityId, policyVersionId: policy.id, verificationResultId: review.id, passengerRef: 'SYN-PAX-001', airportCode: 'HAN', reservationRef: 'RES-REVIEW' })).rejects.toMatchObject({ code: 'ENTITLEMENT_VERIFICATION_REQUIRED' });
  });

  it('enforces reservation lifecycle and consume-key uniqueness without defining business milestone', async () => {
    const legalEntityId = await entity();
    const policy = await createAirportSubsidyPolicyVersion({ legalEntityId, airportCode: 'HAN', policyCode: 'AIRPORT_DISRUPTION_SUBSIDY', versionNo: 1, status: 'ACTIVE', effectiveFrom: new Date('2026-01-01T00:00:00Z'), createdByActorRef: 'synthetic-maker' });
    const verification = await recordPassengerVerification({ legalEntityId, policyVersionId: policy.id, passengerRef: 'SYN-PAX-001', airportCode: 'HAN', status: 'VERIFIED', method: 'SYNTHETIC_DEMO_ASSERTION', requestKey: 'verify-good', verifiedAt: new Date('2026-06-01T00:00:00Z') });
    const a = await createAirportSubsidyReservation({ legalEntityId, policyVersionId: policy.id, verificationResultId: verification.id, passengerRef: 'SYN-PAX-001', airportCode: 'HAN', reservationRef: 'RES-A' });
    const b = await createAirportSubsidyReservation({ legalEntityId, policyVersionId: policy.id, verificationResultId: verification.id, passengerRef: 'SYN-PAX-001', airportCode: 'HAN', reservationRef: 'RES-B' });
    await transitionAirportSubsidyReservation({ legalEntityId, reservationId: a.id, to: 'RESERVED' });
    await transitionAirportSubsidyReservation({ legalEntityId, reservationId: b.id, to: 'RESERVED' });
    await transitionAirportSubsidyReservation({ legalEntityId, reservationId: a.id, to: 'CONSUMED', consumeKey: 'CONSUME-SYN-001' });
    await expect(transitionAirportSubsidyReservation({ legalEntityId, reservationId: b.id, to: 'CONSUMED', consumeKey: 'CONSUME-SYN-001' })).rejects.toBeTruthy();
  });
});
