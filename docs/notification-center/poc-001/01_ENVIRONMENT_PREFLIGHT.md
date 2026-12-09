# 01 — Technical Environment Preflight

**Thời điểm:** 2026-12-09. **Đối tượng:** workspace `E:/Airrest_website` và hệ thống Docker cục bộ.

| Hạng mục | Bằng chứng / trạng thái |
|---|---|
| Git | root `E:/Airrest_website`, nhánh `main`, HEAD `16f092c` tại preflight; 181 thay đổi đã tồn tại từ trước. Không reset hoặc stage các thay đổi này. |
| OS | Windows 11 Home, build 10.0.26300 |
| Máy | Intel Core i5-10400, RAM ~31.8 GiB, RAM trống lúc preflight ~16.5 GiB; ổ E còn ~300.5 GiB |
| Công cụ | Node.js 26.14, npm 11.21, Docker Engine/Client 29.10.1, Compose 5.8.1 |
| Image | `postgres:16-alpine` đã cache; không cần tải image |
| Supabase CLI | Không có trong PATH được kiểm tra |
| Python / psql host | Không có trong PATH được kiểm tra; `psql` chạy trong POC container |
| Container ứng dụng đang chạy | `airrest_website-web-prod-1`, `airrest_website-api-1`, `airrest_website-db-1`, `airrest_website-ollama-1`, `airrest_website-cloudflared-1` và container khác |
| POC DB | PostgreSQL 16 trong container và database tên riêng, cổng publish = 0, network `none` |

## Kết quả discovery source

Ứng dụng sử dụng `pg ^8.23.1` và `backend/database/pg.ts` (transaction `withTransaction` trên cùng DB client). Xác thực gồm JWT riêng do ứng dụng ký và guest booking-scoped JWT. Luồng Socket.IO hiện hữu là `backend/api/realtime/socket.ts`. Cơ chế email outbox hiện hữu ở `backend/services/email/outbox.ts` với lease và `SKIP LOCKED`.

Trong source được rà soát không có tích hợp `@supabase/supabase-js`, Supabase Auth hoặc Realtime hoạt động, và 35 migrations không khai báo RLS. **Supabase Cloud/Self-hosted của hệ thống triển khai, RLS thực tế, các extension, account plan và quyền DB production đều chưa được xác minh bằng runtime.** Chú thích trong Compose và chuỗi kết nối cấu hình không đủ để khẳng định nhà cung cấp DB.

Việc kết nối DB qua backend role cần audit thực tế vì table owner / BYPASSRLS có thể bỏ qua RLS. Không sử dụng credential, key, URI DB hay host nội bộ trong tài liệu POC.

## Tài liệu nguồn

[Supabase discovery](../21_SUPABASE_DISCOVERY.md) · [Current system audit](../01_CURRENT_SYSTEM_AUDIT.md) · [POC environment manifest](../../../research/notification-poc/evidence/environment-manifest.json).

**Hạn chế:** Các thông số RAM/disk và Git HEAD phản ánh preflight, không phải benchmark production hay trạng thái lưu trữ cố định.
