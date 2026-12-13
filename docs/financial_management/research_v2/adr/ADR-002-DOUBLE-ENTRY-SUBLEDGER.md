# ADR-002 Double-entry Financial Subledger

## Status

PROPOSED FOR IMPLEMENTATION REVIEW.

## Decision

Không mở rộng `ledger_entries` hiện tại thành nguồn kế toán duy nhất. Tạo Finance Subledger có journal header và debit/credit lines bắt buộc cân bằng.

## Rationale

Signed operational ledger hiện tại hữu ích cho payment/refund nhưng không biểu diễn đủ legal entity, period, reversal, funding source và double-entry invariant.

## Consequences

Legacy ledger có thể duy trì trong migration window. Finance event phải có idempotency key để không post cả legacy và V2 sai lệch.

