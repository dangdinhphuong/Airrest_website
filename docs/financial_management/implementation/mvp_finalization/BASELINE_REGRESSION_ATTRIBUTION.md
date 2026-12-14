# Baseline Regression Attribution (outside Finance MVP scope)

Status date: 2026-12-13

Source: `current-regression-58.json` (810 PASS / 58 FAIL / 9 SKIP) plus targeted re-runs and code/history review.

## Scope decision (Owner)

- Online payment via SePay is kept as is. Finance only consumes payment results from the Payment Service and builds no additional SePay integration.
- Airport receivable collection, hotel payout, refund and reconciliation use controlled manual transfer confirmation.
- Guest-account auto-creation logic is NOT modified.
- No SePay source or test is deleted or changed. Legacy SePay defects are out of scope unless they directly affect Finance MVP.

## Failure groups (58)

| Group | Tests | Files | Cause | Verification level |
|---|---|---|---|---|
| Shuttle fleet gating | 31 | fleet 15, shuttle.sim 9, shuttle.sim.external 3, hourly 1, multi-room 2, e2e.booking-flow 1 | Service returns `SHUTTLE_NOT_OFFERED` (422) because fixtures create hotels without a usable shuttle fleet | Reproduced (shuttle.sim, 422 SHUTTLE_NOT_OFFERED). Rule is in an uncommitted working-tree change outside Finance. Stale fixture candidate |
| Passenger identity | 14 | delay-batches 6, delay-upgrade 8 | `requirePassengerIdentity` (batches.ts, no working-tree diff) needs gender/CCCD; fixtures lack them | Code read. Stale test candidate |
| Rate-limit drift | 6 | backend-fixes 2, changeRequests 1, flights 1, support 1, shuttle.integration 1 | Tests expect 429, receive other 4xx | Not individually analysed. Stale test candidate |
| Migration list | 1 | businesses.migration | Expects migrations only through 038 | Confirmed stale |
| Google passenger | 1 | google-passenger.unit | No working-tree diff on implementation or test | Pre-existing candidate |
| SePay guest accountId | 1 | sepay.integration | Test line 86-87 expects guest booking to have no accountId / no accounts row, but `bookings.service.ts` lines 229-257 create a PASSENGER account. Both come from commit `5736ccf`; the lines are not in the uncommitted diff | Verified by code and git history: pre-existing at HEAD, code/test contradiction. NOT FIXED by Owner decision |
| Shuttle booking | 1 | shuttle.booking | Not analysed | Pending review |
| Other integration | 3 | adminRoles 1, business 1, payer-ingest 1 | Not analysed | Pending review. Check against the connectDb() pool-reuse change (FMVP-001) |

Total: 31 + 14 + 6 + 1 + 1 + 1 + 1 + 3 = 58.

## Not yet done

- No clean-HEAD worktree run has been performed, so "pre-existing" is established by code and history analysis, not by a baseline execution, except where stated.
- The three groups marked Pending review must be examined before final acceptance can move from PARTIAL PASS.
- Earlier Sprint 01 evidence recorded a DB baseline of 27 failures; the current count is 58 because the working tree now includes newer shuttle/identity rules. This difference is not yet reconciled.
