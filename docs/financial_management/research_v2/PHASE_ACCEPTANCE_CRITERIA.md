# AIRREST Finance Phase Acceptance Criteria

## 1. Mục tiêu

Tài liệu này định nghĩa gate nghiệm thu cho từng phase trong `FINANCIAL_IMPLEMENTATION_ROADMAP.md`.

Không phase nào được đánh dấu PASS chỉ vì tài liệu hoặc code đã tồn tại. Mỗi phase phải có đầy đủ scope, dependency, deliverables, test cases, seed data, seed report, acceptance criteria và independent audit.

Mọi test dùng tiền, passenger identity, bank account hoặc provider response trong sandbox phải dùng synthetic hoặc sandbox data. Production evidence chỉ được chấp nhận khi nguồn và quyền sử dụng đã được xác minh.

---

## 2. Acceptance status

| Status | Ý nghĩa |
|---|---|
| NOT STARTED | chưa có evidence |
| IN REVIEW | deliverable đã có nhưng chưa đủ evidence hoặc audit |
| CONDITIONAL PASS | phần được test đạt, còn external decision không thuộc quyền tự phê duyệt của team |
| PASS | toàn bộ acceptance thuộc phase đạt và audit không còn blocker |
| FAIL | có invariant violation, reconciliation delta, security failure hoặc missing mandatory evidence |

---

## 3. Phase 0 — Governance, Legal Entity và Decision Foundation

### Scope

Legal entity, contract version, finance master effective dating, role ownership, Open Question governance và decision evidence.

### Dependency

Không có HARD dependency trước Phase 0.

### Deliverables

- legal entity model
- contract version model
- effective-dated master model
- owner and specialist responsibility matrix
- OQ decision register
- blocker classification register

### Test cases

| ID | Test |
|---|---|
| P0-TC01 | một partner có hai contract version liên tiếp và lookup trả đúng version theo effective time |
| P0-TC02 | overlap contract trái rule bị phát hiện |
| P0-TC03 | terminated contract vẫn giữ residual finance balance và history |
| P0-TC04 | partner user không truy cập legal entity khác |
| P0-TC05 | unresolved OQ không bị đánh dấu approved nếu thiếu evidence từ owner hoặc specialist |

### Seed data

- 2 Payer
- 3 Hotel
- 2 legal entity của AIRREST nếu cần test scope
- 2 contract version nối tiếp
- 1 overlap case cố ý sai
- 1 terminated contract còn balance
- OQ sample có trạng thái OPEN và APPROVED với evidence reference

### Seed report

File đề xuất `SEED_REPORT_P0_GOVERNANCE.md`.

Report phải có entity count, contract version timeline, overlap exceptions, owner mapping, OQ status và evidence reference.

### Acceptance criteria

- không có invalid overlap chưa giải thích
- mỗi OQ có owner phù hợp
- APPROVED decision có evidence và effective date
- history không bị update ngược
- scope isolation test PASS

### Independent audit

Audit độc lập kiểm tra legal entity boundaries, effective dating, decision provenance và việc không tự đóng OQ.

---

## 4. Phase 1 — Financial Core Foundation

### Scope

Financial Event, idempotency, audit, transactional outbox, double-entry subledger, Accounting Event Matrix, Financial Invariants và finance period foundation.

### Dependency

Phase 0 context model.

### Deliverables

- finance event schema and lifecycle
- journal and journal-line design
- AE-01 đến AE-24 registry
- COA mapping
- idempotency and ordering rules
- reversal and adjustment rules
- finance period controls
- invariant execution design

### Test cases

| ID | Test |
|---|---|
| P1-TC01 | every posted journal balances debit and credit per currency |
| P1-TC02 | duplicate event key produces one business effect and one posting set |
| P1-TC03 | duplicate webhook after restart remains idempotent |
| P1-TC04 | out-of-order event enters safe state or exception and does not duplicate recognition |
| P1-TC05 | posted journal rejects update and delete |
| P1-TC06 | reversal references original and exactly reverses account, currency and amount |
| P1-TC07 | closed period rejects direct mutation |
| P1-TC08 | event and outbox record are atomic in the designed transaction boundary |

### Seed data

