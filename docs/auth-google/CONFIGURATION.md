# Google OAuth — cấu hình AIRREST

## Supabase

Trong Supabase Dashboard → Connect / API Keys, lấy Project URL và publishable key (hoặc legacy anon key). Bật Google provider và cấu hình Client ID, Client Secret trong Supabase. Google Cloud OAuth authorized redirect URI phải là URL callback Supabase hiển thị, dạng `https://<project-ref>.supabase.co/auth/v1/callback`.

Trong Supabase Authentication → URL Configuration, thêm Redirect URLs:

- `https://airrest.dpdns.org/auth/callback`
- `http://localhost:5174/auth/callback`
- `http://127.0.0.1:5174/auth/callback` nếu kiểm thử qua IP loopback.

## Runtime

`apps/web/.env`:

```dotenv
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<publishable-or-legacy-anon-key>
```

`backend/.env`:

```dotenv
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_PUBLISHABLE_KEY=<publishable-or-legacy-anon-key>
```

Frontend và backend vẫn chấp nhận tên cũ `VITE_SUPABASE_ANON_KEY` và `SUPABASE_ANON_KEY` để tương thích. Nếu đặt cả hai, publishable key được ưu tiên. Chỉ dùng public/publishable hoặc anon key ở frontend; không đặt Google Client Secret, service_role hoặc secret key tại đây. Không commit các file `.env`.

Sau khi sửa env, nạp lại API bằng `docker compose up -d --no-deps --force-recreate api` và nạp lại Vite bằng `docker compose restart web web-prod`. Đợi `/openapi.json`, localhost và production trả HTTP 200 trước khi thử đăng nhập. Không cần seed hoặc reset dữ liệu.

## Trạng thái kiểm tra 12/12/2026

Public URL/key đã được thiết lập ở frontend và backend local. Endpoint `/auth/v1/settings` trả HTTP 200 và cho biết Google provider bật. Nút Google chuyển đến `accounts.google.com` trên localhost và production. API ở cả hai origin từ chối token giả bằng `401 INVALID_GOOGLE_SESSION`, chứng tỏ runtime đã nạp cấu hình Supabase. Chưa có tài khoản Google thật để xác nhận consent, callback và JWT AIRREST; Redirect URLs trong dashboard cũng chưa được kiểm tra trực tiếp.
