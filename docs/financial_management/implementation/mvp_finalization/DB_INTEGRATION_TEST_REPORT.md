# DB Integration Test Report

Status date: 2026-12-13

## freshDb() root cause

`freshDb()` calls `connectDb()` before every database reset. `connectDb()` previously created a new `pg.Pool` on every call and replaced the module-level pool reference without closing the previous pool. Repeated integration resets therefore leaked PostgreSQL connections and eventually produced `freshDb()` timeouts.

The current fix in `backend/database/pg.ts` reuses the existing pool when `pool` and `pooled` already exist. This addresses the connection leak instead of increasing test timeouts.

## Verified local database

Local test database used during finalization:

`postgres://postgres:postgres@localhost:54329/airrest`

## Finance targeted DB result

Command was executed through Windows CMD with `NODE_ENV=test`, `RUN_DB_TESTS=1` and the local `DATABASE_URL`.

- Test files: 13 passed / 13
- Tests: 60 passed / 60
- Result: PASS

Covered suites include hotel payout requests, payment MVP controls, operational debts, finance entitlements, Financial Foundation, Payment Allocation, Settlement Infrastructure and Entitlement Infrastructure.

## Full DB regression result

The package script `test:db` uses Unix inline environment syntax and cannot run directly under Windows CMD. The same Vitest suite was therefore executed using CMD environment variables followed by `npx vitest run`.

- Test files: 89 passed, 20 failed, 109 total
- Tests: 810 passed, 58 failed, 9 skipped, 877 total
- Result: PARTIAL

Observed failure clusters are outside the targeted Finance finalization path and include Google passenger linking, stale rate-limit expectations, shuttle availability assumptions, delay passenger identity changes, a migration-list expectation that stops at migration 038, and several legacy integration fixtures.

No targeted Finance suite failed in the 60-test Finance run.