- AE-01 đến AE-24 representative events
- duplicate event keys
- out-of-order events
- balanced journal candidates
- intentionally unbalanced candidate
- prior-period adjustment case
- closed-period mutation attempt

### Seed report

File đề xuất `SEED_REPORT_P1_FINANCIAL_CORE.md`.

Report phải có event count, unique key count, duplicate rejected count, posted journal count, debit total, credit total, reversal count, outbox count và 20 invariant result.

### Acceptance criteria

- 24 accounting event có posting hoặc NO-POST rule
- 100 percent posted journal balance
- duplicate and replay tests PASS
- journal immutability PASS
- reversal integrity PASS
- no unresolved P0 defect in event or posting core

### Independent audit

Audit độc lập trace business event đến journal, xác minh double-entry, idempotency, immutability và outbox atomicity.

---

## 5. Phase 2 — Money Custody, Payment Allocation và Treasury

### Scope

Customer Funds Held, incoming cash, PSP clearing, Payment Allocation, unmatched cash, payout and refund reservations, Treasury Liquidity Control, in-transit và UNKNOWN money state.

### Dependency

Phase 1 PASS hoặc CONDITIONAL PASS không ảnh hưởng cash accounting foundation.

### Deliverables

- customer funds state machine
- cash transaction model
- payment allocation model
- unmatched cash queue design
- treasury bucket specification
- available liquidity calculation
- in-transit and UNKNOWN reservation rules

### Test cases

| ID | Test |
|---|---|
| P2-TC01 | exact online payment is confirmed then held without premature service application |
| P2-TC02 | partial payment allocates only amount received |
| P2-TC03 | overpayment leaves explicit unmatched or credit amount |
| P2-TC04 | late success after expiry follows approved late-success path |
| P2-TC05 | one incoming transaction cannot be allocated twice beyond its amount |
| P2-TC06 | payout PROCESSING remains reserved |
| P2-TC07 | payout UNKNOWN remains reserved |
| P2-TC08 | refund reserve reduces available liquidity |
| P2-TC09 | direct collection at hotel does not increase AIRREST Bank Cash |
| P2-TC10 | confirmed payer funding cannot be allocated above remaining confirmed amount |

### Seed data

- exact payment 201.000 đồng
- short payment
- overpayment
- late-success payment
- unmatched bank transaction
- payout PROCESSING and UNKNOWN
- refund reserve
- partial payer funding

### Seed report

File đề xuất `SEED_REPORT_P2_TREASURY.md`.

Report phải có Bank Cash, PSP Clearing, Customer Funds Held, allocated cash, unmatched cash, payout reserved, refund reserved, unknown outbound, valid funding và available liquidity.

### Acceptance criteria

- no double allocation
- no liquidity uses PROCESSING or UNKNOWN amount twice
- cash conservation checks PASS
- customer held funds are separately visible
- funding allocation never exceeds confirmed funding

### Independent audit

Audit độc lập kiểm tra source-of-funds lineage, cash conservation, allocation uniqueness và liquidity bucket isolation.

---

## 6. Phase 3 — Entitlement, Subsidy Budget và Passenger Verification

### Scope

Policy version, passenger source provenance, entitlement reservation, budget reserve, commit, consume, release and adjust, adult/child/infant policy, subsidy award basis.

### Dependency

Phase 0, Phase 1 và Phase 2 money and reservation controls.

### Deliverables

- entitlement reservation state machine
- passenger verification state machine
- source provenance model
- policy and award snapshot
- budget lifecycle
- consume-key rule
- concurrency control
- PII masking and logging rules

### Test cases

| ID | Test |
|---|---|
| P3-TC01 | two concurrent requests for same consume key result in at most one active reservation or consumption |
| P3-TC02 | two concurrent budget reservations cannot make available budget negative |
| P3-TC03 | policy changed after booking reservation does not mutate old snapshot |
| P3-TC04 | one invalid passenger causes all-or-nothing apply request to remain unapplied |
| P3-TC05 | error identifies invalid passenger and field without exposing source raw value |
| P3-TC06 | adult and child can receive different configured award results |
| P3-TC07 | synthetic passenger feed is clearly tagged and cannot be mistaken for production evidence |
| P3-TC08 | expired reservation releases entitlement and budget idempotently |
| P3-TC09 | used subsidy never exceeds award snapshot |
| P3-TC10 | used subsidy never exceeds eligible room amount |

