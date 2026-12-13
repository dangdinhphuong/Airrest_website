# Financial Requirements Traceability Matrix

## FR → BR → TC

| FR | Subsystem | Business Rule | Test |
|---|---|---|---|
| FR-001 | Legal Entity | BR-001 | TC-001 |
| FR-002 | Legal Entity | BR-002 | TC-002 |
| FR-003 | Legal Entity | BR-003, BR-046 | TC-003 |
| FR-004 | Subsidy | BR-004, BR-037 | TC-004 |
| FR-005 | Subsidy | BR-005 | TC-005 |
| FR-006 | Subsidy | BR-006 | TC-006 |
| FR-007 | Payment | BR-007 | TC-007 |
| FR-008 | Payment | BR-008, BR-041 | TC-008 |
| FR-009 | Payment | BR-009 | TC-009 |
| FR-010 | Obligations | BR-010 | TC-010 |
| FR-011 | Obligations | BR-011, BR-014 | TC-011 |
| FR-012 | Obligations | BR-012 | TC-012 |
| FR-013 | Subledger | BR-013 | TC-013 |
| FR-014 | Subledger | BR-014 | TC-014 |
| FR-015 | Subledger | BR-015 | TC-015 |
| FR-016 | Treasury | BR-016 | TC-016 |
| FR-017 | Treasury | BR-017, BR-045 | TC-017 |
| FR-018 | Treasury | BR-018 | TC-018 |
| FR-019 | Settlement | BR-019 | TC-019 |
| FR-020 | Settlement | BR-020 | TC-020 |
| FR-021 | Settlement | BR-021, BR-042, BR-043, BR-044 | TC-021 |
| FR-022 | Refund | BR-022 | TC-022 |
| FR-023 | Refund | BR-023 | TC-023 |
| FR-024 | Refund | BR-024 | TC-024 |
| FR-025 | Reconciliation | BR-025 | TC-025 |
| FR-026 | Reconciliation | BR-026 | TC-026 |
| FR-027 | Reconciliation | BR-027 | TC-027 |
| FR-028 | Credit/Risk | BR-028 | TC-028 |
| FR-029 | Credit/Risk | BR-029 | TC-029 |
| FR-030 | Credit/Risk | BR-030 | TC-030 |
| FR-031 | Accounting | BR-031 | TC-031 |
| FR-032 | Accounting | BR-032 | TC-032 |
| FR-033 | Accounting | BR-033 | TC-033 |
| FR-034 | Reporting | BR-034 | TC-034 |
| FR-035 | Reporting/Audit | BR-035 | TC-035 |
| FR-036 | Reporting/Audit | BR-036 | TC-036 |

Coverage là **36/36 FR = 100%** có Business Rule và Test Case.

## Gap trace

`FINANCIAL_GAP_ANALYSIS.md` có mapping từng GAP-01..GAP-60 sang TC-G001..TC-G060. Coverage là **60/60 gap = 100%**.

## NFR verification

NFR-001..NFR-012 được kiểm bằng các test liên quan journal balance, idempotency, concurrency, audit, RLS, PII, outbox, close period, restart safety, report basis và exception monitoring. Khi implementation bắt đầu cần mở rộng mỗi NFR thành automated test riêng trong RTM implementation.

