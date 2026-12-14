import { env } from '../../config/env';
import { closeDb, connectDb, db } from '../pg';
import { runMigrations } from '../migrate';
import {
  createAirportSubsidyPolicyVersion,
  recordPassengerVerification,
  createAirportSubsidyReservation,
  transitionAirportSubsidyReservation,
} from '../../services/finance/entitlement';

const IDS = {
  legalEntityId: '00000000-0000-4000-8000-000000000101',
  passengerA: 'SYN-PAX-HAN-001',
  passengerB: 'SYN-PAX-HAN-002',
} as const;

const ensureSafeTarget = (): void => {
  const local = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(env.DATABASE_URL);
  if (env.NODE_ENV !== 'test' || !local) throw new Error('P3 entitlement seed only runs with NODE_ENV=test and local PostgreSQL');
};

export async function seedEntitlementNeutral() {
  ensureSafeTarget();
  await runMigrations();
  await db.query(
    `INSERT INTO finance_legal_entities (id, entity_ref, display_name)
     VALUES ($1,'LE_SYN_AIRREST_01','Synthetic AIRREST Entity') ON CONFLICT (id) DO NOTHING`,
    [IDS.legalEntityId],
  );

  const policy = await createAirportSubsidyPolicyVersion({
    legalEntityId: IDS.legalEntityId,
    airportCode: 'HAN',
    policyCode: 'AIRPORT_DISRUPTION_SUBSIDY',
    versionNo: 1,
    status: 'ACTIVE',
    effectiveFrom: new Date('2026-01-01T00:00:00Z'),
    verificationRules: {
      requireFlightDisruptionEvidence: true,
      requirePassengerBookingMatch: true,
      productionIdentityDocumentStorage: 'UNDECIDED',
    },
    provenance: { synthetic: true, fixture: 'P3-MVP-UC1' },
    createdByActorRef: 'SYN-POLICY-ACTOR',
  });

  const verified = await recordPassengerVerification({
    legalEntityId: IDS.legalEntityId,
    policyVersionId: policy.id,
    passengerRef: IDS.passengerA,
    airportCode: 'HAN',
    status: 'VERIFIED',
    method: 'SYNTHETIC_DEMO_ASSERTION',
    evidence: { synthetic: true, bookingRef: 'SYN-BKG-001', disruptionRef: 'SYN-DLY-001' },
    provenance: { synthetic: true, source: 'seedEntitlementNeutral' },
    requestKey: 'p3-seed-verify-han-001',
    verifiedAt: new Date('2026-06-01T10:00:00Z'),
  });

  await recordPassengerVerification({
    legalEntityId: IDS.legalEntityId,
    policyVersionId: policy.id,
    passengerRef: IDS.passengerB,
    airportCode: 'HAN',
    status: 'REVIEW_REQUIRED',
    method: 'SYNTHETIC_DEMO_ASSERTION',
    evidence: { synthetic: true, reason: 'booking-match-inconclusive' },
    provenance: { synthetic: true, source: 'seedEntitlementNeutral' },
    requestKey: 'p3-seed-verify-han-002',
    verifiedAt: new Date('2026-06-01T10:05:00Z'),
  });

  const reservation = await createAirportSubsidyReservation({
    legalEntityId: IDS.legalEntityId,
    policyVersionId: policy.id,
    verificationResultId: verified.id,
    passengerRef: IDS.passengerA,
    airportCode: 'HAN',
    reservationRef: 'SYN-SUBSIDY-RES-001',
    provenance: { synthetic: true, useCase: 'airport-subsidy-policy-passenger-verification' },
  });
  await transitionAirportSubsidyReservation({ legalEntityId: IDS.legalEntityId, reservationId: reservation.id, to: 'RESERVED' });

  const counts = {
    policies: (await db.query<{ n: number }>('SELECT count(*)::int AS n FROM finance_airport_subsidy_policy_versions WHERE legal_entity_id=$1', [IDS.legalEntityId])).rows[0]!.n,
    verifications: (await db.query<{ n: number }>('SELECT count(*)::int AS n FROM finance_passenger_verification_results WHERE legal_entity_id=$1', [IDS.legalEntityId])).rows[0]!.n,
    reservations: (await db.query<{ n: number }>('SELECT count(*)::int AS n FROM finance_airport_subsidy_reservations WHERE legal_entity_id=$1', [IDS.legalEntityId])).rows[0]!.n,
  };
  return { policyId: policy.id, verifiedId: verified.id, reservationId: reservation.id, counts };
}

async function main() {
  ensureSafeTarget();
  await connectDb();
  try { console.log(JSON.stringify(await seedEntitlementNeutral(), null, 2)); }
  finally { await closeDb(); }
}

if (require.main === module) void main().catch((error) => { console.error(error); process.exitCode = 1; });
