# FIS-01 — Regression Test Report

## Overall result

Repository regression baseline is not green, but clean before/after evidence now demonstrates that FIS-01 introduced no new regression.

## Non-DB backend regression

Baseline: 232 pass, 1 fail, 546 skip out of 779 tests.

Current: 234 pass, 1 fail, 579 skip out of 814 tests.

The single failure is `google-passenger.unit.test.ts` in the existing Google account linking behavior. It expects `GOOGLE_LINK_REQUIRED` but receives a TypeError. FIS-01 does not modify Google passenger authentication code.

## Full DB backend regression

Baseline: 743 pass, 27 fail, 9 skip out of 779 tests.

Current: 778 pass, 27 fail, 9 skip out of 814 tests.

Failure-set comparison: all 27 current DB failures match the baseline failure set. New DB regressions attributable to FIS-01: 0.

Failures were observed in existing domains including:

- business/admin role tests
- delay passenger identity and delay upgrade tests
- rate-limit assertions
- Google passenger account linking
- payer ingest simulation
- SePay passenger/account expectation
- shuttle/support rate-limit tests
- one migration inventory expectation

No FIS-01 targeted test failed.

## Migration inventory failure

`businesses.migration.integration.test.ts` has an expected migration list ending at 038. The repository already contained 039 and 040 before FIS-01, so this expectation was already stale. Migration 041 adds one more observed entry. The existing test was not modified because it is outside the approved Finance implementation scope.

## Windows test script issue

The package script `test:db` uses Unix syntax `RUN_DB_TESTS=1 vitest run`, which fails under Windows `cmd.exe`. The full DB suite was therefore executed directly after setting `$env:RUN_DB_TESTS='1'` in PowerShell.

## Assessment

There is no observed FIS-01 functional regression. The repository-wide baseline still contains unrelated failures, but before/after evidence resolves regression attribution for FIS-01. Regression is therefore no longer a FIS-01 acceptance blocker. Formal FIS-01 acceptance remains dependent on the independent-review condition in `FIRST_IMPLEMENTATION_SCOPE.md`.
