# AIRREST Financial Implementation Roadmap

## 1. Nguyên tắc roadmap

Roadmap này sắp xếp theo dependency. Nó không cho phép Booking Finance đi trước Financial Core, Subledger, Accounting Event Matrix và Financial Invariants.

Mỗi phase chỉ được coi là complete khi có đủ scope, dependency, deliverables, test cases, seed data, seed report, acceptance criteria và independent audit.

Roadmap là tài liệu kế hoạch. Không có source code, migration, API hoặc production data nào được thay đổi trong phase review này.

---

## 2. Gate toàn chương trình

| Gate | Ý nghĩa | Điều kiện |
|---|---|---|
| G0 Plan Review | kế hoạch đủ dependency và traceability | 6 deliverable V3 hoàn tất, 60 gap và 20 OQ được đối chiếu |
| G1 Implementation Entry | được phép bắt đầu implementation phase tương ứng | blocker loại implementation của phase đã được xử lý hoặc thiết kế parameterized được phê duyệt |
| G2 Sandbox Entry | được phép chạy integration trong sandbox | seed, mock hoặc sandbox provider, test contract và test data isolation sẵn sàng |
| G3 Production Readiness | được phép trình production go-live | production-critical OQ, security, accounting, legal, tax và provider gates liên quan đã được phê duyệt |
| G4 Go-live | được phép xử lý tiền và dữ liệu thật | UAT, reconciliation dry-run, rollback, monitoring, runbook và independent audit PASS |

---

## 3. Phase 0 — Governance, Legal Entity và Decision Foundation

### Scope

- legal entity master
- contract version
- finance master effective dating
- owner, Legal, Accounting, Tax, Treasury, Security responsibility matrix
- Open Question governance
- decision log và effective date

### Dependency

Không có phase kỹ thuật trước đó.

### Deliverables

- approved entity and contract model
- OQ decision register
- master-data versioning design
- finance role matrix
- implementation blocker list theo subsystem

### Test focus

- contract version lookup theo effective time
- partner scope isolation
- old booking vẫn dùng snapshot cũ khi contract đổi

### Seed data

- 2 Payer
- 3 Hotel
- 2 contract version cho một cặp partner
- effective date overlap case
- terminated contract có residual balance

### Seed report

Liệt kê entity, contract version, effective interval, owner, unresolved OQ và invalid overlap.

### Acceptance

Không có contract overlap trái rule. Mọi production-critical OQ có owner. Không tự chuyển UNKNOWN thành APPROVED.

### Independent audit

Audit trace OQ, contract effective dating, legal entity scope và decision ownership.

---

## 4. Phase 1 — Financial Core Foundation

### Scope

- finance_event
- idempotency
- audit trail
- financial transactional outbox
- double-entry journal
- chart of accounts
- AE-01 đến AE-24 catalog
- 20 Financial Invariants
- finance period foundation

### Dependency

Phase 0 cho legal entity và contract context.

### Deliverables

- Financial Core specification
- journal and journal-line model
- event-to-posting registry
- idempotency and ordering rules
- reversal and adjustment rules
- invariant test harness design

### Test focus

- debit equals credit per currency
- duplicate event produces one posting
- out-of-order event does not duplicate recognition
- posted journal immutable
- reversal exactly reverses original
- closed period rejects direct mutation

### Seed data

- duplicate event batch
- out-of-order webhook batch
- balanced and intentionally unbalanced journal candidates
- prior-period correction event

### Seed report

Event count, unique event key count, posting count, rejected duplicate count, journal balance and invariant results.

### Acceptance

100 percent AE catalog has posting or NO-POST rule. All core invariant tests PASS.

### Independent audit

Audit event idempotency, journal immutability, double-entry balance và outbox atomicity design.

---

## 5. Phase 2 — Money Custody, Payment Allocation và Treasury

### Scope

- Customer Funds Held
- incoming cash transaction
- PSP clearing
- Payment Allocation
- unmatched cash
- payout and refund reservation buckets
- Treasury Liquidity Control
- funds in transit and UNKNOWN reservation

