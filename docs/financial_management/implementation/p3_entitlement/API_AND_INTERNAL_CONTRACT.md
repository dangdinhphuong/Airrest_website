# P3 MVP Use Case 1 API and Internal Contract

## Scope

This contract covers airport subsidy policy selection and passenger verification only. It is intentionally limited to the data and service boundaries needed for MVP use case 1.

Open questions OQ-06, OQ-16 and OQ-18 remain unresolved. This contract does not choose booking, check-in, accommodation, payout, refund, accounting, or settlement milestones. It does not define production CCCD storage or subsidy allocation by adult, child, room, or booking.

## Service contracts

### Create airport subsidy policy version

`createAirportSubsidyPolicyVersion(input)` creates a policy version scoped by legal entity, airport and policy code.

Required fields include `legalEntityId`, `airportCode`, `policyCode`, `versionNo`, `effectiveFrom`, and `createdByActorRef`.

Optional fields include `effectiveTo`, `verificationRules`, `provenance`, and status `DRAFT` or `ACTIVE`.

Active versions for the same legal entity, airport and policy code cannot overlap in effective time.

### Find effective airport subsidy policy

`findEffectiveAirportSubsidyPolicy(input)` resolves one `ACTIVE` version using a half-open effective interval `[effectiveFrom, effectiveTo)`.

### Record passenger verification

`recordPassengerVerification(input)` stores a neutral verification result using one of `VERIFIED`, `REJECTED`, or `REVIEW_REQUIRED`.

The result is tied to the selected airport subsidy policy version and airport. `requestKey` is unique within the legal entity and supports idempotent replay.

`evidence` and `provenance` are JSON payloads. P3 demo data uses synthetic references only. No production identity document field exists in this schema.

### Create airport subsidy reservation

`createAirportSubsidyReservation(input)` requires a matching `VERIFIED` passenger verification result for the same legal entity, policy version, passenger and airport.

The created reservation begins in `CREATED` state.

### Transition subsidy reservation

`transitionAirportSubsidyReservation(input)` supports the technical lifecycle below.

- `CREATED -> RESERVED | RELEASED | EXPIRED`
- `RESERVED -> CONSUMED | RELEASED | EXPIRED`

A transition to `CONSUMED` requires `consumeKey`. The database enforces uniqueness of `consumeKey` per legal entity.

The caller decides when a lifecycle transition is requested. P3 does not map these transitions to booking or operational milestones.

## API-ready request shapes

A future internal HTTP adapter can map request bodies directly to the service inputs below without adding business decisions.

```json
{
  "legalEntityId": "uuid",
  "airportCode": "HAN",
  "policyCode": "AIRPORT_DISRUPTION_SUBSIDY",
  "at": "2026-06-01T10:00:00Z"
}
```

```json
{
  "legalEntityId": "uuid",
  "policyVersionId": "uuid",
  "passengerRef": "SYN-PAX-HAN-001",
  "airportCode": "HAN",
  "status": "VERIFIED",
  "method": "SYNTHETIC_DEMO_ASSERTION",
  "evidence": { "synthetic": true },
  "provenance": { "synthetic": true },
  "requestKey": "verify-request-001",
  "verifiedAt": "2026-06-01T10:00:00Z"
}
```

```json
{
  "legalEntityId": "uuid",
  "policyVersionId": "uuid",
  "verificationResultId": "uuid",
  "passengerRef": "SYN-PAX-HAN-001",
  "airportCode": "HAN",
  "reservationRef": "SYN-SUBSIDY-RES-001",
  "provenance": { "synthetic": true }
}
```

```json
{
  "legalEntityId": "uuid",
  "reservationId": "uuid",
  "to": "CONSUMED",
  "consumeKey": "synthetic-consume-key-001"
}
```

## Persistence contract

Migration `044_entitlement_neutral_infrastructure.sql` creates only these P3 tables.

- `finance_airport_subsidy_policy_versions`
- `finance_passenger_verification_results`
- `finance_airport_subsidy_reservations`

All three use the existing finance legal-entity scope and RLS function from the finance foundation.
