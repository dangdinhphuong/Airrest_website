# AIRREST-FINANCE-DESIGN-FREEZE-001 — Design Freeze Readiness

## 1. Executive status

**OVERALL DESIGN FREEZE: CONDITIONAL / OWNER DECISIONS REQUIRED**

**FIRST IMPLEMENTATION SLICE: READY FOR OWNER AUTHORIZATION**

**PRODUCTION: HOLD**

Review này không phê duyệt bất kỳ Open Question nào. Nó xác định phần thiết kế nào đã đủ ổn định, phần nào còn blocker và phạm vi implementation đầu tiên có thể làm mà không quyết định thay Owner.

## 2. Source inventory đã đọc

Tại thời điểm bắt đầu AIRREST-FINANCE-DESIGN-FREEZE-001, thư mục `docs/financial_management/research_v2/` có đúng **44 Markdown documents**.

### 38 tài liệu baseline/research trước V3 review

1. `ACCOUNTING_EVENT_MATRIX.md`
2. `ACCOUNTING_PERIOD_CLOSE.md`
3. `AIRREST_USER_REQUIREMENTS_DETAILED_PLAN.md`
4. `AS_IS_FINANCIAL_AUDIT.md`
5. `CHART_OF_ACCOUNTS.md`
6. `FEE_AND_COMMISSION_POLICY.md`
7. `FINANCIAL_API_CONTRACT.md`
8. `FINANCIAL_BRD.md`
9. `FINANCIAL_BUSINESS_MODEL_V2.md`
10. `FINANCIAL_BUSINESS_RULES.md`
11. `FINANCIAL_DATA_DICTIONARY.md`
12. `FINANCIAL_ERD.md`
13. `FINANCIAL_GAP_ANALYSIS.md`
14. `FINANCIAL_INVARIANTS.md`
15. `FINANCIAL_RISK_REGISTER.md`
16. `FINANCIAL_RTM.md`
17. `FINANCIAL_SECURITY_MODEL.md`
18. `FINANCIAL_SRS.md`
19. `FINANCIAL_STATE_MACHINES.md`
20. `FINANCIAL_TEST_CASES.md`
21. `FINANCIAL_USE_CASES.md`
22. `GIT_CHANGE_EVIDENCE.md`
23. `IMPLEMENTATION_READINESS_REPORT.md`
24. `INDEPENDENT_FINANCIAL_AUDIT.md`
25. `INVOICE_AND_TAX_MATRIX.md`
26. `LEGAL_ENTITY_AND_CONTRACT_MODEL.md`
27. `OPEN_QUESTIONS.md`
28. `README.md`
29. `RECONCILIATION_SPECIFICATION.md`
30. `REFUND_WATERFALL.md`
31. `SETTLEMENT_AND_PAYOUT_POLICY.md`
32. `SUBSIDY_BUDGET_MODEL.md`
33. `adr/ADR-001-MODULAR-FINANCE-CORE.md`
34. `adr/ADR-002-DOUBLE-ENTRY-SUBLEDGER.md`
35. `adr/ADR-003-OBLIGATION-FUNDING-PAYOUT-SEPARATION.md`
36. `adr/ADR-004-IMMUTABLE-SNAPSHOTS-REVERSALS.md`
37. `adr/ADR-005-PAYOUT-UNKNOWN-STATE.md`
38. `adr/ADR-006-RLS-MAKER-CHECKER-OUTBOX.md`

### 6 tài liệu V3 review

39. `FINANCIAL_BUSINESS_PLAN_V3.md`
40. `FINANCIAL_IMPLEMENTATION_ROADMAP.md`
41. `PHASE_DEPENDENCY_MATRIX.md`
42. `MVP_SCOPE_MATRIX.md`
43. `PHASE_ACCEPTANCE_CRITERIA.md`
44. `PLAN_REVIEW_REPORT.md`

Các file Design Freeze tạo sau inventory này không được tính vào con số 44 đầu vào.

## 3. Baseline counts được xác minh

