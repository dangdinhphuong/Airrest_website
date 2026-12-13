# AIRREST-AUTH-GOOGLE-001 — Báo cáo nghiệm thu

Ngày 12/12/2026 — **PARTIAL PASS**

## Kết quả hiện tại

| Hạng mục | Kết quả | Bằng chứng |
|---|---|---|
| Cấu hình frontend/backend local | PASS | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` đã có; không ghi giá trị key vào báo cáo. Mã nguồn vẫn hỗ trợ tên `ANON_KEY` cũ. |
| Google provider | PASS bước kiểm tra cấu hình | Supabase `/auth/v1/settings` trả HTTP 200, `external.google=true`. |
| Chuyển hướng OAuth thật | PASS 2/2 | Bài e2e bấm nút Google trên localhost và production đều đến `accounts.google.com`; chưa đăng nhập tài khoản Google. |
| API Google exchange | PASS kiểm tra âm tính 2/2 | Token giả bị từ chối `401 INVALID_GOOGLE_SESSION` ở localhost và production; không còn lỗi thiếu cấu hình. |
| Backend Google unit + integration | PASS 10/10 | 7 unit và 3 integration chạy lại; integration dùng PostgreSQL nhúng cô lập và Supabase mock. |
| Frontend focused tests | PASS 12/12 | 4 file liên quan đăng nhập và phiên Google chạy lại. |
| TypeScript backend | PASS | `npm run typecheck -w @airrest/backend`. |
| Production build | PASS | `npm run build -w @airrest/web`; vẫn có cảnh báo bundle trên 500 kB. |
| Legacy authentication | PASS 13/13 ở lượt kiểm thử trước | Chưa chạy lại trong lượt cấu hình này. |
| Frontend toàn bộ 36/36 | PASS 36/36 ở lượt kiểm thử trước | Chưa chạy lại toàn bộ trong lượt cấu hình này. |
| Browser UI smoke desktop/mobile giả lập | PASS 4/4 lượt này | [Kết quả JSON](evidence/browser-smoke.json) trên localhost và production. |
| Google consent, callback, JWT AIRREST, login lại | CHƯA KIỂM CHỨNG | Cần phiên đăng nhập Google thật để hoàn tất. |
| Mobile vật lý | CHƯA KIỂM CHỨNG | Chỉ có kiểm thử mobile giả lập ở lượt trước. |

Lượt trước đạt 63/63 ca đã thực thi. Lượt này xác minh thêm cấu hình và chuyển hướng OAuth ở hai origin; không cộng gộp các tập ca trùng nhau thành một tổng mới.

## Phạm vi còn thiếu

Người sở hữu tài khoản Google cần thực hiện consent trên ứng dụng để xác minh callback, tạo hoặc liên kết hồ sơ hành khách, nhận JWT AIRREST, đăng nhập lại, đăng xuất và quyền truy cập thực tế. Cần xác minh Redirect URLs trong Supabase Dashboard và thử trên thiết bị mobile vật lý. Không đánh dấu PASS cho các ca này khi chưa có bằng chứng.

Không reset hoặc seed lại dữ liệu khách sạn, đơn hàng production. Bài integration ghi dữ liệu chỉ chạy trên PostgreSQL nhúng cô lập. Việc khởi động lại API có áp migration schema `038_email_settings.sql`; không có thao tác xóa dữ liệu.
