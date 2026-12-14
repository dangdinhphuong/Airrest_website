# FIS-01 — Updated RTM

## Functional Requirements

| Requirement | FIS implementation | Test evidence |
|---|---|---|
| FR-013 double-entry journal | separate header/lines and balance trigger | FIS-TC-01, FIS-TC-02 |
| FR-014 immutable journal and reversal | POSTED guards and exact linked reversal | FIS-TC-05, FIS-TC-06 |
| FR-035 audit foundation | legal-entity finance audit and trace | audit/trace test |
| FR-036 outbox foundation | transactional outbox, retry and lease | FIS-TC-07 |

## Non-functional Requirements

| NFR | Coverage |
|---|---|
| NFR-001 integer minor unit | safe-integer service validation plus bigint DB |
| NFR-002 balance in one transaction | DB posting trigger and rollback test |
| NFR-003 idempotent monetary command foundation | event uniqueness, payload conflict and restart replay |
| NFR-004 concurrency/version foundation | 20 concurrent identical requests |
| NFR-005 sensitive action audit | append-only finance audit |
| NFR-008 transactional outbox | same transaction as journal posting |

## Gaps

| Gap | FIS-01 closure evidence |
|---|---|
| GAP-03 | separate finance subledger created. Legacy operational ledger unchanged |
| GAP-16 | neutral financial event foundation created. Business accounting event policy remains inactive |
| GAP-28 | duplicate and replay controls implemented |
| GAP-40 | double-entry finance subledger implemented |
| GAP-44 | financial transactional outbox implemented |

## Existing test IDs mapped into FIS evidence

- TC-013 -> balanced journal test.
- TC-014 -> immutable journal and exact reversal tests.
- TC-035 -> finance audit and trace test.
- TC-036 -> transactional outbox test.
- TC-G003 -> separate subledger schema review.
- TC-G016 -> neutral event kernel and no-policy-leakage test.
- TC-G028 -> duplicate, replay and concurrency tests.
- TC-G040 -> journal balance and immutability tests.
- TC-G044 -> outbox atomicity and retry tests.

## FIS-specific tests

FIS-TC-01 through FIS-TC-10 all PASS in the final targeted run. Owner-added cases for payload conflict, concurrency, explicit rollback, duplicate reversal, VND precision, traceability and seed repeatability also PASS.
