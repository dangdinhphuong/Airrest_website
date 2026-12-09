# Notification Event Catalog

## Supabase-first event production contract

Existing 29 candidate events remain the selected business catalog. Each event needs `entity_type + entity_id + committed_transition_revision + event_type` as a stable unique identity, rather than only `type:bookingCode`. Persist event and outbox in the same PostgreSQL transaction as the state change. The worker creates per-recipient inbox rows idempotently; notification Realtime is emitted after persistence and only prompts REST refetch. If Option B `pgmq` is selected, its `send` must occur in that identical transaction. The event catalog **does not claim any currently unimplemented events have reached runtime**. [ADR-002](24_ADR-002_OUTBOX_VS_QUEUES.md), [ADR-003](25_ADR-003_REALTIME.md).
*Dấu chứng cứ* — VERIFIED là hành vi có đường code trực tiếp. PROPOSED là thiết kế cần phê duyệt. UNKNOWN chưa đủ bằng chứng runtime. Các đường dẫn dưới đây tương đối từ repository root `E:/Airrest_website`. Báo cáo khảo sát tĩnh tại 2026-12-09. Không có truy vấn dữ liệu production hoặc benchmark.

**Quy ước:** `N-E-xx` là mã event *đề xuất*. Event có tag VERIFIED nghĩa là có cơ chế notification/realtime liên quan, chưa đồng nghĩa tất cả recipient được triển khai. Chỉ emit sau commit và có stable transition/correlation ID.

| Event ID | Event name | Module | Trigger / trạng thái trước → sau | Source actor | Category | Priority | Evidence | Status |
|---|---|---|---|---|---|---|---|---|
| N-E-01 | booking.pending | Booking | PENDING_PAYMENT/created → PENDING | Guest/Passenger | Booking | HIGH | backend/api/realtime/bookingFeed.ts | VERIFIED |
| N-E-02 | booking.confirmed | Booking | PENDING → CONFIRMED hoặc tạo mới đã confirmed | Hotel/Payment | Booking | HIGH | backend/api/realtime/bookingFeed.ts; backend/database/migrations/001_init.sql | PROPOSED |
| N-E-03 | booking.cancelled | Booking | any cancellable → CANCELLED | Guest/Staff/System | Booking | HIGH | backend/api/realtime/bookingFeed.ts | VERIFIED |
| N-E-04 | booking.no_show | Booking | CONFIRMED → NO_SHOW | Hotel | Booking | HIGH | backend/api/realtime/bookingFeed.ts | VERIFIED |
| N-E-05 | booking.checkin_soon | Booking | CONFIRMED; stay_from within 2h | Scheduler | Reminder | HIGH | backend/services/notifications.ts | VERIFIED |
| N-E-06 | payment.succeeded | Payment | INITIATED/PENDING → SUCCEEDED | Payment callback | Payment | HIGH | backend/api/realtime/bookingFeed.ts; backend/services/payments/payments.service.ts | VERIFIED |
| N-E-07 | payment.failed | Payment | INITIATED/PENDING → FAILED | Payment callback | Payment | HIGH | backend/database/migrations/001_init.sql | PROPOSED |
| N-E-08 | refund.manual_required | Refund | PENDING/PROCESSING → MANUAL_REQUIRED | Finance workflow | Refund | CRITICAL | backend/database/migrations/001_init.sql; backend/api/modules/admin/payments.router.ts | PROPOSED |
| N-E-09 | refund.refunded | Refund | PROCESSING → REFUNDED | Finance workflow | Refund | NORMAL | backend/database/migrations/001_init.sql | PROPOSED |
| N-E-10 | change.requested | Change Request | created → PENDING | Guest/Passenger | Booking | HIGH | backend/api/modules/changeRequests/changeRequests.router.ts; backend/database/migrations/005_change_requests.sql | PROPOSED |
| N-E-11 | change.decided | Change Request | PENDING → APPROVED/REJECTED | Hotel | Booking | HIGH | backend/api/modules/changeRequests/changeRequests.router.ts | PROPOSED |
| N-E-12 | support.opened | Support | created → OPEN | Guest/Passenger | Support | HIGH | backend/api/modules/support/support.router.ts; backend/database/migrations/006_support.sql | PROPOSED |
| N-E-13 | support.replied | Support | OPEN/IN_PROGRESS → new reply | Support | Support | NORMAL | backend/api/modules/admin/support.router.ts | PROPOSED |
| N-E-14 | shuttle.external_needed | Shuttle | trip → NEEDS_EXTERNAL | Dispatcher | Transport | CRITICAL | backend/api/realtime/shuttleFeed.ts | VERIFIED |
| N-E-15 | shuttle.reassigned | Shuttle | trip assignment changes | Dispatcher/Driver | Transport | HIGH | backend/api/realtime/shuttleFeed.ts | VERIFIED |
| N-E-16 | shuttle.arrived | Shuttle | EN_ROUTE → ARRIVED | Driver | Transport | HIGH | backend/database/migrations/014_shuttle_trips.sql; backend/api/realtime/shuttleFeed.ts | PROPOSED |
| N-E-17 | delay.offer_created | Delay | delay_room_offers → PENDING | Payer system | Flight | HIGH | backend/api/realtime/delayFeed.ts; backend/database/migrations/017_airport_delay.sql | PROPOSED |
| N-E-18 | delay.offer_decided | Delay | PENDING → CONFIRMED/REJECTED | Hotel | Flight | HIGH | backend/api/modules/hotelDelay/hotelDelay.router.ts | PROPOSED |
| N-E-19 | delay.alert | Delay | payer alert published | Payer system | Flight | CRITICAL | backend/api/realtime/delayFeed.ts | PROPOSED |
| N-E-20 | delay.extension_requested | Delay | NONE/PROPOSED → REQUESTED | Payer staff | Flight | HIGH | backend/api/modules/delayTimeChange/delayTimeChange.router.ts | PROPOSED |
| N-E-21 | hotel.submitted | Hotel | DRAFT → PENDING_APPROVAL | Business owner | Partner | HIGH | backend/api/modules/business/business.router.ts | PROPOSED |
| N-E-22 | hotel.approval_updated | Hotel | PENDING_APPROVAL → ACTIVE/REJECTED | System Admin | Partner | HIGH | backend/api/modules/admin/hotels.router.ts | PROPOSED |
| N-E-23 | business.approval_updated | Business | PENDING_APPROVAL → ACTIVE/REJECTED | System Admin | Partner | HIGH | backend/api/modules/admin/businesses.router.ts | PROPOSED |
| N-E-24 | settlement.disputed | Settlement | SENT → DISPUTED | Payer staff | Finance | HIGH | backend/database/migrations/024_settlements.sql | PROPOSED |
| N-E-25 | payout.paid | Settlement | LOCKED → PAID | Finance | Finance | NORMAL | backend/database/migrations/024_settlements.sql | PROPOSED |
| N-E-26 | account.locked | Account | ACTIVE → LOCKED | System Admin | Security | CRITICAL | backend/database/migrations/001_init.sql; backend/api/modules/admin/accounts.router.ts | PROPOSED |
| N-E-27 | flight.changed | Flight | ONTIME/DELAYED → DELAYED/CANCELLED | Ops/Payer API | Flight | HIGH | backend/database/migrations/008_flights.sql; backend/api/modules/admin/flights.router.ts | PROPOSED |
| N-E-28 | staff.role_changed | Access | role assignment changed | Owner/Manager | Account | HIGH | backend/api/modules/hotelStaff/hotelStaff.router.ts | PROPOSED |
| N-E-29 | shuttle.assigned | Shuttle | OFFERED → assignment to driver | Dispatcher | Transport | HIGH | backend/services/shuttle/dispatch.ts; backend/database/migrations/014_shuttle_trips.sql | PROPOSED |


