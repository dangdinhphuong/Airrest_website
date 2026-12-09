# Current System Audit

## Supabase-first discovery update (2026-12-09)

The current database adapter in `backend/database/pg.ts` is PostgreSQL `pg` with transaction callbacks, not the Supabase SDK. `backend/README.md` explicitly documents separate application JWT/Socket.IO and unenabled RLS in its intended deployment. The 35 repo migrations define 50 tables and no `CREATE POLICY`, `CREATE FUNCTION`, `CREATE TRIGGER`, `CREATE EXTENSION` or `pgmq`/`pg_cron` integration. These repository observations are **not** proof of the hosted database's live permissions/extensions. `docker-compose.yml` describes an online Supabase connection but the active endpoint/plan were not independently confirmed. All production subscription/quotas remain UNKNOWN.

Current notification scope is hotel roles and per-account read receipts. Passenger history is synthesized separately. `backend/services/notifications.ts` catches notification write errors and emits process-local Socket.IO signals, so atomic notification publication is missing. The existing email outbox worker proves a reusable implementation pattern, without implying notification event atomicity. [Discovery details](21_SUPABASE_DISCOVERY.md), [ADR-002](24_ADR-002_OUTBOX_VS_QUEUES.md), [ADR-005](27_ADR-005_RLS_ISOLATION.md).
*Dấu chứng cứ* — VERIFIED là hành vi có đường code trực tiếp. PROPOSED là thiết kế cần phê duyệt. UNKNOWN chưa đủ bằng chứng runtime. Các đường dẫn dưới đây tương đối từ repository root `E:/Airrest_website`. Báo cáo khảo sát tĩnh tại 2026-12-09. Không có truy vấn dữ liệu production hoặc benchmark.

## Thực thể và kiến trúc đã kiểm
| Mặt cắt | Quan sát và bằng chứng | Hạn chế |
|---|---|---|
| Repository | Git branch main, workspace E:/Airrest_website, nhiều thay đổi có trước task | Không chọn source-of-truth bằng cách bỏ qua working tree |
| Frontend | React, apps/web/src/App.jsx; Hotel NotificationBell.jsx | Bell chỉ mount ở hotel có hotelId, chưa dùng chung mọi portal |
| Backend | Express TypeScript, backend/api/modules/index.ts | API v1 chia theo actor |
| Data | PostgreSQL; migrations/001_init.sql, 035_notifications.sql | 2 nguồn dữ liệu notification khác nhau |
| Identity | backend/services/authz.ts; role/permission account + hotel claim, cache 30s | Thay quyền có độ trễ cache |
| Tenant | business_id, account_hotels, payer_id, payer_station_id | Multihotel cần resolution account+scope |
| Hotel notifications | backend/services/notifications.ts; 8 types, role_ids snapshot, reads per account | Không có cá nhân recipient, cursor, delivery audit |
| Passenger notifications | backend/services/passengers/extras.ts; status_history 60d, notif_seen_at | Mark-all theo timestamp, account only, UX tự mark-all |
| Realtime | backend/api/realtime/socket.ts; server joins rooms; bookingFeed, delayFeed, shuttleFeed | Bus EventEmitter chỉ cùng process, không có replay |
| Email | backend/services/email/outbox.ts + migrations/020_email_outbox.sql | Có queue email riêng, chưa tích hợp notification ledger |
| Infra | docker-compose.yml định nghĩa api/web/web-prod/ollama/cloudflared | Trạng thái chạy thực tế UNKNOWN; không kết nối service |
| Docs | docs/MVP.md; docs/srs/{SRS,RTM,OPEN_QUESTIONS,RESEARCH_AND_GAP_ANALYSIS}.md | Một số actor trong docs draft chưa kiểm bằng code |


## Phân tích lỗ hổng P0–P2
- **P0:** `notify()` bắt lỗi rồi ghi log, nghiệp vụ vẫn thành công. Tồn tại khoảng trống commit → persist notification, event khi process crash sẽ mất.
- **P1:** `bookingFeed.ts` dùng khóa `type:code`, dễ loại nhầm transition lặp hợp lệ (cần transition ID).
- **P1:** `role_ids` snapshot khi tạo, nhưng danh sách đọc dựa roleIds của token/current user. Cần chính sách người nhận tại thời điểm event và quyền truy cập tại thời điểm đọc.
- **P1:** `notification_settings` hiện cho phép override theo `role_id + type`; biểu thức `override ?? role.permissions.includes(required_perm)` có thể bật notification cho role không có permission mặc định. Quy tắc mới yêu cầu authorization hiện hành khi mở entity, cần thống nhất khác biệt giữa *quyền nhận tin* và *quyền thao tác* (Q-P1-14).
- **P1:** `roomsFor` cấp hotelNotify ở cấp toàn khách sạn và sự kiện `notify:new` không có PII. REST vẫn phải verify recipient; current list dựa overlap role.
- **P1:** `apps/web/src/screens/user/AccountExtras.jsx` auto mark-as-read khi mở panel, có thể che mất thông tin chưa xem.
- **P2:** max list hotel=100, passenger=50, thiếu keyset pagination, unread count không tối ưu khi lớn.
- **P2:** in-process sweeps limit=500, interval một phút. Cần kiểm chứng volume để tránh starvation.

## API đang có
- `GET /api/v1/hotel/notifications?limit&unreadOnly`, `POST /api/v1/hotel/notifications/read-all`, `POST /api/v1/hotel/notifications/:id/read`.
- `GET/PUT /api/v1/hotel/notification-settings` có permission `HOTEL_ROLE_MANAGE`.
- `GET /api/v1/me/notifications`, `POST /api/v1/me/notifications/read`.
- Không quan sát được trung tâm thông báo chung cho Admin, Driver, Payer.

## System Context — PROPOSED
```mermaid
flowchart LR
  Actors["Guest / Passenger / Hotel roles / Driver / Payer / Admin"] --> Web["AIRREST Web / PWA"]
  Web --> API["Express API v1 + AuthZ"]
  API --> PG[(PostgreSQL)]
  API --> Socket["Socket.IO rooms"]
  Socket --> Web
  API --> Mail["Email Outbox hiện có"]
  API --> AI["Local Ollama / chatbot"]
  Tunnel["Cloudflare Tunnel"] --> Web
```
Cấu trúc deployment được đọc từ cấu hình, không phải xác nhận service đang hoạt động.
