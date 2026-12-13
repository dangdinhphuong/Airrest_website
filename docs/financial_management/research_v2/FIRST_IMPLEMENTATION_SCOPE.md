# AIRREST-FINANCE-DESIGN-FREEZE-001 — First Implementation Scope

## 1. Scope ID

`FIS-01 — Financial Core Neutral Kernel`

Đây là phạm vi implementation đầu tiên được đề xuất sau Design Freeze. Tài liệu này **không triển khai code** và **không phải lệnh bắt đầu implementation**. Chỉ bắt đầu khi Owner phê duyệt chuyển từ documentation sang implementation.

## 2. Vì sao chọn FIS-01

Không có full phase P0–P10 nào hoàn toàn không phụ thuộc Open Question. Tuy nhiên một phần trung lập của Phase 1 có thể triển khai mà không quyết định thay Owner về principal/agent, recognition milestone, revenue timing, subsidy milestone, payout policy, tax hoặc provider.

FIS-01 tạo nền móng mà mọi phase sau cần và có thể được kiểm chứng bằng synthetic data.

## 3. In scope

### 3.1. Financial Event Kernel

- immutable event identity
- `event_type`
- `source_type/source_id`
- `legal_entity_ref` trung lập
- `idempotency_key`
- `correlation_id`
- `causation_id`
- `occurred_at/effective_at`
- payload hash
- duplicate rejection/no-op rule

### 3.2. Double-entry Journal Kernel

- journal header
- journal lines
- debit/credit fields
- currency
- legal entity dimension/reference
- source event reference
- posting status
- balance validation
- immutable POSTED state
- reversal link

### 3.3. Financial Audit Kernel

- actor/system identity
- action
- entity reference
- before/after hash or safe snapshot reference
- request/correlation id
- timestamp

### 3.4. Transactional Outbox Kernel

- outbox row written atomically with source financial transaction
- unique event reference
- retry-safe state
- attempt counter
- dead/exception state

### 3.5. Finance Period Shell

- `OPEN`
- `CLOSING`
- `CLOSED`
- mutation guard interface

FIS-01 không hard-code materiality threshold hoặc final reopen policy của OQ-20.

## 4. Explicitly out of scope

- AE-04/AE-06 production recognition posting
- commission/service-fee revenue posting
- Customer Funds Held production custody semantics
- subsidy policy/budget/entitlement
- passenger PII
- Booking Finance
- Direct Collection
- AR/AP business recognition
- settlement cycle
- payout request or bank execution
- refund/recovery
- provider integration
- invoice/tax automation
- production GL mapping
- migration/opening balances

Việc loại các phần trên giữ FIS-01 độc lập với các OQ chưa được Owner/chuyên gia phê duyệt.

## 5. Dependency

### Required before implementation starts

1. Owner authorizes implementation mode for FIS-01.
2. Repository working tree baseline được ghi nhận để không ghi đè công việc đang tồn tại.
3. Technical namespace/module location được chọn theo ADR-001 modular finance core.
4. Synthetic IDs cho legal entity và actor được phép dùng trong tests.

### Không cần quyết định trước FIS-01

FIS-01 không cần chốt OQ-01..OQ-20 để implement kernel behavior trong phạm vi đã khóa.

Các OQ chỉ trở thành blocker khi team muốn activate business posting hoặc capability tương ứng.

## 6. Source traceability

### Functional Requirements

- FR-013 — double-entry journal
- FR-014 — immutable journal, reversal/adjustment
- FR-035 — end-to-end audit foundation
- FR-036 — financial outbox/exception foundation

### Non-functional Requirements

- NFR-001 — integer minor unit
- NFR-002 — journal balance in one transaction
- NFR-003 — idempotent monetary command foundation
- NFR-004 — concurrency/version control foundation
- NFR-005 — sensitive action audit
- NFR-008 — transactional outbox

### Business Rules

- BR-013 — debit equals credit
- BR-014 — posted journal immutable
- BR-035 — source traceability
- BR-036 — financial outbox same DB transaction

### Gaps

- GAP-03 — legacy operational ledger is not accounting subledger
- GAP-16 — Accounting Event Matrix foundation
- GAP-28 — duplicate/out-of-order event control
- GAP-40 — double-entry subledger missing
- GAP-44 — financial transactional outbox missing

### Existing tests reused

- TC-013
- TC-014
- TC-035
- TC-036
- TC-G003
- TC-G016
- TC-G028
- TC-G040
- TC-G044

### Financial Invariants

- Invariant 1 — posted journal balances by currency
- Invariant 12 — posted journal cannot update/delete
- Invariant 13 — reversal exactly reverses original and references it

Invariant 6 recognition uniqueness is not activated until OQ-03 business posting exists, but event-key uniqueness can already be tested at kernel level.

## 7. Implementation deliverables for FIS-01

Khi Owner cho phép implementation, phase phải tạo tối thiểu.

1. Finance Core module boundary.
2. Financial event persistence/model.
3. Journal header/line persistence/model.
4. Posting transaction service with balance guard.
5. Idempotency guard.
6. Reversal service for synthetic/general journal event.
7. Financial audit event persistence.
8. Financial outbox persistence and retry-safe worker contract.
9. Finance period state shell and closed-period mutation guard interface.
10. Automated unit/integration tests listed below.
11. Seed script/data set for synthetic finance kernel.
12. Seed report.
13. Independent audit report.