### Dependency

Phase 1.

### Deliverables

- customer-funds lifecycle
- payment-allocation model
- treasury bucket model
- liquidity calculation rules
- exception queue specification

### Test focus

- exact, partial and overpayment allocation
- late success
- unmatched cash
- refund reservation reduces liquidity
- payout UNKNOWN remains reserved
- cash-at-hotel does not increase AIRREST Bank Cash

### Seed data

- incoming payments exact, short, over and late
- unmatched bank transaction
- payout PROCESSING and UNKNOWN
- refund reserved

### Seed report

Bank cash, PSP clearing, Customer Funds Held, unmatched cash, reserved outbound, available liquidity and invariant exceptions.

### Acceptance

Không có double allocation. Không có restricted hoặc unknown cash được tính thành free liquidity.

### Independent audit

Audit source-of-funds, cash conservation, allocation uniqueness và liquidity buckets.

---

## 6. Phase 3 — Entitlement, Subsidy Budget và Passenger Verification

### Scope

- passenger source provenance
- policy version
- entitlement reservation lifecycle
- budget reserve, commit, consume, release and adjust
- anti-double-consume
- adult, child and infant policy capability
- subsidy cap and award basis

### Dependency

Phase 0, Phase 1 và Treasury controls cần cho budget integrity.

### Deliverables

- entitlement state machine
- passenger verification model
- source provenance specification
- subsidy policy snapshot
- budget concurrency rules
- subsidy granularity rules

### Test focus

- two concurrent reservations for same entitlement
- budget exhaustion race
- one invalid passenger in all-or-nothing request
- policy version changes after reservation
- adult and child mixed booking
- synthetic source clearly separated from production source

### Seed data

- 3 flights
- 2 policy versions
- adult, child, infant passengers
- valid and invalid identity matches
- duplicated entitlement candidate
- limited subsidy budget

### Seed report

Eligibility result, source provenance, reservation state, budget movement, consume key collision and policy snapshot.

### Acceptance

Budget never negative. One consume key has at most one active consumption. Raw passenger source values không xuất hiện trong client-facing error hoặc log seed report.

### Independent audit

Audit concurrency, provenance, PII handling, policy snapshot và budget conservation.

---

## 7. Phase 4 — Booking Finance Integration

### Scope

- booking finance snapshot
- online customer payment flow
- Direct Collection Verification
- multi-room and multi-night lines
- subsidy allocation to room-night lines
- customer portion and hotel gross portion

### Dependency

Phase 1, Phase 2 và Phase 3.

### Deliverables

- booking finance model
- direct collection state machine
- multi-room subsidy allocation design
- pricing and commission snapshot rules
- booking-to-financial-event mapping

### Test focus

- online example 500.000, 299.000, 201.000
- cash-at-hotel example 500.000, 299.000, 201.000
- subsidy greater than room amount
- two rooms and multiple nights
- mixed adult and child eligibility
- direct collection mismatch and dispute

### Seed data

- online booking
- direct collection booking
- subsidy cap booking
- two-room two-night booking
- direct collection receipt match and mismatch

### Seed report

Booking gross, eligible amount, subsidy award, subsidy used, customer portion, direct collection, hotel payable and line-level allocation.

### Acceptance

All monetary conservation rules PASS. Sum room-night subsidy allocation equals booking subsidy used. Direct collection only offsets payable after VERIFIED.

### Independent audit

Audit booking snapshot immutability, source-to-event trace, multi-line rounding and direct collection evidence.

---

## 8. Phase 5 — AR, AP và Obligation Lifecycle

### Scope

- Payer Subsidy Receivable
- Hotel Payable
- projected and recognized obligation
- valid offset
- two-way partner balances
- aging foundation

### Dependency

Phase 1 và Phase 4. Recognition rule requires OQ-03 approval before final production posting behavior.

### Deliverables

- obligation state machine
- AR and AP roll-forward rules
- aging specification
- two-way balance model
- recognition event mapping

### Test focus

- recognition exactly once
- partial funding does not fully settle receivable
- hold does not erase payable
- direct collection reduces payable only after verification
- partner receivable and payable coexist without unauthorized netting

