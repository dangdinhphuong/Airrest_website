# ADR-006 RLS, Maker-Checker và Financial Outbox

## Status

PROPOSED FOR IMPLEMENTATION REVIEW.

## Decision

Finance V2 dùng ba lớp control đồng thời khi áp dụng phù hợp. Server permission quyết định action, RLS/DB scope bảo vệ row khi có direct database exposure, maker-checker bảo vệ quyết định nhạy cảm. Financial outbox ghi cùng transaction với source event.

## Rationale

Permission tầng API một mình không đủ nếu Supabase direct path được mở. Notification/integration gửi ngoài transaction dễ mất event hoặc gửi trùng nếu không có outbox.

## Consequences

Phải có permission matrix, RLS tests, dual-control tests và outbox retry metrics trước production.