| Artifact | Count | Verification |
|---|---:|---|
| GAP | 60 | GAP-01..GAP-60 |
| Open Question | 20 | OQ-01..OQ-20 |
| Functional Requirement | 36 | FR-001..FR-036 |
| Non-functional Requirement | 12 | NFR-001..NFR-012 |
| Business Rule | 48 | BR-001..BR-048 |
| Functional Test Case | 36 | TC-001..TC-036 |
| Gap Regression Test | 60 | TC-G001..TC-G060 |
| Total Test Case | 96 | 36 + 60 |
| Accounting Event | 24 | AE-01..AE-24 |
| Financial Invariant | 20 | 1..20 |

Kết quả count khớp `IMPLEMENTATION_READINESS_REPORT.md` và source registers.

## 4. Phát hiện traceability của V3

V3 đã trace explicit đủ **60/60 GAP** và **20/20 OQ**. Tuy nhiên 6 tài liệu V3 trước Design Freeze chủ yếu trace FR/NFR/BR/TC theo capability và phase, chưa ghi từng ID. Kiểm tra literal ID cho thấy trước tài liệu này V3 có `0/36 FR`, `0/12 NFR`, `0/48 BR`, `0/96 TC` xuất hiện bằng ID.

Đây là **traceability documentation gap**, không phải tạo thêm business gap mới. Design Freeze bổ sung ID-level crosswalk bên dưới và không tạo GAP-61.

## 5. Direct Collection correction — DF-DC-01

### 5.1. Kết quả review

Baseline hiện có các mô tả sau.

- `FINANCIAL_BUSINESS_MODEL_V2.md` đúng trong ví dụ khi customer thực tế trả đủ 201.000đ tại hotel.
- `FINANCIAL_BUSINESS_PLAN_V3.md` yêu cầu Direct Collection phải VERIFIED rồi mới offset Hotel Payable.
- `ACCOUNTING_EVENT_MATRIX.md` minh họa gross Hotel Payable 500.000đ rồi debit offset bằng amount hotel đã direct collect.

Ba mô tả này tạo ambiguity khi customer **chưa trả đủ** direct portion.

### 5.2. Rule được freeze từ yêu cầu Owner hiện tại

**Phần customer chưa trả trực tiếp hotel không mặc nhiên chuyển thành nghĩa vụ AIRREST.**

Ví dụ.

```text
Hotel gross entitlement        500.000
Payer subsidy                  299.000
Customer direct responsibility 201.000
Customer direct verified       100.000
Customer direct unpaid         101.000

AIRREST platform payable       299.000
Customer -> Hotel receivable   101.000
```

Nếu AIRREST có guarantee riêng cho phần customer chưa trả thì chỉ `approved_airrest_guarantee_component` mới được cộng vào AIRREST payable. Guarantee không được suy ra từ việc customer chưa thanh toán.

### 5.3. Impacted baseline IDs

| Artifact | Impact |
|---|---|
| FR-008 | Direct Collection phải tách `expected`, `verified`, `unpaid`, và platform responsibility. |
| BR-008 | Giữ nguyên việc không ghi direct cash vào AIRREST bank. |
| BR-041 | Cần hiểu lại. Platform payable không được tính bằng gross minus **verified collection only** nếu cách đó chuyển unpaid customer portion sang AIRREST. |
| TC-008 | Bổ sung underpayment case, không chỉ full direct collection. |
| TC-G010 | Bổ sung assertion unpaid customer amount remains Customer ↔ Hotel unless guarantee exists. |
| TC-G048 | Unified obligation phải tách payment responsibility theo source. |
| AE-04 | Amount basis cho AT_HOTEL cần Accounting review trước implementation. |
| AE-08/AE-09 | Không được dùng verified direct amount như cơ chế duy nhất để xác định AIRREST liability. |
| Invariant 17 | Vẫn đúng nhưng chưa đủ. Cần phase acceptance assertion về unpaid direct amount. |

### 5.4. Freeze status

DF-DC-01 là **explicit business clarification**, không phải Open Question mới. Tuy nhiên exact posting treatment của AE-04/08/09 vẫn phụ thuộc OQ-03 và Accounting review. Vì vậy P4 Direct Collection posting hiện là `BLOCK_IMPLEMENTATION`.

## 6. Crosswalk 60 GAP -> V3 phase

