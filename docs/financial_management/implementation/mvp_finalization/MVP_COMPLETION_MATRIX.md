# AIRREST Finance MVP Completion Matrix

Status date: 2026-12-13

| Area | Database | Backend/API | UI | Seed | Test evidence | Result |
|---|---|---|---|---|---|---|
| Airport benefit / entitlement | Implemented | Implemented | Passenger booking benefit UI present | Seeded | Finance targeted suite | TESTED |
| Payment / held funds / refund controls | Implemented | Implemented | Admin payment UI present | Seeded | Finance targeted suite | TESTED |
| Airport receivable / hotel payable | Implemented | Implemented | Finance/admin views present | Seeded | Finance targeted suite | TESTED |
| Hotel payout request | Migration 048 | Request, approve, reject, confirm-paid endpoints | Hotel + Admin UI | Seeded | Browser E2E PASS | ACCEPTED |
| Manual payout confirmation | Implemented | Implemented | Admin confirmation UI | Seeded | Browser E2E PASS | ACCEPTED |
| Payout history / transaction reference | Implemented | Implemented | Hotel history UI | Seeded | Browser E2E PASS | ACCEPTED |
| Notification path | Implemented in payout workflow | Implemented | Existing notification surface reused | Demo accounts | Targeted tests + UI flow | TESTED |
| Financial invariants | Financial Core retained | Enforced by services/DB | N/A | Synthetic fixtures | 60/60 targeted Finance tests PASS | ACCEPTED |
| Full repository regression | N/A | N/A | N/A | N/A | 810 PASS, 58 FAIL, 9 SKIP | PARTIAL |

## Final classification

Finance MVP functionality covered by the targeted Finance tests and payout E2E is working. Repository-wide regression is not clean because 58 tests outside the Finance target currently fail. Final MVP acceptance therefore remains **PARTIAL PASS** until those failures are either repaired or formally baselined as pre-existing/stale.

