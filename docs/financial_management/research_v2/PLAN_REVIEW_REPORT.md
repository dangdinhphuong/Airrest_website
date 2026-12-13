# AIRREST-FINANCE-PLAN-REVIEW-001 — Plan Review Report

## 1. Kết luận điều hành

Bản kế hoạch Finance đã được tái cấu trúc theo dependency và giữ nguyên mô hình tài chính cốt lõi.

```text
SÂN BAY / PAYER  <->  AIRREST  <->  KHÁCH SẠN
```

Kết quả review.

| Hạng mục | Kết quả |
|---|---|
| Baseline research documents | 37 tài liệu gốc được giữ nguyên làm baseline |
| Tài liệu yêu cầu bổ sung | `AIRREST_USER_REQUIREMENTS_DETAILED_PLAN.md` là tài liệu bổ sung thứ 38 |
| Existing gaps | 60, GAP-01 đến GAP-60 |
| New duplicate gaps created | 0 |
| Open Questions | 20, OQ-01 đến OQ-20 |
| Open Questions auto-approved | 0 |
| V3 deliverables requested | 6 |
| V3 deliverables created | 6 |
| Roadmap phases | 11, P0 đến P10 |
| Accounting Events baseline | AE-01 đến AE-24 được giữ |
| Financial Invariants baseline | 20 invariant được giữ |
| Finance model | Payer ↔ AIRREST ↔ Hotel được giữ |

Trạng thái tổng thể của kế hoạch là **READY FOR OWNER AND SPECIALIST REVIEW**.

Trạng thái triển khai hệ thống là **CONDITIONAL / HOLD AT PHASE-SPECIFIC DECISION GATES**.

Trạng thái sandbox nội bộ với synthetic data là **CONDITIONALLY READY AFTER IMPLEMENTATION EXISTS**.

Trạng thái production go-live là **NOT READY / HOLD** cho tới khi các production-critical OQ và external verification được giải quyết.

---

## 2. Phạm vi review đã thực hiện

Review sử dụng bộ tài liệu Finance V2 hiện có, đặc biệt các tài liệu về business model, BRD, SRS, business rules, use cases, state machines, data dictionary, ERD, Chart of Accounts, Accounting Event Matrix, Financial Invariants, Gap Analysis, Open Questions, Settlement and Payout, Refund Waterfall, Reconciliation, Security, Subsidy Budget, Period Close, Invoice and Tax, Legal Entity and Contract và Implementation Readiness.

Review không sửa source code, migration, API hoặc dữ liệu nghiệp vụ.

Workspace có nhiều thay đổi source tồn tại sẵn từ các công việc khác. Task này chỉ tạo 6 Markdown deliverable dưới `docs/financial_management/research_v2/`.

---

## 3. Các thay đổi kiến trúc kế hoạch so với V2

### 3.1. Dependency order được sửa

V2 có tài liệu đầy đủ nhưng kế hoạch người dùng bắt đầu từ subsidy và booking trước khi Financial Core được đưa lên làm foundation.

V3 sử dụng thứ tự.

```text
Governance / Legal Entity / Contract
  -> Financial Core
  -> Double-entry Subledger
  -> Accounting Event Matrix
  -> Financial Invariants
  -> Customer Funds / Payment Allocation / Treasury
  -> Entitlement / Subsidy / Passenger Verification
  -> Booking Finance
  -> AR / AP
  -> Settlement
  -> Payout
  -> Refund / Recovery
  -> Reconciliation / Close / Reporting
  -> Migration / Sandbox / Production Gate
```

### 3.2. State machines được tách

V3 yêu cầu độc lập cho Finance Event, Accounting Journal, Finance Period, Customer Funds, Payment Allocation, Entitlement Reservation, Subsidy Budget, Passenger Verification, Direct Collection Verification, Obligation, Funding Allocation, Settlement, Payout Request, Payout Instruction, Refund, Recovery, Reconciliation và Treasury Advance.

Booking status không được thay thế các state machine tài chính này.

### 3.3. Money custody và liquidity được nâng thành foundation

Customer Funds Held, Payment Allocation và Treasury Liquidity Control được đặt trước Booking Finance và Payout.

Điều này làm rõ khác biệt giữa recognized obligation, cash đã nhận, funding đã xác nhận, funding đã reserve, amount đang chuyển và cash có thể dùng cho payout.

