# AIRREST-AUTH-GOOGLE-001 — Architecture & design

Ngày rà soát: 12/12/2026. Phạm vi: khách hàng AIRREST trên web.

## Phase 01 — Architecture audit

| Thành phần | Kiến trúc hiện có và tác động |
|---|---|
| Authentication | Backend xác thực tài khoản nội bộ và hành khách bằng JWT AIRREST; khách vãng lai có luồng riêng. Supabase Auth bổ sung nguồn xác minh danh tính Google. |
| Authorization | authenticate xác minh JWT và resolveAuth đọc quyền từ DB; requirePassenger bảo vệ /me; denyPassenger và requirePermission chặn khách ở cổng quản trị. |
| Database | accounts chứa hồ sơ hành khách, username, password_hash, contact_email, type, status và role_ids; bookings.account_id có thể null. Migration 031 tạo unique index cho contact_email chuẩn hóa chữ thường. |
| RLS | Kiểm tra metadata PostgreSQL trực tiếp ngày 12/12: accounts, bookings, roles chưa bật RLS. Bảng passenger_oauth_identities đã bật RLS. Cả hai vai trò anon/authenticated không có quyền SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES hoặc TRIGGER trên bốn bảng được kiểm tra. |
| Session | JWT AIRREST có thời hạn mặc định 1h, cơ chế xử lý 401 hiện có được giữ lại. Supabase session lưu trong sessionStorage, PKCE. |
| Legacy | Cổng đăng nhập nội bộ, luồng mật khẩu hành khách và guest booking tiếp tục dùng API hiện tại. |

Rủi ro tồn tại: các bảng legacy dựa trên quyền PostgreSQL và lớp API. Kiểm tra tổng hợp trực tiếp toàn bộ bảng thường và bảng partition trong public: 54 bảng, 1 bật RLS, 0 bảng cấp bất kỳ quyền SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES hoặc TRIGGER cho anon, 0 cho authenticated. Kiểm tra chưa bao gồm quyền cấp cột, view, function/RPC và schema khác. Cần rà soát các phạm vi này nếu mở Data API. PostgreSQL TLS hiện tại không xác minh CA (pg.ts), là khoản nợ bảo mật của hệ thống hiện có.

## Phase 02 — Design

```mermaid
sequenceDiagram
  actor P as Passenger
  participant W as AIRREST web
  participant S as Supabase Auth
  participant G as Google
  participant A as AIRREST API
  participant D as PostgreSQL
  P->>W: Tiếp tục với Google
  W->>S: signInWithOAuth (PKCE)
  S->>G: OAuth consent
  G-->>S: Authorization result
  S-->>W: /auth/callback?code=...
  W->>S: exchangeCodeForSession
  W->>A: POST /auth/passenger/google
  A->>S: GET /auth/v1/user
  A->>D: Lookup identity / transactional insert
  alt Existing email without mapping
    A-->>W: GOOGLE_LINK_REQUIRED
    P->>W: AIRREST username and password
    W->>A: POST /auth/passenger/google/link
    A->>D: Verify and link existing passenger
  end
  A-->>W: AIRREST passenger JWT
  W->>A: Claim pending guest bookings
  W-->>P: /tai-khoan
```

- Identity mapping: provider + Supabase user UUID là khóa chính, unique account_id + provider, FK accounts. Khóa giao dịch theo danh tính và unique constraint ngăn trùng mapping.
- Email Google phải xác minh qua Supabase, có identity Google và email tương ứng. Trùng email yêu cầu xác minh mật khẩu AIRREST của hành khách đang ACTIVE. Tài khoản mới có type PASSENGER, role_ids rỗng và mật khẩu ngẫu nhiên.
- Guest booking: giữ code/phone đang lưu trên trình duyệt; claim chỉ cập nhật booking chưa có chủ sở hữu và khớp cả hai giá trị. Claim thất bại giữ dữ liệu để thử lại. Mức chứng minh sở hữu kế thừa cơ chế tra cứu guest hiện có; chưa kiểm thử chuyển đổi toàn bộ dữ liệu thực tế.
- Logout/401 gọi Supabase signOut và dùng cơ chế xóa session AIRREST. Callback xóa authorization code khỏi history.

## Phase 03 — Implementation map

Backend: migration 037, services/passengers/googleAuth.service.ts, api/modules/passengers/passengers.router.ts, api/openapi.ts, config/env.ts, lib/logger.ts.

Frontend: lib/googleAuth.js, screens/Login.jsx, screens/GoogleCallback.jsx, main.jsx, data/user.js, state/store.jsx.

## Phase 04 — Security review

Đã rà soát server-side verification, hạn chế role, uniqueness, khóa giao dịch, revalidation khi linking, rate limit, ownership guard, RLS và redaction của token. Unit tests sử dụng mock Supabase/DB; chúng chưa chứng minh hành vi của Google thật, session revocation hoặc concurrent writes trên DB thật. Việc nghiệm thu security phụ thuộc test E2E và cấu hình thực tế.
