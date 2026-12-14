# FIS-01 — Change Manifest

## Git baseline

Start-of-task HEAD: `5736ccf`.

## FIS-01 files created

### Source and database

- `backend/database/migrations/041_financial_core.sql`
- `backend/services/finance/core/index.ts`
- `backend/database/scripts/seedFinanceCore.ts`

### Tests

- `backend/tests/financeCore.test.ts`
- `backend/tests/financeCore.unit.test.ts`

### Documentation

- `docs/financial_management/implementation/fis01/IMPLEMENTATION_PLAN.md`
- `IMPLEMENTATION_REPORT.md`
- `DATABASE_MIGRATION_REPORT.md`
- `API_AND_INTERNAL_CONTRACT.md`
- `TEST_EXECUTION_REPORT.md`
- `FINANCIAL_INVARIANT_REPORT.md`
- `SECURITY_TEST_REPORT.md`
- `CONCURRENCY_TEST_REPORT.md`
- `REGRESSION_TEST_REPORT.md`
- `SEED_REPORT.md`
- `UPDATED_RTM.md`
- `INDEPENDENT_ACCEPTANCE_AUDIT.md`
- `CHANGE_MANIFEST.md`
- `OPEN_ISSUES.md`

## Pre-existing working-tree changes recorded before FIS-01

These were preserved and not modified by FIS-01 work:

- `backend/package.json`
- root `package.json`
- `backend/database/scripts/seedAdditionalBusinesses.ts`
- `backend/database/scripts/syncHotelImagesToR2.ts`

## Additional out-of-scope drift observed later

The following changes appeared in the working tree during execution and were not edited/reverted as part of FIS-01:

- `backend/services/delay/demoPassengers.ts`
- `backend/services/flights/flights.service.ts`
- `backend/database/scripts/backfillDemoPassengerIdentity.ts`

## Validation

`git diff --check` PASS. Only line-ending warnings were reported for unrelated existing files.

No commit was created.

Late final-status drift also observed and not touched by FIS-01:

- `backend/scripts/check-media-endpoint.ts`
