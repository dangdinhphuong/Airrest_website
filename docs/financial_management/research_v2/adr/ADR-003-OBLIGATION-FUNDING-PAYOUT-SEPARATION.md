# ADR-003 Tách Obligation, Funding và Payout Eligibility

## Status

PROPOSED FOR IMPLEMENTATION REVIEW.

## Decision

Nghĩa vụ phải trả, tiền đã funded, tiền đang reserve/in-transit và payout-eligible là các aggregate riêng.

## Rationale

Hotel có thể được AIRREST nợ 500.000đ dù payer mới funded 0đ. Chính sách payout chỉ quyết định số được phép trả hiện tại, không thay đổi bản chất recognized obligation.

## Consequences

UI và report phải hiển thị các số này tách riêng. Không dùng một `status` hay `balance` duy nhất để suy ra tất cả.