### Seed data

- 3 flights
- domestic and international policy examples
- 2 policy versions
- adult, child and infant records
- matching and mismatching passenger records
- duplicate consume key
- limited budget with concurrent requests
- expired reservation

### Seed report

File đề xuất `SEED_REPORT_P3_ENTITLEMENT.md`.

Report phải có source type, source version, verification result, masked match result, policy version, award basis, reservation status, budget before, movement, budget after và duplicate-consume result.

### Acceptance criteria

- budget never negative
- one consume key has at most one active consumption
- policy snapshot immutable
- no raw CCCD or protected source field in logs or client report
- source provenance present for every verified entitlement
- OQ-06 and OQ-18 remain explicitly unresolved until proper approval

### Independent audit

Audit độc lập kiểm tra reservation race, budget conservation, provenance, masking, identity-data handling và snapshot immutability.

---

## 7. Phase 4 — Booking Finance Integration

### Scope

Booking finance snapshot, online payment integration, Direct Collection Verification, multi-room, multi-night, passenger-linked entitlement allocation và line-level financial conservation.

### Dependency

Phase 1, Phase 2 và Phase 3.

### Deliverables

- booking finance snapshot model
- room and room-night financial lines
- subsidy allocation rule interface
- direct collection state machine
- booking-to-event mapping
- pricing and commission snapshot controls

### Test cases

| ID | Test |
|---|---|
| P4-TC01 | online example 500.000 gross, 299.000 subsidy, 201.000 customer produces 500.000 Hotel Payable and 299.000 Payer Receivable |
| P4-TC02 | direct collection 201.000 produces no AIRREST cash and leaves 299.000 Hotel Payable after verified offset |
| P4-TC03 | subsidy award 299.000 against room 200.000 results in subsidy used 200.000 and customer room payable zero |
| P4-TC04 | two-room multi-night allocation sums exactly to booking subsidy used |
| P4-TC05 | rounding remainder is assigned deterministically without creating or losing money |
| P4-TC06 | direct collection REPORTED does not reduce Hotel Payable |
| P4-TC07 | direct collection VERIFIED can create valid offset |
| P4-TC08 | direct collection mismatch goes to exception or dispute |
| P4-TC09 | historical booking remains on old price and policy snapshot after master data change |

### Seed data

- online booking 500.000 / 299.000 / 201.000
- direct collection booking 500.000 / 299.000 / 201.000
- room lower than subsidy award
- 2 rooms across 2 nights
- mixed adult and child entitlement
- direct collection matching and mismatching evidence

### Seed report

File đề xuất `SEED_REPORT_P4_BOOKING_FINANCE.md`.

Report phải có booking gross, eligible room amount, award, used subsidy, customer payable, customer collected source, hotel gross payable, valid offset, payer receivable và every room-night allocation.

### Acceptance criteria

- sum room-night gross equals booking room gross
- sum room-night subsidy equals subsidy used
- subsidy limits PASS
- direct collection offset only after VERIFIED
- online and direct collection examples reconcile to subledger
- snapshot remains immutable after configuration change

### Independent audit

Audit độc lập trace booking inputs, entitlement, payment source, direct collection evidence, line allocation và accounting event outputs.

---

## 8. Phase 5 — AR, AP và Obligation Lifecycle

### Scope

Payer Receivable, Hotel Payable, obligation state, valid offset, two-way balances, aging foundation và recognition controls.

### Dependency

Phase 1 and Phase 4. Final production recognition requires OQ-03.

### Deliverables

- obligation state machine
- recognition rule mapping
- AR and AP roll-forward
- two-way partner balance model
- valid offset controls
- aging buckets

### Test cases

| ID | Test |
|---|---|
| P5-TC01 | one recognition event creates one obligation once |
| P5-TC02 | payer partial funding reduces receivable only by confirmed cash amount |
| P5-TC03 | refund or dispute hold reduces payout eligibility but not recognized payable |
| P5-TC04 | hotel can have payable and recovery receivable simultaneously |
| P5-TC05 | no automatic netting occurs without approved contract rule |
| P5-TC06 | aging rolls balance into correct bucket by approved due date |
| P5-TC07 | cross-period seed remains parameterized until OQ-13 is approved |

