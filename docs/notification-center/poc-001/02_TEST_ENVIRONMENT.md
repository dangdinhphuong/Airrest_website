# 02 — Isolated Test Environment

## Phạm vi triển khai

- **Tên container:** `airrest_notification_poc001_db`. **Image:** `postgres:16-alpine` đã cache. **Label:** `airrest.poc=AIRREST-NOTIFICATION-POC-001`.
- **Database:** `airrest_notification_poc001`; schema `poc001`. **Mạng:** Docker `none`. Không có published port, external API endpoint hoặc mount volume production.
- **Auth DB:** tài khoản quản trị giả lập, local trust qua Unix socket bên trong container không có mạng. Không truyền hay ghi credentials AIRREST.
- **Fixtures:** Guest A/B, registered A/B, partner A/B, admin, hai tenant và booking giả, notification theo principal. Mọi ID trong schema POC là synthetic.
- **Runner:** Node.js điều khiển `docker exec psql`. Các thao tác trên DB chỉ được thực hiện sau guard container name, label, network, image, port bindings, database name, DB user và PostgreSQL major version.

**Cảnh báo rerun:** `db/001_schema.sql` có `DROP SCHEMA IF EXISTS poc001 CASCADE`; runner chỉ thực hiện trong database POC đã được guard. Rerun xóa và tái tạo dữ liệu tổng hợp của POC.

## Cách tái lập

```powershell
cd E:\Airrest_website
node --check research/notification-poc/scripts/run.mjs
node research/notification-poc/scripts/run.mjs
```

Lệnh ghi [results.json](../../../research/notification-poc/evidence/results.json), [sanitized-runtime.log](../../../research/notification-poc/evidence/sanitized-runtime.log), [database-evidence.json](../../../research/notification-poc/evidence/database-evidence.json) và [environment-manifest.json](../../../research/notification-poc/evidence/environment-manifest.json). Không dùng `docker compose up`, `npm install` hay Docker pull.

Cleanup tùy chọn sau khi kiểm toán:

```powershell
powershell -File research/notification-poc/scripts/cleanup.ps1
```

Script cleanup có guard đúng container name và label, kiểm tra network `none`. Đánh giá file trước khi dọn để bảo toàn evidence.

## Trust boundary

Các test RLS chạy dưới `SET LOCAL ROLE poc001_client` và `request.jwt.claim.*` giả lập. Các claim được runner cung cấp, **không qua Supabase Auth/JWT verifier**. Role này bị hạn chế `SELECT`, `UPDATE(read_at)`, không có quyền `INSERT` inbox/outbox. Các policy bật RLS và FORCE RLS trên bảng mẫu.

**Không suy luận** rằng session GUC an toàn khi client có quyền SQL, hoặc rằng RLS đã được bật trên các bảng AIRREST hiện hữu. [Mô hình SQL](../../../research/notification-poc/db/001_schema.sql) chỉ kiểm chứng logic policy trong bối cảnh giả định.
