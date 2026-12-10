# 03 — Guest Identity POC

**Verdict:** PARTIAL. 13 bài kiểm tra GI đạt trên PostgreSQL tổng hợp, 7 GI bị BLOCKED. Thêm `AUTH-001` BLOCKED cho provider verification.

## Những gì đã được kiểm chứng

Guest A và B có principal UUID khác nhau; hai booking thuộc hai owner/tenant khác nhau. Guest A xem được đúng 2 notification của mình (`GI-001`), không xem/sửa dữ liệu guest B (`GI-002/003/007`), không xem user A (`GI-004`), không truy cập partner-only (`GI-008`). `GI-013` cho thấy booking code không tự cấp quyền khi điều kiện RLS dựa trên subject đã được gán từ phía tin cậy. Unread count và mark-read đúng cho dữ liệu riêng (`GI-014/015`).

Đối với registered A/B, `GI-005` kiểm tra không đọc chéo. Partner A/B được kiểm tra cách ly tenant tại `GI-009`. Missing subject chỉ trả 0 bản ghi (`GI-006`). Client role bị từ chối `INSERT` inbox (`GI-010`). Các test trên không kiểm tra toàn bộ 13 actor hoặc các endpoint thực tế.

## Chưa xác minh

| Vấn đề | Test | Trạng thái / điều kiện hoàn tất |
|---|---|---|
| Token hết hạn, refresh, revoke | GI-011 | BLOCKED, cần Supabase Auth hoặc token hợp lệ trong môi trường test |
| Deep-link authorization trong web/API | GI-012 | BLOCKED, cần request HTTP thật cùng principal |
| JWT issuer/audience/signature, chống giả claim | GI-016, AUTH-001 | BLOCKED, cần Auth gateway và signed token |
| Refresh/tab persistence | GI-017 | BLOCKED, cần browser/Auth test |
| Recovery khi mất storage, đổi máy | GI-018 | BLOCKED, cần quy tắc xác minh quyền sở hữu |
| Nâng cấp anonymous thành account mới | GI-019 | BLOCKED, cần API/Auth conversion và reconcile |
| Link account đã có, tranh chấp ownership | GI-020 | BLOCKED, cần business approval và test concurrent merge |

## Design contract cần đạt trước khi bật Anonymous Sign-In

Ánh xạ ổn định `auth.users.id` sang principal AIRREST; proof-of-possession booking trước khi binding; check tenant và resource trên tất cả API. Anonymous và permanent cùng DB role `authenticated`, nên phải kiểm tra `is_anonymous` và quyền sở hữu. Chặn account linking dựa duy nhất email/số điện thoại chưa xác minh. Khi conversion cần giữ lịch sử unread/read, dedupe, rollback và thu hồi quyền session cũ.

**Quyết định sản phẩm chưa chốt:** recovery sang thiết bị mới, guest retention/abuse budget, rate limit/CAPTCHA, chính sách conversion/link. **P0-01 OPEN.**

Evidence [results.json](../../../research/notification-poc/evidence/results.json) và [ADR-001](../23_ADR-001_GUEST_IDENTITY.md).