### Seed data

- projected and recognized obligations
- partial payer funding
- active dispute hold
- hotel payable plus recovery receivable
- overdue receivable
- cross-period booking

### Seed report

File đề xuất `SEED_REPORT_P5_AR_AP.md`.

Report phải có opening balance, recognized movement, funding, payout, offset, hold, recovery, closing balance và aging bucket.

### Acceptance criteria

- AR/AP roll-forward reconciles to journal
- payer receivable only decreases after confirmed funding
- hold does not delete obligation
- no unauthorized netting
- OQ-03 and OQ-13 remain visible if unresolved

### Independent audit

Audit độc lập kiểm tra recognition uniqueness, AR/AP roll-forward, two-way balances, aging và netting authorization.

---

## 9. Phase 6 — Settlement, Cut-off, Due Date và Dispute

### Scope

Settlement cycle, cut-off, statement, due date, scheduled cycle, dispute, adjustment và reopen control.

### Dependency

Phase 5.

### Deliverables

- settlement state machine
- cycle and cut-off rules
- statement snapshot
- due-date rules
- dispute case model
- schedule idempotency
- next-period adjustment rules

### Test cases

| ID | Test |
|---|---|
| P6-TC01 | transaction one instant before cut-off enters current cycle |
| P6-TC02 | transaction after cut-off enters next cycle |
| P6-TC03 | timezone is applied consistently to cut-off |
| P6-TC04 | rerunning scheduler does not duplicate statement or payout candidate for same obligation set |
| P6-TC05 | no eligible balance results in no payout reminder |
| P6-TC06 | dispute places affected amount in correct held or disputed state |
| P6-TC07 | LOCKED settlement does not mark payout PAID |
| P6-TC08 | late correction uses next-period adjustment or approved reopen flow |

### Seed data

- before-cut-off event
- after-cut-off event
- exact-boundary event
- disputed obligation
- locked statement
- next-period adjustment
- schedule with and without eligible balance

### Seed report

File đề xuất `SEED_REPORT_P6_SETTLEMENT.md`.

Report phải có cut-off timestamp, timezone, included obligation ids, excluded ids, due date, dispute amount, locked total, schedule action and idempotency key.

### Acceptance criteria

- statement reproducible from snapshot
- cut-off boundary deterministic
- due date separate from cycle day
- LOCKED separate from PAID
- scheduler idempotent
- OQ-07, OQ-14 and OQ-20 remain open until approved

### Independent audit

Audit độc lập kiểm tra boundary, cycle reproducibility, dispute evidence, scheduled payout candidate và reopen control.

---

## 10. Phase 7 — Payout Engine

### Scope

Request-anytime, scheduled fallback, FULL, FUNDED and PARTIAL payout policies, maker-checker, beneficiary snapshot, instruction execution, PROCESSING, FAILED and UNKNOWN.

### Dependency

Phase 2, Phase 5 and Phase 6.

### Deliverables

- payout eligibility calculator
- policy engine
- payout request state machine
- payout instruction state machine
- funding reservation
- advance capacity checks
- beneficiary snapshot
- maker-checker
- provider query-before-retry flow

### Test cases

| ID | Test |
|---|---|
| P7-TC01 | eligible 500.000, funding 201.000, advance 299.000 gives FULL 500.000 |
| P7-TC02 | same data gives FUNDED zero |
| P7-TC03 | same data gives PARTIAL 201.000 |
| P7-TC04 | two concurrent payout requests cannot reserve same payable twice |
| P7-TC05 | request above eligible is rejected |
| P7-TC06 | beneficiary change after instruction does not mutate old instruction snapshot |
| P7-TC07 | timeout changes instruction to UNKNOWN and keeps reservation |
| P7-TC08 | UNKNOWN cannot create second instruction before provider query resolution |
| P7-TC09 | provider query success moves UNKNOWN to SUCCEEDED |
| P7-TC10 | provider query confirmed failure moves UNKNOWN to FAILED and only then can reserved amount be released or retried |
| P7-TC11 | FULL is rejected if approved advance capacity is insufficient |
| P7-TC12 | maker cannot approve own payout when configured threshold requires checker |

