# ADR-001 Modular Finance Core trên PostgreSQL

## Status

PROPOSED FOR IMPLEMENTATION REVIEW.

## Decision

Finance V2 được thiết kế như các module logic trong kiến trúc backend hiện tại và PostgreSQL/Supabase. Không yêu cầu tách microservice trong MVP.

## Rationale

Transaction giữa obligation, journal, hold, funding allocation và outbox cần atomic. PostgreSQL hiện đã là source-of-truth cho booking/payment/settlement. Modular monolith giảm distributed transaction risk trong giai đoạn đầu.

## Consequences

- Domain boundary phải rõ trong code/package/service.
- Financial tables có migration riêng và permission/RLS riêng.
- Có thể tách service về sau thông qua outbox/event contract.

