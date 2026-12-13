# ADR-005 Payout state có UNKNOWN

## Status

PROPOSED FOR IMPLEMENTATION REVIEW.

## Decision

Payout/refund external transfer phải có trạng thái `UNKNOWN` cho timeout hoặc mất response. UNKNOWN không được retry bằng instruction mới trước khi query/reconcile kết quả cũ.

## Rationale

API timeout không chứng minh ngân hàng chưa chuyển tiền. Retry mù tạo double payout.

## Consequences

Provider integration phải hỗ trợ idempotency key hoặc status query đủ tin cậy. Nếu không, cần manual reconciliation gate.