### Seed data

- fully funded obligation
- underfunded obligation
- approved advance case
- insufficient advance case
- partial policy case
- concurrent payout requests
- beneficiary version change
- bank success, failure and timeout
- maker and checker actors

### Seed report

File đề xuất `SEED_REPORT_P7_PAYOUT.md`.

Report phải có eligible obligation, valid funding, advance available, selected policy, calculated payout, reserved amount, beneficiary snapshot, instruction state, provider evidence and final payable movement.

### Acceptance criteria

- payout never exceeds eligible obligation
- funding reservation never exceeds valid funding
- PROCESSING and UNKNOWN retain reservation
- query-before-retry PASS
- beneficiary snapshot immutable
- maker-checker PASS
- FULL remains production-disabled until OQ-09 and related recourse rules are approved
- PARTIAL remains production-disabled until OQ-08 is approved if owner has not decided it

### Independent audit

Audit độc lập kiểm tra policy math, concurrency, treasury capacity, approval separation, beneficiary integrity và bank evidence.

---

## 11. Phase 8 — Refund, Recovery và Concurrency

### Scope

Refund Waterfall, customer refund payable, subsidy adjustment, hotel hold or recovery, refund-payout race và provider UNKNOWN.

### Dependency

Phase 4, Phase 5 and Phase 7.

### Deliverables

- refund state machine
- waterfall decision table
- recovery lifecycle
- financial hold and reservation interaction
- provider idempotency and query flow
- refund accounting-event mapping

### Test cases

| ID | Test |
|---|---|
| P8-TC01 | cancellation before recognition releases reserved entitlement and budget correctly |
| P8-TC02 | refund after recognition before hotel payout reduces or holds payable correctly |
| P8-TC03 | refund after successful hotel payout creates recovery when contract requires |
| P8-TC04 | AIRREST-collected customer portion creates customer refund payable |
| P8-TC05 | hotel direct collection does not create AIRREST cash refund for that direct amount |
| P8-TC06 | payer funding already received produces correct adjustment or partner credit path |
| P8-TC07 | refund hold wins race before payout external send |
| P8-TC08 | payout already PROCESSING or UNKNOWN prevents refund from assuming money has not left |
| P8-TC09 | refund timeout enters UNKNOWN and query-before-retry applies |
| P8-TC10 | duplicate refund request does not produce double refund |

### Seed data

- every waterfall branch
- online payment case
- direct collection case
- funded and unfunded subsidy case
- hotel paid and unpaid case
- AIRREST advance case
- payout UNKNOWN case
- refund UNKNOWN case

### Seed report

File đề xuất `SEED_REPORT_P8_REFUND.md`.

Report phải có original money sources, refundable amount, hold, customer refund payable, subsidy adjustment, hotel payable effect, recovery receivable, provider state, journal adjustment and final reconciliation.

### Acceptance criteria

- no double refund
- no refund violates payout reservation invariant
- no payer or hotel obligation disappears without adjustment or reversal evidence
- unknown external status is resolved by query or manual reconciliation before retry
- recovery references original payout and refund cause

### Independent audit

Audit độc lập kiểm tra waterfall branch coverage, source-of-funds, race behavior, recovery and accounting trace.

---

## 12. Phase 9 — Reconciliation, Close và Reporting

### Scope

Customer, Payer, Hotel payout and accounting reconciliation, bank statement controls, period close, GL export, finance reports and observability.

### Dependency

All relevant Phase 1 through Phase 8 outputs.

### Deliverables

- reconciliation rules
- tolerance configuration model
- exception classes
- close checklist
- accounting report lineage
- operational report separation
- GL export mapping
- finance monitoring and SLA design

### Test cases