Đây là primary phase để đóng gap. Gap có thể có secondary controls ở phase khác.

| Phase | GAP IDs |
|---|---|
| P0 | GAP-01, GAP-02, GAP-21, GAP-37, GAP-38, GAP-39, GAP-57, GAP-59 |
| P1 | GAP-03, GAP-16, GAP-28, GAP-40, GAP-44 |
| P2 | GAP-06, GAP-07, GAP-22, GAP-23 |
| P3 | GAP-14, GAP-24, GAP-25 |
| P4 | GAP-10, GAP-26, GAP-31, GAP-47 |
| P5 | GAP-04, GAP-05, GAP-12, GAP-13, GAP-19, GAP-32, GAP-34, GAP-36, GAP-49, GAP-50 |
| P6 | GAP-18, GAP-48, GAP-53, GAP-56 |
| P7 | GAP-27, GAP-29, GAP-33, GAP-41, GAP-42, GAP-45, GAP-51, GAP-52 |
| P8 | GAP-11, GAP-30, GAP-55 |
| P9 | GAP-08, GAP-09, GAP-15, GAP-17, GAP-20, GAP-43, GAP-46, GAP-54, GAP-58, GAP-60 |
| P10 | GAP-35 |

Coverage là **60/60 unique GAP**.

## 7. Crosswalk 20 Open Question -> V3 phase

Chi tiết option/recommendation nằm trong `OWNER_DECISION_REGISTER.md`.

| Phase | OQ IDs |
|---|---|
| P0 | OQ-01, OQ-02, OQ-05, OQ-10, OQ-16, OQ-18 |
| P1 | OQ-03, OQ-04, OQ-13, OQ-20 |
| P2 | OQ-02, OQ-09, OQ-11, OQ-19 |
| P3 | OQ-06, OQ-16, OQ-18 |
| P4 | OQ-03, OQ-16 |
| P5 | OQ-03, OQ-10, OQ-13, OQ-14 |
| P6 | OQ-07, OQ-13, OQ-14, OQ-20 |
| P7 | OQ-08, OQ-09, OQ-10, OQ-11, OQ-12, OQ-17 |
| P8 | OQ-11, OQ-12, OQ-15, OQ-20 |
| P9 | OQ-04, OQ-05, OQ-11, OQ-13, OQ-19, OQ-20 |
| P10 | mọi OQ ảnh hưởng capability được bật production |

Coverage là **20/20 OQ**. Không OQ nào được auto-approved.

## 8. Crosswalk 36 FR -> V3 phase

| Phase | FR IDs |
|---|---|
| P0 | FR-001, FR-002, FR-003 |
| P1 | FR-013, FR-014, FR-035, FR-036 |
| P2 | FR-007, FR-009, FR-015, FR-016, FR-017 |
| P3 | FR-004, FR-005, FR-006 |
| P4 | FR-008 |
| P5 | FR-010, FR-011, FR-012, FR-028, FR-029 |
| P6 | FR-019, FR-023 |
| P7 | FR-018, FR-020, FR-021, FR-027, FR-030 |
| P8 | FR-022, FR-024 |
| P9 | FR-025, FR-026, FR-031, FR-032, FR-033, FR-034 |

Coverage là **36/36 FR**.

## 9. Crosswalk 12 NFR -> V3 phase

| Phase | NFR IDs |
|---|---|
| P0 | NFR-006 |
| P1 | NFR-001, NFR-002, NFR-003, NFR-004, NFR-005, NFR-008 |
| P3 | NFR-007 |
| P9 | NFR-009, NFR-010, NFR-011, NFR-012 |

Coverage là **12/12 NFR**. P10 re-runs security, concurrency, restart-safety và operational NFR as go-live evidence.

## 10. Crosswalk 48 Business Rule -> V3 phase