Không đưa API public/business UI vào FIS-01 trừ khi cần test harness nội bộ.

## 8. Test cases

### FIS-TC-01 Balanced journal

Create a two-line VND journal.

```text
Debit  201.000
Credit 201.000
```

Expected `POSTED` succeeds.

### FIS-TC-02 Unbalanced journal

```text
Debit  201.000
Credit 200.000
```

Expected transaction fails and no partial journal/outbox survives.

### FIS-TC-03 Duplicate source event

Submit same `event_type + idempotency_key` twice.

Expected one financial effect and one posting set.

### FIS-TC-04 Restart replay

Replay same event after worker/process restart.

Expected no duplicate journal.

### FIS-TC-05 Posted journal immutability

Attempt update/delete on POSTED journal.

Expected rejected by service/data control.

### FIS-TC-06 Exact reversal

Reverse a posted journal.

Expected new reversal journal references original and swaps exact debit/credit amounts/accounts/currency.

### FIS-TC-07 Atomic outbox

Inject failure before transaction commit.

Expected neither financial posting nor outbox event commits.

Inject failure after committed DB transaction but before publish acknowledgement.

Expected retry uses same outbox record and no duplicate financial effect.

### FIS-TC-08 Closed period mutation guard

Create synthetic CLOSED period and attempt direct backdated mutation.

Expected rejected. No decision about materiality/reopen threshold is required.

### FIS-TC-09 Legal entity isolation primitive

Use two synthetic legal entity references and verify query/service scope cannot return entity B rows through entity A scoped context.

This is a primitive control, not full production RLS certification.

### FIS-TC-10 No business policy leakage

Inspect seeded/configured event types.

Expected no hard-coded value for principal/agent, recognition milestone, revenue timing, subsidy milestone, payout policy, fee bearer, tax treatment or Direct Collection liability.

## 9. Seed data

Seed is synthetic only.

### Actors and entities

- `LE_SYN_AIRREST_01`
- `LE_SYN_PARTNER_01`
- `ACTOR_FINANCE_MAKER_01`
- `ACTOR_FINANCE_CHECKER_01`

These labels do not assert legal role of AIRREST or partner.

### Finance periods

- one `OPEN` period
- one `CLOSED` synthetic period

### Events

- one valid post event
- one exact duplicate event
- one replay-after-restart fixture
- one NO-POST metadata event

### Journals

- one balanced VND journal
- one unbalanced candidate that must be rejected
- one posted journal eligible for reversal
- one exact reversal

### Outbox

- one pending publish item
- one retry fixture
- one simulated dead/exception item

## 10. Seed report

Required report name after implementation.

`SEED_REPORT_FIS01_FINANCIAL_CORE.md`

Minimum fields.

| Metric | Expected |
|---|---|
| synthetic event input count | reported |
| unique event key count | reported |
| duplicate/replay rejected count | >= 1 |
| posted journal count | reported |
| rejected unbalanced journal count | >= 1 |
| total debit by currency | equals total credit by currency |
| reversal count | >= 1 |
| orphan reversal count | 0 |
| outbox rows for committed events | exact expected count |
| financial effects without outbox where required | 0 |
| direct mutation of POSTED journal | 0 successful |
| cross-entity leak in test | 0 |
| unresolved business OQ auto-selected by seed/config | 0 |

## 11. Acceptance gate

FIS-01 may be marked `PASS` only when all conditions hold.

1. TC-013, TC-014, TC-035, TC-036 pass for the implemented scope.
2. TC-G003, TC-G016, TC-G028, TC-G040, TC-G044 pass for the implemented scope.
3. FIS-TC-01..FIS-TC-10 pass.
4. Invariants 1, 12 and 13 pass under normal, duplicate and restart scenarios.
5. Every posted journal balances by currency.
6. Unbalanced journal cannot partially commit.
7. Duplicate/replay cannot create duplicate financial effect.
8. POSTED journal is immutable.
9. Reversal is exact and linked.
10. Financial event/outbox atomicity is demonstrated.
11. Seed report contains no unexplained delta.
12. No OQ is encoded as an approved business decision.
13. No production monetary movement is executed.
14. Independent audit returns PASS or only non-blocking findings accepted by authorized reviewer.

## 12. Independent audit scope

Independent audit must verify.

- schema/model does not conflate operational ledger and subledger
- journal balance enforcement cannot be bypassed by normal service path
- event idempotency survives replay
- outbox atomicity and retry safety
- audit trace from event to journal to outbox
- posted immutability
- exact reversal
- closed-period guard shell
- synthetic entity isolation
- no hidden business assumption for any OQ

## 13. Exit and next-step rule

FIS-01 PASS does **not** authorize P3/P4/P5 business finance automatically.

After FIS-01, the next implementation slice can be `FIS-02 Payment Allocation Infrastructure` only if Owner authorizes it. Before activating recognition, subsidy, Direct Collection, payout or refund business behavior, the phase-specific blockers in `PHASE_BLOCKER_MATRIX.md` must be satisfied.

Task AIRREST-FINANCE-DESIGN-FREEZE-001 dừng ở tài liệu này và chờ Owner phê duyệt.

