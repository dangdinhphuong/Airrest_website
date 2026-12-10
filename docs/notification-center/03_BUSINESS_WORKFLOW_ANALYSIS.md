# Business Workflow Analysis

## Supabase-backed transaction boundaries — design addition

For each selected transition, identify the exact service method and all state writes. A notification-mandatory transition must persist its immutable event and outbox record using the **same PostgreSQL client and transaction** as its business update. `backend/database/pg.ts` exposes `withTransaction(async tx => ...)`. `afterCommit` only triggers ephemeral side effects and is insufficient for durable event storage. A separate Supabase RPC/HTTP enqueue after COMMIT is also non-atomic. Record domain revision, actor, entity scope, idempotency key and correlation ID while withholding PII. Parallel retries must not turn repeated booking/payment/refund transitions into duplicate notifications. Detailed failure cases and Option B queue boundary are in [ADR-002](24_ADR-002_OUTBOX_VS_QUEUES.md). **Per-transition transaction inventory is pending P0-02 sign-off**.
*Dấu chứng cứ* — VERIFIED là hành vi có đường code trực tiếp. PROPOSED là thiết kế cần phê duyệt. UNKNOWN chưa đủ bằng chứng runtime. Các đường dẫn dưới đây tương đối từ repository root `E:/Airrest_website`. Báo cáo khảo sát tĩnh tại 2026-12-09. Không có truy vấn dữ liệu production hoặc benchmark.

| Module | Entity | Trạng thái hợp lệ từ schema | Notification candidate | Evidence |
|---|---|---|---|---|
| Booking | bookings | PENDING_PAYMENT,PENDING,CONFIRMED,CHECKED_IN,CHECKED_OUT,CANCELLED,REJECTED,EXPIRED,NO_SHOW | E01–E06 | backend/database/migrations/001_init.sql; backend/services/bookings/decisions.ts |
| Payments/Refunds | payments/refunds | Payment INITIATED,PENDING,SUCCEEDED,FAILED,EXPIRED; Refund PENDING,PROCESSING,REFUNDED,MANUAL_REQUIRED | E06–E09 | backend/services/payments/payments.service.ts |
| Change requests | change_requests | PENDING,APPROVED,REJECTED | E10–E11 | backend/database/migrations/005_change_requests.sql |
| Support | support_tickets | OPEN,IN_PROGRESS,RESOLVED; messages | E12–E13 | backend/database/migrations/006_support.sql |
| Shuttle | shuttle_trips | OFFERED,ACCEPTED,EN_ROUTE,ARRIVED,ONBOARD,DROPPED_OFF,CANCELLED,REJECTED,NEEDS_EXTERNAL | E14–E16,E29 | backend/database/migrations/014_shuttle_trips.sql |
| Delay | delay_room_offers | PENDING,CONFIRMED,REJECTED,EXPIRED,CANCELLED; extension NONE,PROPOSED,REQUESTED,ACCEPTED,REJECTED | E17–E20 | backend/database/migrations/017_airport_delay.sql; 025_delay_time_change.sql |
| Flight | flights | ONTIME,DELAYED,CANCELLED | E27 | backend/database/migrations/008_flights.sql |
| Hotel/Business approval | hotels/businesses | Hotel DRAFT,PENDING_APPROVAL,ACTIVE,SUSPENDED,HIDDEN_DEBT; Business PENDING_APPROVAL,ACTIVE,REJECTED,SUSPENDED | E21–E23 | backend/database/migrations/001_init.sql; 030_businesses.sql |
| Settlement | payer_statements/hotel_payouts | Payer DRAFT,SENT,DISPUTED,LOCKED; payout DRAFT,LOCKED,PAID | E24–E25 | backend/database/migrations/024_settlements.sql |
| Account/Staff | accounts/roles | INVITED,ACTIVE,LOCKED; hotel staff role membership | E26,E28 | backend/database/migrations/001_init.sql; 033_account_hotels.sql |


## Điểm phát sinh và ngoại lệ
- **Booking:** tạo pending không đồng nghĩa khách đã thanh toán. Emit sau commit khi chuyển trạng thái. Nếu quyết định booking bị 409 invalid transition hoặc transaction rollback thì không phát. Khi đổi/hủy booking phải invalidate reminder tương ứng.
- **Payment/Refund:** webhook có retry và callback trùng. Rule gửi theo state transition thành công; tránh thông báo 2 lần cho cùng provider event. Refund MANUAL_REQUIRED cần người có quyền finance và xử lý SLA đã phê duyệt.
- **Support/Change requests:** tạo yêu cầu có idempotency, phản hồi và approve/reject. Không bắn thông báo trên POST lặp hoặc dự thảo. Ticket anonymous cần kênh xác minh quyền người hỏi.
- **Transport:** trip assigned/reassigned phải kiểm tra driver hiện hành; người cũ không được xem detail mới. NEEDS_EXTERNAL phải vào hotel phụ trách và người vận hành được phân công.
- **Delay/Payer:** offer CONFIRMED/REJECTED, extension REQUESTED, alert đỏ; payer station scope không được mở rộng sang toàn đơn vị nếu user chỉ phụ trách station.
- **Account/Hotel:** báo thay đổi quyền, duyệt đối tác và trạng thái hotel. Không phát notification chứa tài khoản ngân hàng đầy đủ.
- **AI chatbot:** đã có `/chat`, nhưng trong phạm vi audit không xác nhận có state transition bắt buộc gửi thông báo; mặc định không tạo notification từ nội dung chat.
- **Các thao tác CRUD phòng/giá, catalog, flight search:** đánh giá có hoặc không có business impact. Không tự động gửi mọi update khi chưa có trigger cụ thể.

## Exception matrix
| Tình huống | Kết quả mong đợi (PROPOSED) |
|---|---|
| Rejection / cancellation | Thông báo đích xác bên chịu tác động, đóng action cũ, deep link tới entity mới |
| Timeout / expiration | Hủy pending reminder chưa giao, emit event terminal nếu ảnh hưởng quyền lợi |
| Retry webhook / duplicate HTTP | Idempotency theo business transition id, fanout per recipient tối đa một bản |
| Concurrent update | Dựa revision/commit sequence, ordering theo occurred_at + cursor |
| Reassignment | Revoke recipient cũ, tạo recipient mới, không đọc detail khi mất quyền |
| Rollback | Không có event, không có notification |
| Actor mất permission | 403/404 trên detail, notification trước đó revoke/anonymize |
| SLA chưa xác định | Không đặt thời hạn giả tạo, chuyển Q ở 19_OPEN_QUESTIONS |


## Actor-to-Actor Interaction — PROPOSED
```mermaid
flowchart LR
  Guest["Guest/Passenger"] -->|booking/change/support| API["AIRREST API"]
  Hotel["Hotel owner/staff"] -->|approve/dispatch| API
  Driver["Driver"] -->|trip status| API
  Payer["Payer staff"] -->|delay batch| API
  Admin["OPS/Support/Finance/Sysadmin"] -->|case/finance/access| API
  API --> Event["Business transition committed"]
  Event --> Resolver["Recipient resolver"]
  Resolver --> Guest
  Resolver --> Hotel
  Resolver --> Driver
  Resolver --> Payer
  Resolver --> Admin
```
