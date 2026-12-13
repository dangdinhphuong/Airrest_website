# Reconciliation Specification

## Các tầng đối soát

```mermaid
flowchart LR
  B[Booking/Obligation] --> P[Payment/Refund/Payout instruction]
  P --> G[PSP/Bank API transaction]
  G --> S[Bank statement line]
  B --> J[Finance journal]
  P --> J
  S --> J
```

## Reconciliation domains

| Domain | Left side | Right side | Key exception |
|---|---|---|---|
| Customer incoming | payment intent | bank/PSP credit | under/over/late/duplicate |
| Payer funding | payer receivable/statement | bank credit | partial/unidentified/overpay |
| Customer refund | refund instruction | bank debit/provider refund | timeout/duplicate/mismatch |
| Hotel payout | payout instruction | bank debit | unknown/partial/rejected |
| Subledger to bank | cash journal | bank balance/statement | missing/unposted/duplicate |
| Subledger to settlement | obligations | settlement lines | missing/duplicate/wrong period |
| Subledger to GL export | journal batch | accounting import result | control total mismatch |

## Matching priority

1. Exact external reference + account + amount.
2. Unique provider transaction id.
3. Deterministic composite rule with bounded time window.
4. Manual match with maker-checker.

Fuzzy match không được tự động post tiền nếu có nhiều candidate.

## Exception status

`UNMATCHED`, `PARTIALLY_MATCHED`, `AMOUNT_MISMATCH`, `DUPLICATE`, `MISSING_INTERNAL`, `MISSING_EXTERNAL`, `UNKNOWN_TRANSFER`, `MANUAL_REVIEW`, `RESOLVED`.

## Control totals

Mỗi import batch lưu row count, debit total, credit total, opening balance, closing balance khi source cung cấp. Batch không cân theo control total phải bị block khỏi auto-reconcile.

## Restart safety

External line key và batch source key phải unique. Worker restart không tạo cash transaction hoặc journal lặp.

