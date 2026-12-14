# FIS-01 — Test Execution Report

## Final targeted gate

Command family used on Windows PowerShell:

- `npm.cmd run typecheck -w @airrest/backend`
- `RUN_DB_TESTS` set in PowerShell, then root `vitest.cmd` invoked from `backend`

Final result:

- Typecheck: PASS.
- Test files: 2 passed.
- Tests: 17 passed, 0 failed.

## Mandatory behavior coverage

| Requirement | Evidence | Result |
|---|---|---|
| Balanced journal | FIS-TC-01 | PASS |
| Unbalanced journal rollback | FIS-TC-02 | PASS |
| Duplicate transaction | FIS-TC-03 | PASS |
| Replay after DB pool reconnect | FIS-TC-04 | PASS |
| Same key different payload | dedicated idempotency conflict test | PASS |
| 20 concurrent duplicate requests | concurrency test | PASS |
| Explicit transaction rollback | rollback test | PASS |
| POSTED update/delete/late line write | FIS-TC-05 | PASS |
| Exact reversal | FIS-TC-06 | PASS |
| Duplicate reversal blocked | FIS-TC-06 extension | PASS |
| Outbox atomicity | unbalanced rollback + outbox assertion | PASS |
| Outbox duplicate delivery/retry | FIS-TC-07 | PASS |
| Legal entity RLS isolation | FIS-TC-09 | PASS |
| Closed period validation | FIS-TC-08 | PASS |
| Audit trail | trace/audit test | PASS |
| VND integer precision | 9,000,000,000,001 VND minor-unit test | PASS |
| Event to journal to outbox trace | trace test | PASS |
| No business policy leakage | FIS-TC-10 | PASS |
| Synthetic seed repeatability/cleanup | seed test | PASS |

## Unit tests

2/2 PASS.

- Canonical nested JSON hashing is deterministic across object key ordering.
- Fractional minor-unit money is rejected before a DB transaction is opened.

## Regression execution

See `REGRESSION_TEST_REPORT.md`. The full repository suite contains unrelated baseline failures, so the overall task remains PARTIAL PASS.