### Seed data

- recognized receivable and payable
- partial funding
- disputed obligation
- partner with positive payable and recovery receivable

### Seed report

Opening balance, movement, recognized, funded, paid, hold, recovery, outstanding and aging.

### Acceptance

AR/AP roll-forward reconciles to journals. No netting without approved contract rule.

### Independent audit

Audit recognition uniqueness, AR/AP conservation, aging and legal-entity boundaries.

---

## 9. Phase 6 — Settlement, Cut-off, Due Date và Dispute

### Scope

- settlement cycle
- cut-off
- due date
- statement generation
- dispute case and evidence
- adjustment in next period
- configurable scheduled cycle

### Dependency

Phase 5.

### Deliverables

- settlement state machine
- cut-off specification
- due-date calculation specification
- dispute workflow
- schedule and idempotency rule

### Test focus

- event exactly at cut-off boundary
- timezone boundary
- late adjustment
- disputed item excluded or held per policy
- scheduler rerun does not duplicate cycle
- no balance means no payout notification

### Seed data

- events before, at and after cut-off
- two timezones if supported by contracts
- one disputed item
- one locked statement
- one next-period adjustment

### Seed report

Obligation set per cycle, cut-off timestamp, due date, disputes, excluded items, locked amount and next-period adjustment.

### Acceptance

Locked settlement is reproducible from snapshot. Scheduler is idempotent. Due date and cycle day are separate fields and rules.

### Independent audit

Audit boundary conditions, reproducibility, dispute evidence and reopen controls.

---

## 10. Phase 7 — Payout Engine

### Scope

- request-anytime
- scheduled fallback candidate
- FULL_PAYOUT
- FUNDED_PAYOUT
- PARTIAL_PAYOUT
- maker-checker
- beneficiary snapshot
- payout request and instruction state machines
- bank execution UNKNOWN

### Dependency

Phase 2, Phase 5 và Phase 6.

### Deliverables

- payout eligibility calculator
- policy engine
- request lifecycle
- bank instruction lifecycle
- beneficiary version snapshot
- query-before-retry rule

### Test focus

- numeric example 500.000, 201.000, 299.000
- duplicate request
- concurrent requests
- beneficiary changed after instruction creation
- PROCESSING timeout to UNKNOWN
- query confirms success
- query confirms failure

### Seed data

- FUNDED candidate fully funded
- FUNDED candidate underfunded
- FULL candidate with approved advance
- PARTIAL candidate
- bank success, failed and unknown responses
- changed beneficiary record

### Seed report

Eligible amount, valid funding, advance availability, selected policy, reserved amount, bank state, beneficiary snapshot and final payout evidence.

### Acceptance

No payout exceeds eligible amount. UNKNOWN giữ reservation. No retry instruction before query resolution. FULL requires approved advance capacity.

### Independent audit

Audit policy calculator, reservation concurrency, maker-checker, beneficiary snapshot and external evidence.

---

## 11. Phase 8 — Refund, Recovery và Concurrency

### Scope

- Refund Waterfall
- customer refund payable
- payer subsidy adjustment
- hotel payable hold or reduction
- Partner Recovery Receivable
- refund and payout race
- provider UNKNOWN

### Dependency

Phase 4, Phase 5 và Phase 7.

### Deliverables

- refund state machine
- waterfall decision table
- recovery lifecycle
- shared financial hold rule
- refund idempotency and query rule

### Test focus

- refund before recognition
- refund after recognition before payout
- refund after hotel payout
- customer paid AIRREST
- customer paid hotel directly
- payer funded and unfunded cases
- refund and payout concurrent race
- refund provider timeout

### Seed data

- each waterfall branch
- hotel already paid case
- direct collection case
- AIRREST advance case
- UNKNOWN refund case

### Seed report

Original sources, hold, customer refund, subsidy adjustment, hotel effect, recovery, external state and accounting adjustments.

### Acceptance

No double refund. No payout escapes a prior active refund hold. UNKNOWN is queried before retry. Recovery amount is traceable to original payout and refund cause.