### 3.4. Subsidy granularity được mở rộng

V3 yêu cầu trace từ passenger entitlement đến booking, room và room-night line. Adult, child và infant được xử lý theo policy snapshot. V3 không tự quyết mọi nhóm tuổi có cùng mức award.

### 3.5. Direct Collection được thêm verification lifecycle

Khách trả trực tiếp hotel chỉ được offset Hotel Payable sau khi evidence đạt VERIFIED. `REPORTED` không đủ để giảm payable.

### 3.6. Settlement và payout được tách rõ hơn

Cut-off, statement lock, due date, cycle day, scheduled payout candidate và bank payout là các khái niệm khác nhau.

### 3.7. Payout policy được giới hạn theo điều kiện

- FUNDED_PAYOUT được khuyến nghị làm baseline MVP an toàn.
- FULL_PAYOUT cần approved advance capacity, Treasury liquidity và recourse rule.
- PARTIAL_PAYOUT là MVP conditional và cần OQ-08 cùng settlement allocation behavior.

Đây là recommendation của V3, không phải owner approval.

### 3.8. Passenger data provenance được nâng thành production control

Verification phải ghi source system, record reference, source version, time, rule version và evidence hash. Synthetic source trong sandbox phải được đánh dấu riêng.

---

## 4. Mapping 20 hạng mục review với gap và Open Question hiện có

Không tạo gap mới. Các yêu cầu chưa có tên capability riêng được xử lý bằng cách mở rộng acceptance của gap hiện có.

| Review | Hạng mục | Existing GAP mapping | Existing OQ mapping | Kết quả V3 |
|---|---|---|---|---|
| R01 | Giữ mô hình Payer ↔ AIRREST ↔ Hotel | GAP-01, GAP-02, GAP-21, GAP-37, GAP-57 | OQ-01, OQ-02 | giữ nguyên core model, thêm legal-entity và contract context |
| R02 | Financial Core đứng trước Booking Finance và AR/AP | GAP-03, GAP-04, GAP-16, GAP-40, GAP-44 | OQ-03, OQ-04 | dependency reordered |
| R03 | Double-entry Subledger foundation | GAP-03, GAP-17, GAP-40, GAP-46 | OQ-03, OQ-04, OQ-20 | đưa vào Phase 1 |
| R04 | Accounting Event Matrix là posting authority | GAP-16, GAP-28, GAP-44 | OQ-03, OQ-04 | AE-01..AE-24 giữ baseline |
| R05 | Financial Invariants là acceptance gate | GAP-05, GAP-06, GAP-07, GAP-22, GAP-24, GAP-28, GAP-29, GAP-30, GAP-39, GAP-40 | OQ-12, OQ-18, OQ-19 | 20 invariant được áp vào phase acceptance |
| R06 | Entitlement Reservation Lifecycle | GAP-14, GAP-24, GAP-25, GAP-59 | OQ-06 | state riêng, reserve/commit/consume/release |
| R07 | Customer Funds Held | GAP-03, GAP-06, GAP-22, GAP-23, GAP-40 | OQ-02, OQ-03 | đặt tại Phase 2 trước Booking Finance |
| R08 | Direct Collection Verification | GAP-10, GAP-48, GAP-54 | OQ-03, OQ-19 | REPORTED không offset, VERIFIED mới offset |
| R09 | Payment Allocation | GAP-06, GAP-07, GAP-08, GAP-22, GAP-23, GAP-28 | OQ-11, OQ-19 | exact/partial/over/late/unmatched được tách |
| R10 | Treasury Liquidity Control | GAP-05, GAP-06, GAP-07, GAP-19, GAP-33, GAP-34, GAP-50, GAP-52 | OQ-02, OQ-09 | liquidity buckets và advance capacity tách khỏi payable |
| R11 | Subsidy theo passenger/room/booking, multi-room/night, adult/child | GAP-14, GAP-24, GAP-25, GAP-26, GAP-47, GAP-57, GAP-59 | OQ-06, OQ-16 | line-level allocation và policy basis được yêu cầu |
| R12 | Tách Financial State Machines | GAP-04, GAP-05, GAP-07, GAP-11, GAP-14, GAP-29, GAP-30, GAP-42, GAP-46, GAP-55, GAP-56 | OQ-12, OQ-20 | 18 lifecycle độc lập được xác định |
| R13 | Phạm vi FULL/FUNDED/PARTIAL | GAP-05, GAP-33, GAP-41, GAP-52 | OQ-08, OQ-09, OQ-10 | conditions và MVP status được tách |
| R14 | Refund Waterfall | GAP-11, GAP-12, GAP-13, GAP-30, GAP-32, GAP-33, GAP-55, GAP-56 | OQ-11, OQ-12, OQ-15 | source-of-funds, hold, recovery và UNKNOWN được đưa vào acceptance |
| R15 | Settlement Cut-off | GAP-04, GAP-17, GAP-18, GAP-36, GAP-46, GAP-48, GAP-53, GAP-56, GAP-57 | OQ-03, OQ-07, OQ-13, OQ-14, OQ-20 | cut-off snapshot và boundary tests được thêm |
| R16 | Due Date và Scheduled Payout | GAP-41, GAP-53, GAP-60 | OQ-07, OQ-08, OQ-14 | cycle day, due date và payout execution được tách |
| R17 | Bảo mật dữ liệu hành khách | GAP-39, GAP-45, GAP-57 | OQ-18 | masking, tokenization policy, audit, scope isolation |
| R18 | Xác minh nguồn dữ liệu hành khách thực tế | GAP-24, GAP-25, GAP-28, GAP-39, GAP-59 | OQ-18 | provenance control mở rộng acceptance, không tạo gap mới |
| R19 | 60-gap non-regression và OQ governance | GAP-01..GAP-60 | OQ-01..OQ-20 | không đổi ID, không auto-close |
| R20 | Dependency roadmap, MVP/Advanced, per-phase evidence và blocker taxonomy | GAP-35, GAP-39, GAP-44, GAP-45, GAP-58, GAP-60 | OQ-01..OQ-20 theo phase | tạo P0..P10 và ba loại blocker |

