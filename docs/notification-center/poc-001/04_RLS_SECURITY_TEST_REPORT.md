# 04 — RLS Security Test Report

**Đối tượng kiểm tra:** bốn bảng POC có RLS + FORCE RLS là `principals`, `bookings`, `notification_inbox`, `partner_alerts`. Kết quả 13 GI PASS đối với chính sách nhận diện/quyền dữ liệu giả lập. Tập hợp `GI-001..010` gồm 10/10 PASS cho nhóm negative/access tests.

| ID | Trường hợp | Kết quả PostgreSQL POC |
|---|---|---|
| GI-001, GI-014, GI-015 | Read own, unread, mark-read | PASS |
| GI-002, GI-003, GI-007 | Đọc, sửa hoặc chọn recipient khác | PASS, truy vấn bị lọc về 0 rows |
| GI-004, GI-005 | Guest / registered đọc chéo | PASS, 0 visible rows |
| GI-006 | Thiếu subject | PASS, 0 visible rows |
| GI-008 | Claim anonymous xem partner-only | PASS, 0 visible rows |
| GI-009 | Partner A/B, tenant isolation | PASS |
| GI-010 | Client role cố tạo inbox | PASS, DB từ chối |
| GI-013 | Booking code không tự làm bằng chứng ownership | PASS trong giả định subject đáng tin |

### Security finding quan trọng

Trong runner, `request.jwt.claim.sub` và `is_anonymous` được đặt bằng `SET LOCAL`. Một SQL-capable client được phép đặt biến này có thể **mạo danh subject**. Các kết quả trên chỉ chứng minh điều kiện policy với **claim do tầng tin cậy thiết lập**, không chứng minh JWT verifier, chống claim spoof, quyền truy cập thực tế hay model Supabase Auth. Cần khóa đường kết nối trực tiếp của browser và bảo đảm JWT/gateway có xác minh chữ ký trước khi gắn claim.

### Các kiểm tra còn thiếu

- Read-only audit của **tất cả bảng, views, exposed RPC, function SECURITY DEFINER, policy permissive OR, column grants, default privileges, table owners/BYPASSRLS, FORCE RLS, publication**, không chỉ inbox.
- Authorization API Express, custom HS256 guest token, role/tenant hiện tại, revoked binding, expired session và cache invalidation.
- `realtime.messages` cho private topic, quyền subscribe/publish sau refresh hoặc revoke, role anonymous vs registered.
- Quyền backend `pg` trên production và có/không bypass table RLS. App đang dùng server-side authorization phải được audit song song.

**Security Gate B/P0-01: OPEN.** Không thay đổi bất kỳ RLS policy production nào.

Evidence [schema POC](../../../research/notification-poc/db/001_schema.sql) · [test JSON](../../../research/notification-poc/evidence/results.json) · [ADR-005](../27_ADR-005_RLS_ISOLATION.md).