### Independent audit

Audit source-of-funds waterfall, concurrency, recovery and reversal trace.

---

## 12. Phase 9 — Reconciliation, Close và Reporting

### Scope

- customer payment reconciliation
- payer reconciliation
- hotel payout reconciliation
- accounting reconciliation
- bank statement import control
- period close
- GL export
- operational versus accounting reporting
- observability and exception SLA

### Dependency

Phase 1 đến Phase 8.

### Deliverables

- reconciliation specification implementation plan
- close checklist
- report catalog
- exception queue and SLA
- GL export mapping plan

### Test focus

- missing bank line
- duplicate bank line
- amount mismatch
- timing mismatch
- unresolved UNKNOWN at close
- closed period mutation attempt
- report roll-forward matches journal

### Seed data

- matched and unmatched bank lines
- payer partial payment
- payout unknown
- refund unknown
- prior-period correction
- report dataset across two periods

### Seed report

Match rate, exception classes, unresolved material items, trial-balance check, AR/AP roll-forward and close gate result.

### Acceptance

All accounting reports reconcile to subledger. Material UNKNOWN and unbalanced journal block close. Operational reports are labeled separately.

### Independent audit

Audit reconciliation completeness, close controls, report lineage and period immutability.

---

## 13. Phase 10 — Migration, Sandbox và Production Readiness

### Scope

- opening balances
- legacy finance migration
- sandbox E2E
- load, concurrency and security tests
- UAT
- runbook
- rollback and recovery
- production go-live gate

### Dependency

All required MVP phases.

### Deliverables

- migration mapping
- opening balance batch design
- sandbox evidence pack
- security evidence
- performance evidence
- UAT report
- production readiness checklist
- go-live and rollback runbook

### Test focus

- migration conservation
- opening balances balance
- full E2E online and direct collection
- concurrent entitlement and payout races
- provider UNKNOWN recovery
- RLS and IDOR
- restart and replay
- period close dry-run

### Seed data

- legacy opening balance sample
- full synthetic Payer, Hotel, Passenger, Booking and Bank dataset
- failure injection dataset

### Seed report

Migration totals, E2E scenarios, invariant result, security result, reconciliation result, open blockers and production gate decision.

### Acceptance

No unexplained financial delta. All MVP invariant and E2E tests PASS. Production-critical OQ are approved. Independent audit returns PASS or documented accepted exception by authorized owner.

### Independent audit

Independent final audit across data lineage, money conservation, security, provider recovery, reconciliation and go-live evidence.

---

## 14. MVP sequence

MVP dependency path.

```text
Phase 0
  -> Phase 1
  -> Phase 2
  -> Phase 3
  -> Phase 4
  -> Phase 5
  -> Phase 6
  -> Phase 7 with FUNDED_PAYOUT baseline
  -> Phase 8 core Refund Waterfall
  -> Phase 9 core reconciliation and reporting
  -> Phase 10 sandbox and production gate
```

FULL_PAYOUT, advanced credit risk, sophisticated netting, advanced tax automation and portfolio advance management are Advanced unless owner explicitly promotes them after the relevant OQ are approved.

PARTIAL_PAYOUT is **MVP conditional**. Engine support may be designed in MVP, nhưng production enablement phụ thuộc OQ-08, settlement behavior và owner approval.

---

## 15. Production gate principles

Production go-live không dựa trên việc code complete. Nó yêu cầu đồng thời.

- legal model approved
- receiving and holding funds structure approved
- accounting recognition approved
- revenue recognition approved
- tax and invoice responsibility approved
- subsidy reservation milestone approved
- payout advance policy approved nếu FULL enabled
- fee responsibility approved
- provider idempotency and query contract verified
- cross-period recognition approved
- refund recourse approved
- service scope approved
- maker-checker thresholds approved
- PII and bank-data security policy approved
- prior-period correction policy approved
- reconciliation tolerance approved trước automated exception closure
- independent audit complete

Không có phase nào được tự đóng Open Question chỉ bằng implementation choice.

