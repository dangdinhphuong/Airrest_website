# FIS-01 — Open Issues

## OI-01 Repository regression baseline is not green

Classification: repository issue, no longer a FIS-01 acceptance blocker.

- Baseline non-DB: 232 pass, 1 fail, 546 skip.
- Current non-DB: 234 pass, 1 fail, 579 skip.
- Baseline DB: 743 pass, 27 fail, 9 skip.
- Current DB: 778 pass, 27 fail, 9 skip.
- All 27 current DB failures match the baseline failure set.
- No new FIS-01 regression is observed.

The unrelated baseline failures still require repository maintenance, but they no longer block FIS-01 on regression attribution.

## OI-02 Windows `test:db` package script is not portable

Classification: tooling issue, non-FIS.

The script uses Unix inline environment syntax and fails under Windows `cmd.exe`. Tests can run by setting `RUN_DB_TESTS` in PowerShell and invoking Vitest directly. `backend/package.json` was already modified before FIS-01, so this task did not edit it.

## OI-03 Independent reviewer sign-off is missing

Classification: formal acceptance blocker.

The evidence audit was performed after implementation in the same execution context. No external/human independent reviewer acceptance is recorded.

## OI-04 Working-tree baseline drift

Classification: repository coordination risk.

Additional out-of-scope source changes appeared during FIS-01 execution. FIS-01 did not overwrite or revert them. Owner/team should reconcile concurrent work before merge/commit.

## OI-05 Stale migration inventory regression test

Classification: test maintenance issue.

An existing migration test expects the list to end at 038 even though migrations 039 and 040 already existed before FIS-01. Migration 041 extends the mismatch. The unrelated regression test was intentionally left unchanged.

## OI-06 Production DB role/grant certification remains pending

Classification: BLOCK_PRODUCTION, outside FIS-01.

RLS is tested with a restricted synthetic role. Production Supabase/service role grants and direct-access exposure must be reviewed before go-live.

## FIS-01 P0/P1 defects

None observed in the targeted FIS-01 suite.

Late final-status note. `backend/scripts/check-media-endpoint.ts` also appeared outside FIS-01 and was left untouched.