Kết luận mapping là **20/20 review item được trace vào gap/OQ hiện có và không tạo duplicate gap**.

---

## 5. Non-regression coverage của toàn bộ 60 gap

Các cluster dưới đây chứng minh 60 gap vẫn nằm trong phạm vi roadmap V3.

| Cluster | GAP |
|---|---|
| Governance, legal, tax, contract, master data | GAP-01, GAP-02, GAP-20, GAP-21, GAP-37, GAP-38, GAP-57, GAP-58, GAP-59 |
| Core accounting, recognition, close, reporting | GAP-03, GAP-04, GAP-15, GAP-16, GAP-17, GAP-18, GAP-35, GAP-36, GAP-40, GAP-46, GAP-54 |
| Funding, custody, allocation, treasury | GAP-05, GAP-06, GAP-07, GAP-08, GAP-09, GAP-22, GAP-23, GAP-28 |
| Direct collection, subsidy, booking snapshot | GAP-10, GAP-14, GAP-24, GAP-25, GAP-26, GAP-31, GAP-47, GAP-48 |
| Refund, dispute, recovery, two-way balance | GAP-11, GAP-12, GAP-13, GAP-30, GAP-32, GAP-49, GAP-55, GAP-56 |
| Credit, advance and bad debt | GAP-19, GAP-33, GAP-34, GAP-50 |
| Payout and bank execution | GAP-27, GAP-29, GAP-41, GAP-42, GAP-43, GAP-51, GAP-52, GAP-53 |
| Security, outbox, maker-checker, observability | GAP-39, GAP-44, GAP-45, GAP-60 |

Coverage count is 60 unique gap IDs.

---

## 6. Financial model checks retained

### 6.1. Online subsidy

```text
Room gross                   500.000
Customer pays AIRREST        201.000
Subsidy                      299.000
Hotel gross payable          500.000
Payer receivable             299.000
Customer Funds Held          201.000 before service application
```

### 6.2. Cash at hotel

```text
Room gross                   500.000
Hotel collects direct        201.000
Subsidy                      299.000
AIRREST Bank Cash increase         0
Hotel payable after verified direct offset 299.000
Payer receivable             299.000
```

### 6.3. Subsidy cap

```text
Award                        299.000
Eligible room amount         200.000
Subsidy used                 200.000
Customer room payable              0
Unused award                  99.000
```

