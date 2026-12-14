# P3 Synthetic Seed Report

## Result

Synthetic seed execution completed successfully on 2026-12-13 against a local UTF-8 PostgreSQL test database.

Command executed from the repository root with `NODE_ENV=test` and local `DATABASE_URL`.

`node --import tsx backend/database/scripts/seedEntitlementNeutral.ts`

Observed result counts were:

- Airport subsidy policy versions: 1
- Passenger verification results: 2
- Airport subsidy reservations: 1

The seeded policy is `AIRPORT_DISRUPTION_SUBSIDY` for airport `HAN` with one active version effective from 2026-01-01.

Passenger fixture `SYN-PAX-HAN-001` is `VERIFIED`. Passenger fixture `SYN-PAX-HAN-002` is `REVIEW_REQUIRED`.

One reservation was created for the verified passenger and transitioned from `CREATED` to `RESERVED`.

## Synthetic provenance

All P3 seed records use synthetic passenger, booking and disruption references. Verification method is `SYNTHETIC_DEMO_ASSERTION`. No production CCCD data is stored.

## Deliberately unresolved

The seed does not encode OQ-06, OQ-16 or OQ-18. It does not choose the operational moment for reserve or consume, and it does not calculate subsidy by adult, child, room or booking. It does not create booking charges, AR/AP, payout or refund records.

## Verification evidence

Targeted unit tests passed 2/2.

Targeted database tests passed 5/5 on a local UTF-8 test database.

Backend TypeScript typecheck passed.