| Phase | BR IDs |
|---|---|
| P0 | BR-001, BR-002, BR-003 |
| P1 | BR-013, BR-014, BR-035, BR-036 |
| P2 | BR-007, BR-009, BR-015, BR-016, BR-017 |
| P3 | BR-004, BR-005, BR-006 |
| P4 | BR-008, BR-037, BR-038, BR-039, BR-041, BR-048 |
| P5 | BR-010, BR-011, BR-012, BR-028, BR-029, BR-040, BR-047 |
| P6 | BR-019, BR-023 |
| P7 | BR-018, BR-020, BR-021, BR-027, BR-030, BR-042, BR-043, BR-044, BR-045, BR-046 |
| P8 | BR-022, BR-024 |
| P9 | BR-025, BR-026, BR-031, BR-032, BR-033, BR-034 |

Coverage là **48/48 BR**.

BR-041 được giữ ID để không phá RTM nhưng Design Freeze áp dụng clarification DF-DC-01 trước khi implementation.

## 11. Crosswalk 96 Test Case -> V3 phase

### 11.1. 36 functional tests

| Phase | Test IDs |
|---|---|
| P0 | TC-001, TC-002, TC-003 |
| P1 | TC-013, TC-014, TC-035, TC-036 |
| P2 | TC-007, TC-009, TC-015, TC-016, TC-017 |
| P3 | TC-004, TC-005, TC-006 |
| P4 | TC-008 |
| P5 | TC-010, TC-011, TC-012, TC-028, TC-029 |
| P6 | TC-019, TC-023 |
| P7 | TC-018, TC-020, TC-021, TC-027, TC-030 |
| P8 | TC-022, TC-024 |
| P9 | TC-025, TC-026, TC-031, TC-032, TC-033, TC-034 |

Coverage là **36/36 functional TC**.

### 11.2. 60 gap regression tests

| Phase | Test IDs |
|---|---|
| P0 | TC-G001, TC-G002, TC-G021, TC-G037, TC-G038, TC-G039, TC-G057, TC-G059 |
| P1 | TC-G003, TC-G016, TC-G028, TC-G040, TC-G044 |
| P2 | TC-G006, TC-G007, TC-G022, TC-G023 |
| P3 | TC-G014, TC-G024, TC-G025 |
| P4 | TC-G010, TC-G026, TC-G031, TC-G047 |
| P5 | TC-G004, TC-G005, TC-G012, TC-G013, TC-G019, TC-G032, TC-G034, TC-G036, TC-G049, TC-G050 |
| P6 | TC-G018, TC-G048, TC-G053, TC-G056 |
| P7 | TC-G027, TC-G029, TC-G033, TC-G041, TC-G042, TC-G045, TC-G051, TC-G052 |
| P8 | TC-G011, TC-G030, TC-G055 |
| P9 | TC-G008, TC-G009, TC-G015, TC-G017, TC-G020, TC-G043, TC-G046, TC-G054, TC-G058, TC-G060 |
| P10 | TC-G035 |

Coverage là **60/60 gap TC**.

Tổng cộng **96/96 TC**.

TC-008 và TC-G010 phải được mở rộng ở implementation RTM để test customer direct underpayment theo DF-DC-01.

## 12. Crosswalk 20 Financial Invariant -> V3 phase

| Invariant | Primary phase | Freeze note |
|---:|---|---|
| 1 | P1 | journal debit = credit per currency |
| 2 | P4 | subsidy used không vượt eligible room amount |
| 3 | P4 | subsidy used không vượt policy award snapshot |
| 4 | P3 | budget available không âm |
| 5 | P3 | one consume key, one active consumption |
| 6 | P5 | recognition không duplicate |
| 7 | P2 | funding allocation <= confirmed funding |
| 8 | P7 | payout reserved + success <= payable after valid offsets |
| 9 | P7 | PROCESSING/UNKNOWN giữ reservation |
| 10 | P8 | refund hold trước external payout send |
| 11 | P9 | closed period không direct mutate |
| 12 | P1 | posted journal immutable |
| 13 | P1 | reversal exact và reference original |
| 14 | P7 | beneficiary snapshot immutable |
| 15 | P7 | PAID/SUCCEEDED cần evidence |
| 16 | P7 | UNKNOWN query trước retry |
| 17 | P4 | cash-at-hotel không tăng AIRREST bank |
| 18 | P2 | payer receivable chỉ giảm sau confirmed cash |
| 19 | P9 | accounting report không lấy booking operational status trực tiếp |
| 20 | P0 | partner không đọc finance row legal entity khác |