### 6.4. Payout policy

```text
Eligible obligation          500.000
Confirmed funding            201.000
Approved advance             299.000

FULL_PAYOUT                  500.000
FUNDED_PAYOUT                      0
PARTIAL_PAYOUT               201.000
```

All four examples remain consistent with the V2 accounting and control foundation.

---

## 7. Blocker classification

### 7.1. Implementation blockers

These decisions change core data behavior or posting and should be resolved before the affected production-grade implementation is frozen.

| OQ | Why it matters |
|---|---|
| OQ-03 | recognition timing drives Payer Receivable and Hotel Payable posting |
| OQ-04 | commission and service-fee revenue mapping drives income accounts |
| OQ-06 | reservation milestone drives entitlement and budget state transitions |
| OQ-13 | cross-period recognition drives period allocation and close |
| OQ-16 | service scope changes eligible amount, settlement and subsidy boundaries |

Foundation code can be parameterized in some cases, but no unresolved decision is treated as implicitly approved.

### 7.2. Sandbox testing blockers

Internal sandbox can use deterministic mocks. External integration claims require real sandbox contracts or verified test schemas.

| Dependency | Impact |
|---|---|
| OQ-12 provider idempotency/query semantics | real payout/refund UNKNOWN recovery cannot be verified without provider behavior |
| Passenger data source contract | production-like passenger verification cannot be claimed without source schema and provenance |
| Bank or PSP sandbox | real clearing, payout and refund evidence cannot be claimed without supported sandbox interfaces |
| OQ-19 tolerance | auto-close reconciliation scenarios should remain configurable until Treasury approves tolerance |

### 7.3. Production go-live blockers

The following require owner or specialist approval before the related production capability processes real money or sensitive data.

- OQ-01 legal role of AIRREST
- OQ-02 authority and structure to receive, hold and distribute funds
- OQ-03 recognition milestone
- OQ-04 revenue recognition
- OQ-05 invoice issuer responsibility
- OQ-06 subsidy budget reservation milestone
- OQ-09 advance limits and approver if FULL_PAYOUT is enabled
- OQ-10 contractual netting permission if netting is enabled
- OQ-11 PSP and bank fee responsibility
- OQ-12 payout and refund provider semantics
- OQ-13 cross-period recognition
- OQ-15 refund recourse after hotel payout
- OQ-16 shuttle and service-fee scope
- OQ-17 maker-checker thresholds
- OQ-18 PII and bank-data retention, encryption and tokenization
- OQ-20 prior-period correction and materiality

OQ-07, OQ-08, OQ-14 and OQ-19 are also required before enabling the affected schedule, partial-request, dispute-SLA or automated-reconciliation behavior.

---

## 8. Owner and specialist decisions required

No item below is approved by this review.

| OQ | Decision required | Proposed owner from baseline | Production impact |
|---|---|---|---|
| OQ-01 | AIRREST is principal, agent or another legal role | Legal + Owner | global legal and accounting model |
| OQ-02 | AIRREST may receive, hold and distribute funds or needs payment partner or escrow | Legal / Payments | custody and treasury |
| OQ-03 | official recognition milestone for Hotel Payable and Payer Receivable | Accounting + Product | AR/AP and posting |
| OQ-04 | commission and service-fee revenue recognition and GL mapping | Accounting | revenue reporting |
| OQ-05 | invoice issuer for room, subsidy, commission and service fee | Tax / Accounting | invoice and tax |
| OQ-06 | subsidy budget reserve milestone | Product / Payer Finance | entitlement and budget |
| OQ-07 | production `cycle_day`, `due_days`, timezone and holiday behavior | Owner / Finance | settlement and scheduled payout |
| OQ-08 | hotel may request amount smaller than full eligible or not | Owner / Hotel Ops | PARTIAL and request-anytime UX |
| OQ-09 | advance limits and approver | CFO / Owner | FULL_PAYOUT |
| OQ-10 | partner receivable and payable may be netted under contract | Legal / Finance | offset and recovery |
| OQ-11 | who bears PSP and bank fees | Finance / Contract | cash, refund, payout, margin |
| OQ-12 | provider idempotency and status-query semantics | Payments / Provider | UNKNOWN recovery |
| OQ-13 | cross-period recognition method | Accounting | close and reporting |
| OQ-14 | dispute window and SLA | Finance / Legal | settlement and aging |
| OQ-15 | recourse after refund when hotel already paid | Contract / Product | refund and recovery |
| OQ-16 | shuttle/service fee settlement scope and subsidy boundary | Product / Finance | booking, subsidy, settlement |
| OQ-17 | maker-checker thresholds | CFO / Security | payout, adjustment, reopen, write-off |
| OQ-18 | retention, encryption and tokenization for CCCD and bank data | Legal / Security | passenger and bank data production use |
| OQ-19 | reconciliation amount, time and reference tolerances | Treasury | automated reconciliation |
| OQ-20 | materiality and prior-period correction policy | Accounting | close and corrections |