| ID | Test |
|---|---|
| P9-TC01 | exact bank match closes reconciliation item |
| P9-TC02 | amount mismatch remains exception outside approved tolerance |
| P9-TC03 | duplicate bank line is detected |
| P9-TC04 | missing bank line remains open |
| P9-TC05 | unresolved material payout UNKNOWN blocks period close |
| P9-TC06 | unresolved material refund UNKNOWN blocks period close |
| P9-TC07 | AR aging report reconciles to subledger balance |
| P9-TC08 | AP report reconciles to subledger balance |
| P9-TC09 | operational GMV is not labeled as AIRREST accounting revenue |
| P9-TC10 | closed period rejects direct mutation and approved correction uses adjustment or reopen flow |
| P9-TC11 | report for each legal entity cannot include another entity's restricted rows |

### Seed data

- matched bank lines
- missing and duplicate lines
- amount mismatch
- timing mismatch
- payout and refund unknown items
- two accounting periods
- AR/AP balances
- operational GMV sample

### Seed report

File đề xuất `SEED_REPORT_P9_RECON_CLOSE.md`.

Report phải có match rate, exception counts, tolerance applied, unresolved material items, trial balance, AR/AP roll-forward, report lineage and close gate status.

### Acceptance criteria

- subledger remains balanced
- accounting reports reconcile to subledger
- material unresolved exceptions block close
- operational and accounting metrics are clearly separated
- tolerance is configuration and remains owner-controlled under OQ-19
- prior-period correction remains governed by OQ-20

### Independent audit

Audit độc lập kiểm tra reconciliation completeness, exception closure evidence, report lineage, close control and legal-entity isolation.

---

## 13. Phase 10 — Migration, Sandbox và Production Readiness

### Scope

Opening balances, legacy migration, full sandbox E2E, performance, security, UAT, rollback and production go-live gate.

### Dependency

All phases required by enabled MVP scope.

### Deliverables

- migration mapping
- controlled opening-balance batch
- sandbox integration evidence pack
- performance report
- security report
- UAT report
- production readiness checklist
- go-live runbook
- rollback and recovery runbook
- independent final audit

### Test cases

| ID | Test |
|---|---|
| P10-TC01 | migrated opening debit equals credit by currency |
| P10-TC02 | migrated partner balances reconcile to approved legacy source |
| P10-TC03 | end-to-end online subsidy flow reconciles from passenger entitlement to bank and reports |
| P10-TC04 | end-to-end direct collection flow reconciles without AIRREST fake cash |
| P10-TC05 | end-to-end payout UNKNOWN resolves safely |
| P10-TC06 | entitlement concurrency under load preserves one active consumption |
| P10-TC07 | payout concurrency under load does not over-reserve payable |
| P10-TC08 | RLS or equivalent access test blocks cross-partner finance data |
| P10-TC09 | logs do not expose full CCCD or bank details |
| P10-TC10 | restart and replay do not duplicate financial effects |
| P10-TC11 | period close dry-run detects injected material exception |
| P10-TC12 | rollback or recovery drill preserves financial traceability |

### Seed data

- approved legacy opening-balance sample
- synthetic Payer, Hotel, Passenger, Booking, Payment, Funding, Settlement, Payout and Refund data
- bank statement fixtures
- provider timeout fixtures
- concurrency load dataset
- security test identities

### Seed report

File đề xuất `SEED_REPORT_P10_READINESS.md`.

Report phải có migration totals, source-versus-target reconciliation, E2E result, invariant result, security result, performance result, unresolved OQ, blocker class, UAT status and audit status.

### Acceptance criteria

- no unexplained migration delta
- all 20 Financial Invariants PASS under E2E and concurrency tests
- no critical security finding
- no unresolved production blocker for enabled scope
- all external provider contracts used in production have verified query and idempotency semantics where required
- all production passenger data sources have verified provenance and authorization
- UAT PASS
- independent audit PASS or documented accepted exception by authorized owner with explicit production impact

### Independent audit

Final independent audit must verify migration, money conservation, data provenance, access control, payout and refund recovery, reconciliation, reporting lineage and production gate evidence.

---

## 14. Cross-phase mandatory evidence

Every phase acceptance package must contain.

1. scope statement
2. dependency evidence
3. deliverable index
4. test execution report
5. seed manifest
6. seed report
7. invariant result applicable to the phase
8. unresolved OQ list
9. blocker classification
10. independent audit report

Missing any mandatory evidence keeps the phase at `IN REVIEW` or lower.

