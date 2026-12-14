# Finance MVP Seed Report

Status date: 2026-12-13

Script: `backend/database/scripts/seedFinanceMvpFinalization.ts`

Fixture: `AIRREST-FINANCE-MVP-FINALIZATION-001`

## Demo accounts

- Hotel finance: `finance.hotel@demo.airrest.vn`
- Admin finance: `finance.admin@demo.airrest.vn`
- Demo password used by local E2E: `Demo@2026`

## Deterministic fixture

The seed creates or refreshes linked demo records for legal entity, airport payer, station, flight, booking, payment, refund, subsidy policy, passenger verification, subsidy reservation, airport receivable, hotel payout and payout line.

Expected values verified from seed output:

- Airport receivable: 200,000 VND
- Customer payment: 500,000 VND
- Refund: 100,000 VND
- Hotel payout requestable amount: 450,000 VND
- Initial hotel payout status: `LOCKED`

Seed count verification returned one record for each major seeded Finance object tested by the script.

## Cleanup behavior

Finance core records are intentionally immutable. The finalization cleanup therefore resets the mutable hotel payout-request workflow and returns the deterministic hotel payout to `LOCKED` instead of disabling immutable Finance protections or deleting ledger-adjacent records.

The cleanup and reseed sequence was executed successfully on the local test database.

The script refuses to run unless `NODE_ENV=test` and the target database host is local.

