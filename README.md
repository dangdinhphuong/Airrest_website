# Airrest
Monorepo (npm workspaces). Tài liệu nghiệp vụ & thiết kế: [docs/](docs/).


```
Airrest_website/
├── docs/                    SRS, BA, thiết kế dữ liệu (Mongo gốc + Postgres), UX, báo cáo (BTHQUAN, reports, figma)
├── apps/
│   ├── web/                 React + Vite, gọi API backend qua VITE_API_BASE_URL (apps/web/.env)
│   └── mobile/              React Native / Expo — chưa làm
├── packages/                mã TS nguồn dùng chung (không cần build; import bằng @airrest/<tên>)
│   ├── shared-types/        kiểu/enum dùng chung (BookingStatus, PaymentStatus...)
│   ├── validation/          zod schema (đặt phòng, tra cứu...)
│   ├── business-logic/      quy tắc thuần: tồn phòng (sweep-line), phí dịch vụ
│   ├── utils/               hàm tiện ích thuần (chuẩn hóa SĐT VN)
│   └── api-client/          client gọi API (fetch, lỗi chuẩn hóa ApiError, Idempotency-Key); không đọc env
├── backend/                 xem backend/README.md
│   ├── api/                 Express: app, server, middleware, router, Socket.io
│   ├── services/            nghiệp vụ: bookings, payments (SePay), audit, authz, cấu hình
│   ├── database/            Postgres/Supabase: pool + transaction, migrations SQL, types, seed
│   ├── config/  lib/        env/quyền/vai trò · tiện ích hạ tầng (jwt, crypto, sepay...)
│   └── tests/
├── docker-compose.yml       api + web (+ Postgres local qua profile `local`)
└── package.json             workspaces: apps/*, packages/*, backend
```

Quy tắc phụ thuộc: `packages/*` không import từ `backend` hay `apps`; `api → services → database`, `services` không import `api`.

## Cấu hình domain backend (BẮT BUỘC)

Giao diện không có địa chỉ backend trong mã. Đặt trong `apps/web/.env` (mẫu: `apps/web/.env.example`):

```
VITE_API_BASE_URL=http://localhost:3000   # production: https://<airrest-api>.onrender.com
```

- Thiếu hoặc sai URL: giao diện hiện màn "Chưa cấu hình địa chỉ máy chủ" thay vì chạy mù. Đổi giá trị thì khởi động lại dev server; khi triển khai phải build lại (Vite nhúng biến lúc build). Render: khai báo `VITE_API_BASE_URL` ở dịch vụ `airrest-web` trong `render.yaml`.
- Backend phải cho phép origin của giao diện: `CORS_ORIGINS` trong `backend/.env` (dev: `http://localhost:5173` khi chạy `npm run dev:web`, `http://localhost:5174` khi chạy bằng Docker).
- SePay: `SEPAY_RETURN_URL` trỏ về `<origin giao diện>/payment/result` (giao diện đã có trang xử lý); `SEPAY_IPN_URL` là URL API công khai khai báo ở SePay.
- Phân quyền menu và nút theo `permissions` trả về từ `POST /api/v1/auth/login` (lib/access.js); máy chủ vẫn kiểm quyền ở mọi route.

## Chạy nhanh

```bash
npm install                      # một lần ở gốc cho cả monorepo
docker compose up -d             # api (3000) + web (5174); DATABASE_URL (Supabase) đặt trong backend/.env
                                 # DB local thay Supabase: docker compose --profile local up -d
npm run dev:api                  # hoặc chạy API trên máy host (cần backend/.env)
npm run dev:web                  # cần apps/web/.env (VITE_API_BASE_URL)
# Không có Supabase/Docker? Postgres nhúng (dữ liệu ở backend/.data/pg, đã .gitignore):
npm run dev:db                 # in ra DATABASE_URL; đặt vào backend/.env rồi: npm run db:seed
npm run typecheck && npm test    # npm run test:db: thêm test tích hợp (tự bật Postgres nhúng, không cần Docker)
```

## Chạy lại toàn bộ dự án bằng Docker trên Windows (PowerShell)

Lần đầu hoặc sau khi thay cấu hình, chạy tại thư mục gốc `E:\Airrest_website`:

```powershell
# 1. Cài Docker Desktop và bật Docker Engine
docker version

# 2. Cài phụ thuộc một lần cho monorepo
npm install

# 3. Kiểm tra các file môi trường
Copy-Item apps/web/.env.example apps/web/.env -ErrorAction SilentlyContinue
Copy-Item backend/.env.example backend/.env -ErrorAction SilentlyContinue
```

Khai báo tối thiểu trong `apps/web/.env`:

```dotenv
VITE_API_BASE_URL=http://localhost:3000
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
VITE_CHATBOT_ENABLED=true
```

Khai báo kết nối dữ liệu trong `backend/.env`. Dùng publishable key của Supabase cho web, không dùng `service_role` key:

```dotenv
DATABASE_URL=postgres://postgres.YOUR_PROJECT:YOUR_DATABASE_PASSWORD@aws-0-YOUR_REGION.pooler.supabase.com:5432/postgres
CORS_ORIGINS=http://localhost:5174,http://localhost:5173
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
```

Khởi động và cập nhật migration:

```powershell
# Khởi động API, web dev, AI local và Ollama
docker compose up -d api web ollama

# Áp dụng migration mới nhất
docker compose exec api sh -c "cd /app/backend && npx tsx database/scripts/migrate.ts"

# Khởi động lại web sau khi sửa apps/web/.env
docker compose restart web

# Xem tình trạng
docker compose ps
```

Địa chỉ sau khi khởi động:

- Giao diện Docker dev: http://localhost:5174
- Giao diện Docker production preview: http://localhost:5175 (chỉ sau khi chạy `docker compose up -d web-prod`)
- API: http://localhost:3000
- Kiểm tra API: http://localhost:3000/health
- Swagger: http://localhost:3000/docs

Kiểm tra nhanh bằng PowerShell:

```powershell
Invoke-RestMethod -Uri http://localhost:3000/health
Invoke-WebRequest -Uri http://localhost:5174 -UseBasicParsing
```

Chạy web/API trực tiếp trên máy thay vì Docker:

```powershell
npm run dev:api
npm run dev:web
```

Trong PowerShell, nếu máy chặn `npx.ps1`, dùng `npx.cmd` thay cho `npx`, hoặc chạy `npm.cmd`:

```powershell
npx.cmd e2e guide setup
npm.cmd run build:web
npm.cmd run typecheck
```

Lệnh vận hành Docker hữu ích:

```powershell
# Xem log API/web
docker compose logs -f api web

# Sau khi sửa code: khởi động lại web và API
docker compose restart web api

# Nếu sửa biến VITE_* trong apps/web/.env, tạo lại container web
docker compose up -d --force-recreate web

# Bật Cloudflare Tunnel nếu tunnel đang dừng
docker compose --profile tunnel up -d cloudflared

# Xem trạng thái và log tunnel
docker compose ps
docker compose logs -f web cloudflared

# Dừng dự án
docker compose down

# Dừng và xóa cả volume database local
docker compose down -v

# Chạy lại sau thay Dockerfile hoặc dependency
docker compose up -d --build api web ollama
```
