# ADR-004 Immutable Snapshots và Reversal

## Status

PROPOSED FOR IMPLEMENTATION REVIEW.

## Decision

Booking finance snapshot, subsidy policy snapshot, contract version, beneficiary snapshot và posted journal không thay đổi hồi tố. Correction dùng adjustment hoặc reversal có reference.

## Rationale

Policy, giá, bank account và contract đều có thể thay đổi sau booking. Mutation hồi tố làm mất khả năng audit và có thể đổi số tiền đã cam kết.

## Consequences

Master data cần effective version. Storage tăng nhưng traceability tốt hơn.

