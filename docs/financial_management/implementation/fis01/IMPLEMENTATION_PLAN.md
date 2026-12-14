# FIS-01 — Implementation Plan

## Authorization and boundary

Owner authorization covers only `FIS-01 — Financial Core Neutral Kernel`. No Booking Finance, Subsidy, Direct Collection, AR/AP recognition, refund, settlement, payout, revenue posting, real-money integration or production-data mutation is included.

## Baseline

- Git HEAD at start: `5736ccf`.
- Pre-existing changes preserved: `backend/package.json`, root `package.json`, `backend/database/scripts/seedAdditionalBusinesses.ts`, `backend/database/scripts/syncHotelImagesToR2.ts`.
- Existing operational `ledger_entries` remains unchanged and is not the accounting subledger.
- Existing `withTransaction`, PostgreSQL migration runner and test-local embedded PostgreSQL are reused.

## Dependency mapping

| Capability | Dependency | FIS-01 decision |
|---|---|---|
| Financial Event Engine | PostgreSQL transaction + unique key | Implement neutral event identity and payload fingerprint |
| Idempotency | Event unique key | Scope by legal entity + event type + idempotency key |
| Double-entry journal | Event + period | Separate header/lines, integer minor units |
| Balance validation | Journal lines | DB trigger at POSTED transition, per currency |
| POSTED immutability | Journal header/lines | DB triggers reject update/delete and late line insert |
| Exact reversal | Posted journal | New linked journal, exact debit/credit swap, one reversal per original |
| Audit trail | Finance entity scope | Separate append-only finance audit table for legal-entity isolation |
| Transactional outbox | Financial event transaction | Same transaction, dedupe, lease/retry/dead states |
| Finance period shell | Legal entity | OPEN/CLOSING/CLOSED, posting only to OPEN; no OQ-20 reopen policy |
| Legal entity isolation | RLS + transaction context | `app.finance_legal_entity_id` policy and restricted-role tests |

## Implementation sequence

1. Add migration `041_financial_core.sql`.
2. Add neutral internal service module under `backend/services/finance/core`.
3. Add synthetic local/test-only seed with cleanup guard.
4. Add DB integration, security and concurrency tests.
5. Run typecheck, targeted FIS-01 tests, full backend DB tests and regression tests.
6. Produce evidence reports, RTM update, change manifest and independent acceptance audit.

## Decision gate

No OQ-01..OQ-20 is required to implement this kernel. OQ-20 remains open. The period behavior in FIS-01 is a safe shell that blocks posting into CLOSED periods and does not implement a reopen/correction policy.

## Acceptance mapping

FIS-TC-01..10 plus the Owner-mandated idempotency payload conflict, concurrency, rollback, duplicate reversal, outbox redelivery, RLS isolation, VND precision and event-to-journal traceability will be automated. PASS is forbidden until execution evidence exists.