Coverage là **20/20 invariant**.

### Direct Collection supplemental acceptance assertion

DF-DC-01 bổ sung acceptance assertion cho P4 mà không renumber 20 invariant hiện tại.

```text
customer_direct_unpaid MUST NOT increase AIRREST platform payable
unless an explicit approved AIRREST guarantee obligation exists.
```

Nếu Owner muốn assertion này trở thành `Financial Invariant 21`, cần quyết định quản trị versioning của invariant register. Design Freeze hiện giữ baseline 20 để tránh tự đổi count đã được audit.

## 13. Accounting Event coverage

AE-01..AE-24 vẫn là baseline event catalog. Các event không phụ thuộc business decision có thể làm kernel support trước. Các event có decision dependency phải giữ inactive/config-gated.

Đặc biệt.

- AE-04/AE-06 phụ thuộc OQ-03.
- AE-10/AE-11 phụ thuộc OQ-04 và OQ-01.
- AE-13..AE-17 phụ thuộc external provider semantics khi thực thi thật.
- AE-21 phụ thuộc OQ-11.
- AE-22 phụ thuộc approval/write-off policy.
- AE-23/AE-24 phụ thuộc close/materiality policy khi correction qua kỳ.
- AE-08/AE-09 cần amendment/Accounting review theo DF-DC-01 trước P4 implementation.

## 14. Design freeze decision by domain

| Domain | Freeze status | Lý do |
|---|---|---|
| Financial event/idempotency/outbox kernel | FREEZE-READY | không cần chọn OQ business semantics |
| Double-entry journal engine | FREEZE-READY | balance/immutability/reversal stable |
| Generic audit trail | FREEZE-READY | control stable |
| Legal entity/contract schema semantics | CONDITIONAL | OQ-01/02/05/10 |
| Customer Funds custody production semantics | CONDITIONAL | OQ-02 |
| Entitlement reserve milestone | HOLD | OQ-06 |
| Passenger real-data security | HOLD PRODUCTION | OQ-18 |
| Direct Collection | HOLD IMPLEMENTATION | DF-DC-01 requires event/posting amendment + OQ-03 |
| AR/AP recognition | HOLD IMPLEMENTATION | OQ-03/OQ-13 |
| Revenue accounting | HOLD IMPLEMENTATION | OQ-04 |
| Settlement full behavior | CONDITIONAL | OQ-07/13/14/20 |
| FUNDED payout calculator | FREEZE-READY as pure calculation | no external send |
| FULL payout | HOLD PRODUCTION | OQ-09 plus Treasury controls |
| PARTIAL manual request | DISABLED/CONDITIONAL | OQ-08 |
| External payout/refund | HOLD SANDBOX | OQ-12 |
| Refund after paid hotel | HOLD IMPLEMENTATION | OQ-15 |
| Reconciliation exact-match core | FREEZE-READY | OQ-19 can remain zero-tolerance |
| Tax/invoice automation | HOLD PRODUCTION | OQ-05 |
| Period correction/reopen final behavior | HOLD IMPLEMENTATION | OQ-20 |

## 15. Readiness conclusion

### Documentation completeness

**PASS** for requested Design Freeze analysis.

### Traceability

**PASS** after this crosswalk.

- 60/60 GAP
- 20/20 OQ
- 36/36 FR
- 12/12 NFR
- 48/48 BR
- 96/96 TC
- 20/20 Financial Invariant

### Full design freeze

**NOT YET APPROVED**. Owner/specialist decisions remain open.

### Implementation entry

**READY FOR OWNER AUTHORIZATION ONLY FOR `FIS-01 — Financial Core Neutral Kernel`** as defined in `FIRST_IMPLEMENTATION_SCOPE.md`.

### Sandbox

Synthetic/kernel sandbox is possible after FIS-01 exists. External payout/refund sandbox verification remains blocked by OQ-12. Real passenger data use remains blocked by security/provenance approval.

### Production

**HOLD**.

Không có nội dung nào trong Design Freeze này tự động chuyển Open Question thành approved decision hoặc tự cấp quyền bắt đầu coding.

