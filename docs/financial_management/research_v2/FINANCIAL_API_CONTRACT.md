# Financial API Contract

Đây là API design đề xuất. Chưa endpoint nào trong tài liệu này được coi là đã implement.

## Nguyên tắc chung

- Monetary command dùng `Idempotency-Key` bắt buộc.
- Mutating request dùng object `version` hoặc `If-Match` để chống lost update khi phù hợp.
- API không nhận amount do client tự quyết nếu server có thể tính từ source-of-truth.
- Partner endpoint luôn derive `legal_entity_id`, `payer_id` hoặc `hotel_id` từ auth context.
- Error response có `code`, `message`, `requestId`, optional `details` an toàn.

## Master data

| Method | Path | Mục đích |
|---|---|---|
| GET/POST | `/api/v1/finance/legal-entities` | đọc/tạo legal entity |
| GET/POST | `/api/v1/finance/contracts` | contract master |
| POST | `/api/v1/finance/contracts/{id}/versions` | tạo version |
| POST | `/api/v1/finance/bank-accounts` | đề xuất account version |
| POST | `/api/v1/finance/bank-accounts/{id}/approve` | checker approve |

## Subsidy

| Method | Path | Mục đích |
|---|---|---|
| GET/POST | `/api/v1/finance/subsidy/policies` | policy version |
| GET/POST | `/api/v1/finance/subsidy/budgets` | budget |
| POST | `/api/v1/subsidy/validate` | verify flight/passengers, chưa consume |
| POST | `/api/v1/subsidy/apply` | lock entitlement/policy snapshot |
| POST | `/api/v1/subsidy/{id}/release` | release unused reservation |

## Obligations and settlement

| Method | Path | Mục đích |
|---|---|---|
| GET | `/api/v1/finance/obligations` | scoped obligation list |
| GET | `/api/v1/finance/obligations/{id}` | drill-down |
| POST | `/api/v1/finance/settlements` | create run |
| POST | `/api/v1/finance/settlements/{id}/lock` | lock settlement |
| POST | `/api/v1/finance/adjustments` | approved adjustment |

## Payout

| Method | Path | Mục đích |
|---|---|---|
| GET | `/api/v1/hotel/finance/payout-eligible` | current eligible balance |
| POST | `/api/v1/hotel/finance/payout-requests` | hotel request payout |
| GET | `/api/v1/finance/payout-requests` | AIRREST finance queue |
| POST | `/api/v1/finance/payout-requests/{id}/approve` | checker approval |
| POST | `/api/v1/finance/payout-requests/{id}/reject` | reject with reason |
| POST | `/api/v1/finance/payout-instructions/{id}/send` | treasury external send |
| POST | `/api/v1/finance/payout-instructions/{id}/query` | provider status query |

## Reconciliation

| Method | Path | Mục đích |
|---|---|---|
| POST | `/api/v1/finance/reconciliation/batches` | import/create batch |
| GET | `/api/v1/finance/reconciliation/exceptions` | exception queue |
| POST | `/api/v1/finance/reconciliation/items/{id}/resolve` | maker resolution |
| POST | `/api/v1/finance/reconciliation/items/{id}/approve` | checker approval |

## Accounting

| Method | Path | Mục đích |
|---|---|---|
| GET | `/api/v1/finance/journals` | journal query |
| POST | `/api/v1/finance/periods/{period}/close` | request/execute close |
| POST | `/api/v1/finance/periods/{period}/reopen` | controlled reopen |
| POST | `/api/v1/finance/gl-exports` | immutable export batch |

## Example payout command

```json
{
  "version": 4,
  "requestedAmountVnd": 500000,
  "requestReason": "ON_DEMAND"
}
```

Server response phải trả `recognizedOutstanding`, `validFunding`, `advanceAvailable`, `heldAmount`, `eligibleAmount`, `reservedAmount`, `policy` và `calculationVersion` để audit được kết quả.