---

## 9. Additional review decisions introduced as recommendations

The following are V3 recommendations and are intentionally not recorded as approved owner decisions.

1. Use `FUNDED_PAYOUT` as the safest MVP production baseline.
2. Keep `FULL_PAYOUT` disabled until OQ-09 and recourse/liquidity controls are approved.
3. Treat `PARTIAL_PAYOUT` as MVP conditional and keep it disabled until OQ-08 and statement allocation behavior are approved.
4. Require deterministic room-night subsidy allocation, while leaving the exact allocation algorithm configurable until contract or owner policy chooses it.
5. Use synthetic passenger and provider data for internal sandbox tests and mark it clearly so it cannot be mistaken for production evidence.
6. Treat Direct Collection as unverified until approved evidence transitions it to VERIFIED.

These recommendations may be changed by the authorized owner without creating new gap IDs, provided the selected behavior remains compatible with the existing Financial Invariants and accounting model.

---

## 10. Readiness assessment

| Area | Status | Reason |
|---|---|---|
| Business model | READY FOR REVIEW | three-party model preserved and money responsibilities clarified |
| Dependency architecture | READY FOR REVIEW | finance foundation precedes booking and AR/AP |
| Gap traceability | PASS | 20 review items mapped to existing gaps, 60-gap baseline preserved |
| Open Question governance | PASS | 20 OQ retained with no auto-approval |
| Financial Core design | READY FOR REVIEW | subledger, event matrix and invariants are foundation |
| Entitlement and subsidy design | CONDITIONAL READY | lifecycle defined, OQ-06 and policy details remain external decisions |
| Customer funds and treasury design | CONDITIONAL READY | buckets and allocation defined, OQ-02 and provider details remain |
| Booking Finance design | READY FOR REVIEW | online and direct collection flows covered |
| AR/AP design | CONDITIONAL READY | OQ-03 recognition milestone is production-critical |
| Settlement design | CONDITIONAL READY | OQ-07, OQ-13, OQ-14 and OQ-20 affect production rules |
| Payout design | CONDITIONAL READY | provider semantics and policy-specific decisions remain |
| Refund and recovery design | CONDITIONAL READY | OQ-12 and OQ-15 remain production gates |
| Security design | CONDITIONAL READY | OQ-18 and production source provenance remain |
| Sandbox plan | READY FOR SYNTHETIC TESTING PLAN | external integrations require sandbox contracts before verification claim |
| Production go-live | NOT READY / HOLD | legal, accounting, provider, tax and security decisions remain open |

### Final readiness decision

**DOCUMENTATION AND IMPLEMENTATION PLANNING — READY FOR OWNER REVIEW**

**IMPLEMENTATION — CONDITIONAL, ENTER PHASES ONLY AFTER THEIR DECISION GATES ARE SATISFIED OR EXPLICITLY PARAMETERIZED**

**SANDBOX — CONDITIONAL READY FOR SYNTHETIC AND MOCK-BASED TESTING AFTER IMPLEMENTATION EXISTS**

**PRODUCTION — HOLD / NOT READY**

---

## 11. Deliverables produced

1. `FINANCIAL_BUSINESS_PLAN_V3.md`
2. `FINANCIAL_IMPLEMENTATION_ROADMAP.md`
3. `PHASE_DEPENDENCY_MATRIX.md`
4. `MVP_SCOPE_MATRIX.md`
5. `PHASE_ACCEPTANCE_CRITERIA.md`
6. `PLAN_REVIEW_REPORT.md`

Together these documents satisfy the requested review scope without modifying source code, migration, API or business data.

