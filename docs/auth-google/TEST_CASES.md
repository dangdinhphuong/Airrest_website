# AIRREST-AUTH-GOOGLE-001 — Test cases

| ID | Kịch bản | Trạng thái 12/12/2026 |
|---|---|---|
| GA-TC-01 | Nút Google trên login/register desktop/mobile | PASS: UI smoke 4/4 lượt này |
| GA-TC-02 | Trang đăng nhập nhân sự không có nút Google | PASS: UI smoke lượt này |
| GA-TC-03 | Bấm nút Google, PKCE và redirect | PASS: 2/2 e2e chuyển tới `accounts.google.com` trên localhost/production; PKCE được kiểm thử unit |
| GA-TC-04 | Google mới tạo hồ sơ PASSENGER và JWT | PASS với mock/DB cô lập; OAuth thật chưa kiểm chứng |
| GA-TC-05 | Đăng nhập lại cùng Google dùng hồ sơ cũ | PASS với mock/DB cô lập; OAuth thật chưa kiểm chứng |
| GA-TC-06 | Email tồn tại yêu cầu liên kết | PASS với mock/DB cô lập; OAuth thật chưa kiểm chứng |
| GA-TC-07 | Mật khẩu liên kết sai/account khóa bị từ chối | PASS với mock/DB cô lập |
| GA-TC-08 | Liên kết đúng mật khẩu giữ account ID | PASS với mock/DB cô lập; OAuth thật chưa kiểm chứng |
| GA-TC-09 | Hủy consent | PASS callback mô phỏng lượt này; consent thật chưa kiểm chứng |
| GA-TC-10 | Thiếu code hoặc code hết hạn | PASS UI/unit; code thật hết hạn chưa kiểm chứng |
| GA-TC-11 | Token hết hạn/identity chưa xác minh bị từ chối | PASS unit; token giả live trả 401 trên 2 origin |
| GA-TC-12 | Logout xóa phiên AIRREST và Supabase | PASS unit; phiên thật chưa kiểm chứng |
| GA-TC-13 | Claim guest booking hợp lệ | PASS với DB cô lập; OAuth thật chưa kiểm chứng |
| GA-TC-14 | Claim booking sai chủ sở hữu | PASS với DB cô lập |
| GA-TC-15 | Google passenger bị chặn ở admin/hotel API | PASS với DB cô lập; token Google thật chưa kiểm chứng |
| GA-TC-16 | Đăng nhập đồng thời không tạo trùng | PASS với DB cô lập, 3 exchange đồng thời |
| GA-TC-17 | Legacy username/password | PASS 13/13 lượt trước |
| GA-TC-18 | Thiếu cấu hình báo lỗi rõ ràng | PASS unit; runtime hiện đã cấu hình |
| GA-TC-19 | OAuth trên thiết bị mobile vật lý | CHƯA KIỂM CHỨNG |
| GA-TC-20 | Quyền truy cập trực tiếp từ Supabase anon/authenticated | Metadata grants/RLS đã kiểm tra; Data API với key thật chưa kiểm chứng |

Unit và integration dùng Supabase mock không thay thế đăng nhập Google thật. Bài e2e mới nằm ở `tests/google-oauth.e2e.ts`; kết quả lần lượt 1/1 localhost và 1/1 production. Các kiểm thử ghi dữ liệu dùng PostgreSQL nhúng cô lập.
