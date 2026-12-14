# Finance MVP Defect Register

Status date: 2026-12-13

| ID | Defect | Classification | Status |
|---|---|---|---|
| FMVP-001 | `freshDb()` could leak PostgreSQL pools because repeated `connectDb()` calls created new pools | Finance test infrastructure | FIXED |
| FMVP-002 | Seed cleanup attempted to delete immutable Finance records | Finance test fixture | FIXED |
| FMVP-003 | Finance seed TypeScript tuple inference produced `string | undefined` | Finance seed | FIXED |
| FMVP-004 | Hotel E2E expected `450.000 ₫` while UI renders `450.000đ` | E2E test | FIXED |
| FMVP-005 | Admin E2E expected `Đang chờ duyệt` while UI renders `Chờ duyệt` | E2E test | FIXED |
| FMVP-006 | E2E treated approval as native browser dialog while UI uses application modal | E2E test | FIXED |
| REG-001 | Google passenger duplicate-email unit test fails with undefined account id | Outside Finance target | OPEN / PRE-EXISTING CANDIDATE |
| REG-002 | Multiple legacy rate-limit tests expect 429 but receive normal 4xx responses | Outside Finance target | OPEN / STALE-TEST CANDIDATE |
| REG-003 | Delay tests do not provide newly required adult gender/CCCD fields | Outside Finance target | OPEN / STALE-TEST CANDIDATE |
| REG-004 | Shuttle suites create hotels without shuttle offering expected by current service rules | Outside Finance target | OPEN / STALE-FIXTURE CANDIDATE |
| REG-005 | Migration 030 compatibility test expects migration list only through 038 | Outside Finance target | OPEN / STALE-TEST CONFIRMED |
| REG-006 | Remaining repository-wide integration failures require baseline-by-baseline review | Outside Finance target | OPEN |

The Google passenger implementation and its failing unit test have no working-tree diff in this Finance finalization, which supports classifying that failure outside the Finance change set.


## Update 2026-12-13 (baseline attribution)

- REG-007 | SePay guest accountId test expects no account for guest booking; service creates one (commit 5736ccf) | Outside Finance, pre-existing at HEAD, code/test contradiction | OPEN / NOT FIXED (Owner scope decision: guest-account logic and legacy SePay untouched)
- REG-004 reproduced: SHUTTLE_NOT_OFFERED (422) in shuttle.sim; rule is in an uncommitted change outside Finance.
- REG-003: requirePassengerIdentity sits in a file with no working-tree diff.
- Details and verification levels: BASELINE_REGRESSION_ATTRIBUTION.md
