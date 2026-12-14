# E2E Test Report

Status date: 2026-12-13

## Scenario

Test file: `tests/finance-mvp-finalization.e2e.ts`

Browser workflow executed against the real application UI:

1. Hotel finance user logs in.
2. Opens hotel payout screen.
3. Verifies locked payout of 450,000 VND.
4. Sends payout request.
5. Admin finance user logs in.
6. Opens settlement / hotel payout tab.
7. Approves the request through the application confirmation modal.
8. Confirms manual payment with reference `E2E-MANUAL-20261213-001`.
9. Hotel finance user logs in again.
10. Verifies payout is paid and payment reference is visible.

## Result

- Test files: 1 passed / 1
- Tests: 1 passed / 1
- Duration: 5.15 seconds test time
- Result: PASS

## Screenshot evidence

- `001-finance-mvp-01-hotel-locked.png`
- `002-finance-mvp-02-hotel-requested.png`
- `003-finance-mvp-03-admin-approved.png`
- `004-finance-mvp-04-admin-paid.png`
- `005-finance-mvp-05-hotel-paid.png`

Evidence directory:

`.e2e/results/finance-mvp-finalization-finance-mvp-hotel-payout-request-ad4977686661f667/attempt-1/screenshots/`

During finalization two test-locator defects were corrected. The hotel amount renders as `450.000đ`, and the admin request status renders as `Chờ duyệt`. The approval UI uses an in-app confirmation modal rather than a native browser dialog.

