# 05 — Guest Session Lifecycle

**Verdict: BLOCKED** trên provider thực tế. `GI-017..020` đều BLOCKED; `GI-011` (expiry/revoke) và `GI-016` (JWT trust) cũng chưa thực thi ở Supabase Auth.

## Ma trận vòng đời

| Hành vi | Tình trạng | Tiêu chí kiểm chứng trong staging |
|---|---|---|
| Reload trang, đóng/mở browser, nhiều tab | Chưa thực thi | Vẫn chỉ truy cập đúng inbox khi session còn hợp lệ, không duplicate read receipt |
| Token refresh / hết hạn | Chưa thực thi | JWT mới hợp lệ và claim refresh đúng, token cũ bị từ chối theo revocation policy |
| Logout, xóa cookie/local storage, incognito | Chưa thực thi | Không lộ thông báo sau logout; quy tắc khôi phục danh tính được xác định |
| Chuyển thiết bị | Chưa thực thi | Cần step-up chứng minh quyền sở hữu booking/ticket, không tự động chuyển session |
| Anonymous → permanent mới | Chưa thực thi | Giữ ownership/read state, fresh claim sau conversion, transaction không tạo duplicate |
| Anonymous → account đang tồn tại | Chưa thực thi | Xác minh hai principal, quyết định merge, concurrency + rollback + audit |
| Guest đa booking | Chưa thực thi | Bind độc lập từng booking; không được dùng booking code trần để chiếm quyền |
| Revocation sau đổi quyền | Chưa thực thi | API chặn truy vấn mới, topic realtime reauthorize trong thời gian được phê duyệt |

## Ranh giới mô hình

AIRREST hiện có account JWT ngắn hạn và guest JWT giới hạn booking, cấp sau luồng chứng minh booking. Test claim GUC trong PostgreSQL không tạo session, refresh token, lưu trình duyệt hay Auth user. Tất cả thao tác trên là yêu cầu cần triển khai/kiểm thử trên hệ thống được cấp phép.

## Quyết định nghiệp vụ phải phê duyệt

1. Khi mất thiết bị/storage, guest có thể khôi phục bằng yếu tố nào và quy trình xác minh là gì.
2. Chấp nhận hay từ chối merge khi guest đăng nhập account đã tồn tại, cùng với chính sách tài sản booking, notification và read status.
3. Thời hạn lưu anonymous account/guest inbox, sign-out, xóa dữ liệu, giới hạn abuse/CAPTCHA.
4. Thời gian tối đa cho thu hồi quyền và hiệu lực JWT khi role/ownership thay đổi.

**Gate B chưa đạt**, do không có kết quả thực nghiệm hoặc business contract được duyệt cho vòng đời phiên.

Xem [Guest design](../22_GUEST_IDENTITY_DESIGN.md), [ADR-001](../23_ADR-001_GUEST_IDENTITY.md) và [test outcomes](../../../research/notification-poc/evidence/results.json).