## Phân loại và giá trị nghiệp vụ
- **LOW** tham khảo, **NORMAL** cập nhật kết quả, **HIGH** tác vụ ảnh hưởng khách, **CRITICAL** đứt gãy dịch vụ, xử lý tài chính hoặc bảo mật. Các nhãn trong catalog là *đề xuất*.
- **Action Required** E01,E08,E10,E12,E14,E17,E19,E20,E21,E24,E29. **Reminder** E05. **Warning** E07,E26,E27. **Confirmation/Info** nhóm còn lại. Read state độc lập completion state.
- Không chọn trigger các thao tác xem danh sách, retry idempotent không có transition, thay đổi form chưa lưu hoặc update ảnh/giá tạm thời. Đầu vào từ chatbot chưa có audit tác vụ cần notification.

## State transition coverage
Các state enum được kiểm từ schema, nhưng **transition graph đầy đủ ở service không thể suy ra chỉ từ enum**. Mọi cạnh trong cột Trigger cần đối chiếu guard tương ứng khi chuyển sang implementation. Các chỗ dùng dấu `/` là tập phương án, không khẳng định mọi cạnh đều hợp lệ.

### Nguồn event
- **VERIFIED current:** bookingFeed → hotel notify, shuttleFeed → hotel notify, checkin scheduler → hotel notify; delayFeed là realtime alert nhưng chưa phải persisted notification.
- **PROPOSED:** adapter transaction event cho refund, finance, support, approval, driver/payer và passenger để giữ đồng nhất.

## Notification Event Flow — PROPOSED
```mermaid
flowchart LR
  Command["Domain command / callback"] --> Tx["DB transaction + state guard"]
  Tx -->|COMMIT| Outbox["Persistent event outbox"]
  Tx -->|ROLLBACK| Stop["No notification"]
  Outbox --> Worker["Idempotent dispatcher"]
  Worker --> Rule["Event catalog + rule evaluation"]
  Rule --> Resolver["Per-recipient permission & scope"]
  Resolver --> Row["Notification + recipient rows"]
  Row --> Socket["Socket.IO signal"]
  Row --> REST["REST query / replay"]
```
