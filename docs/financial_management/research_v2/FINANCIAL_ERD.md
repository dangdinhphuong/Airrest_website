# Financial ERD V2

Đây là logical ERD đề xuất cho PostgreSQL. Nó chưa phải migration.

```mermaid
erDiagram
  LEGAL_ENTITY ||--o{ OPERATING_UNIT : owns
  LEGAL_ENTITY ||--o{ FINANCE_CONTRACT : participates
  FINANCE_CONTRACT ||--o{ CONTRACT_VERSION : versions
  CONTRACT_VERSION ||--o{ SUBSIDY_POLICY : defines
  SUBSIDY_POLICY ||--o{ SUBSIDY_BUDGET : funded_by
  SUBSIDY_POLICY ||--o{ SUBSIDY_ENTITLEMENT : grants
  BOOKING ||--o{ SUBSIDY_ENTITLEMENT : applies
  BOOKING ||--o{ FINANCIAL_OBLIGATION : creates
  LEGAL_ENTITY ||--o{ FINANCIAL_OBLIGATION : debtor
  LEGAL_ENTITY ||--o{ FINANCIAL_OBLIGATION : creditor
  FINANCIAL_OBLIGATION ||--o{ FUNDING_ALLOCATION : funded_by
  CASH_TRANSACTION ||--o{ FUNDING_ALLOCATION : source
  FINANCIAL_OBLIGATION ||--o{ SETTLEMENT_LINE : settles
  SETTLEMENT_RUN ||--o{ SETTLEMENT_LINE : contains
  FINANCIAL_OBLIGATION ||--o{ PAYOUT_REQUEST_LINE : requested
  PAYOUT_REQUEST ||--o{ PAYOUT_REQUEST_LINE : contains
  PAYOUT_REQUEST ||--o{ PAYOUT_INSTRUCTION : produces
  BANK_ACCOUNT_VERSION ||--o{ PAYOUT_INSTRUCTION : beneficiary_snapshot
  PAYOUT_INSTRUCTION ||--o{ PAYOUT_ATTEMPT : attempts
  PAYOUT_INSTRUCTION ||--o{ RECONCILIATION_ITEM : reconciled
  CASH_TRANSACTION ||--o{ RECONCILIATION_ITEM : matched
  FINANCIAL_OBLIGATION ||--o{ DISPUTE_CASE : disputed
  FINANCE_JOURNAL ||--o{ FINANCE_JOURNAL_LINE : contains
  FINANCIAL_OBLIGATION ||--o{ FINANCE_JOURNAL : source
  FINANCE_PERIOD ||--o{ FINANCE_JOURNAL : controls
  FINANCE_EVENT ||--o{ FINANCE_OUTBOX : emits
  FINANCE_EVENT ||--o{ FINANCE_AUDIT_EVENT : audited
```

## Aggregate boundaries

| Aggregate | Transaction boundary |
|---|---|
| Subsidy entitlement | entitlement, budget reservation, policy snapshot |
| Obligation | obligation header, version, holds, adjustments |
| Journal | journal header and all lines, balance check |
| Payout request | request and reserved lines |
| Payout instruction | beneficiary snapshot and attempts |
| Reconciliation batch | imported source, candidate matches, resolutions |
| Period close | period status, close checks, approval evidence |

## Khóa duy nhất bắt buộc

- `subsidy_entitlement.consume_key` phải unique.
- `finance_event.idempotency_key` phải unique theo event type/source.
- `finance_journal.source_event_id` phải unique với event chỉ được post một lần.
- `payout_request.request_key` phải unique.
- `payout_instruction.external_idempotency_key` phải unique.
- `reconciliation_item.external_line_key` phải unique theo source account.

