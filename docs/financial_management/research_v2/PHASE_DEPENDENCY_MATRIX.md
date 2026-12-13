# AIRREST Finance Phase Dependency Matrix

## 1. Quy ước

- `HARD` nghĩa là phase sau không được hoàn tất trước phase phụ thuộc.
- `DECISION` nghĩa là implementation behavior cuối cùng phụ thuộc quyết định owner hoặc chuyên gia.
- `SANDBOX` nghĩa là có thể dùng mock hoặc synthetic data trong unit và integration nội bộ, nhưng external verification cần sandbox contract thật.
- `PROD` nghĩa là production go-live bị chặn cho tới khi điều kiện được xác minh hoặc phê duyệt.

---

## 2. Dependency graph

```mermaid
flowchart TD
    P0[Phase 0 Governance Legal Entity Contract] --> P1[Phase 1 Financial Core]
    P1 --> P2[Phase 2 Money Custody Treasury]
    P0 --> P3[Phase 3 Entitlement Subsidy Passenger]
    P1 --> P3
    P2 --> P3
    P1 --> P4[Phase 4 Booking Finance]
    P2 --> P4
    P3 --> P4
    P4 --> P5[Phase 5 AR AP Obligations]
    P1 --> P5
    P5 --> P6[Phase 6 Settlement Cut-off Due Date]
    P2 --> P7[Phase 7 Payout Engine]
    P5 --> P7
    P6 --> P7
    P4 --> P8[Phase 8 Refund Recovery]
    P5 --> P8
    P7 --> P8
    P1 --> P9[Phase 9 Reconciliation Close Reporting]
    P2 --> P9
    P5 --> P9
    P6 --> P9
    P7 --> P9
    P8 --> P9
    P9 --> P10[Phase 10 Migration Sandbox Production]
```

---

## 3. Dependency matrix

| Phase | Tên | HARD dependency | Decision dependency | Sandbox dependency | Production dependency |
|---|---|---|---|---|---|
| P0 | Governance, Legal Entity, Contract | không có | OQ-01, OQ-02, OQ-05, OQ-10, OQ-16, OQ-18 tùy phạm vi | synthetic legal entity và contract seed | legal model, funds custody, tax, PII policy |
| P1 | Financial Core | P0 context model | OQ-03, OQ-04, OQ-13, OQ-20 cho final posting timing | deterministic event and journal seed | approved accounting policies trước real-money posting |
| P2 | Money Custody, Allocation, Treasury | P1 | OQ-02, OQ-09, OQ-11 | PSP and bank mock đủ cho internal test | verified bank/PSP semantics và legal custody structure |
| P3 | Entitlement, Subsidy, Passenger | P0, P1, P2 budget control | OQ-06, OQ-16, OQ-18 | synthetic passenger source và policy seed | verified passenger source provenance, PII policy, approved reserve milestone |
| P4 | Booking Finance | P1, P2, P3 | OQ-03, OQ-04, OQ-16 | synthetic booking, room and direct-collection evidence | final recognition and service scope rules |
| P5 | AR, AP, Obligations | P1, P4 | OQ-03, OQ-10, OQ-13 | deterministic recognition seed | accounting approval for recognition and cross-period behavior |
| P6 | Settlement, Cut-off, Due Date | P5 | OQ-07, OQ-13, OQ-14, OQ-20 | configurable cycle and timezone seed | contract due-date, dispute and prior-period correction rules |
| P7 | Payout Engine | P2, P5, P6 | OQ-08, OQ-09, OQ-10, OQ-11, OQ-12, OQ-17 | payout provider mock, UNKNOWN simulation | provider query semantics, maker-checker, advance rules if FULL enabled |
| P8 | Refund, Recovery | P4, P5, P7 | OQ-11, OQ-12, OQ-15, OQ-20 | refund provider mock, race simulation | refund query semantics, recourse contract, correction policy |
| P9 | Reconciliation, Close, Reporting | P1 through P8 relevant data | OQ-04, OQ-05, OQ-11, OQ-13, OQ-19, OQ-20 | synthetic bank statement and two-period seed | approved tolerance, tax, revenue and correction policies |
| P10 | Migration, Sandbox, Production | all MVP-required prior phases | all open decisions affecting enabled production scope | real sandbox credentials/schema where required | all production-critical OQ resolved, audit and UAT PASS |

---

## 4. Why Financial Core is ahead of Booking Finance

P4 can only produce reliable finance data after P1 establishes event identity, journal rules, idempotency, posting catalog and invariants. Without P1, the same booking can create duplicated obligations, operational statuses can be mistaken for accounting truth and corrections can mutate history.

The required dependency is therefore.

```text
P1 Financial Core
  -> P2 Money Custody
  -> P3 Entitlement and Subsidy
  -> P4 Booking Finance
  -> P5 AR and AP
```

---

## 5. Critical path for MVP

The shortest safe MVP path is.

```text
P0 -> P1 -> P2 -> P3 -> P4 -> P5 -> P6 -> P7 -> P8 -> P9 -> P10
```

Some work inside P3 can be prepared in parallel with P2 after P1 is stable, but P3 acceptance cannot pass before budget and money-control assumptions are consistent with P2.

P8 test design can start before P7 completes. P8 acceptance requires the final Payout Instruction lifecycle because refund and payout race behavior depends on PROCESSING and UNKNOWN semantics.

---

## 6. Phase entry and exit rules

Every phase entry requires.

- previous HARD dependencies accepted
- decision dependencies classified as approved, parameterized with explicit unresolved status, or blocking
- test data isolated from production
- phase-specific seed specification approved

Every phase exit requires.

- deliverables complete
- required test cases PASS
- seed report generated and reconciled
- no Financial Invariant violation
- unresolved external decision remains visible in the decision register
- independent audit completed
- audit findings either fixed or formally accepted by authorized owner

An unresolved OQ cannot be closed by a phase exit review unless its named owner or specialist has supplied the decision or evidence.

---

## 7. Parallelization boundaries

| Workstream | Có thể chạy song song | Điều kiện |
|---|---|---|
| P0 governance and P1 design | một phần | P1 uses provisional labels only and does not hard-code unresolved legal/accounting choices |
| P2 Treasury and P3 entitlement design | một phần | shared money, budget and reservation semantics are agreed |
| P4 UI/flow design and P5 obligation design | một phần | final finance snapshot and recognition interface is stable |
| P6 statement UX and P7 payout UX | một phần | settlement lock and payout eligibility remain separate |
| P8 refund test design and P7 payout implementation | có | P8 cannot pass before P7 UNKNOWN and reservation rules pass |
| P9 report design | có | accounting report acceptance waits for final event and journal lineage |

---

## 8. Dependency violation examples

The following sequences are invalid.

- Booking Finance posts AR/AP before the Accounting Event Matrix is implemented.
- Payout uses booking status directly without Hotel Payable and funding allocation.
- FULL_PAYOUT is enabled before Treasury knows approved advance capacity.
- Direct Collection reduces Hotel Payable before verification evidence is accepted.
- Refund executes after a payout timeout without resolving the payout UNKNOWN state.
- Accounting report reads booking status as revenue without journal lineage.
- Production passenger verification uses a feed whose authority and provenance are not verified.

