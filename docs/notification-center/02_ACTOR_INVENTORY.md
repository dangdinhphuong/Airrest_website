# Actor Inventory & Authorization

## Supabase principal mapping — design addition

All 13 business personas and five existing account types retain their prior definitions. A00 guest remains an **application booking-lookup principal** today, never a verified Supabase Auth user. A01–A12 map through AIRREST accounts, permissions, business/hotel/payer/station assignments. Future `auth.users.id` for Supabase anonymous or permanent identities requires an explicit, verified link to canonical AIRREST `accounts.id` or a guest principal UUID. Do not use `authenticated` as an AIRREST business role. RLS/Realtime tenant rights depend on that mapping and on current resource authorization. New-device recovery and guest support-ticket binding remain P0. [Guest design](22_GUEST_IDENTITY_DESIGN.md) · [RLS ADR](27_ADR-005_RLS_ISOLATION.md).
*Dấu chứng cứ* — VERIFIED là hành vi có đường code trực tiếp. PROPOSED là thiết kế cần phê duyệt. UNKNOWN chưa đủ bằng chứng runtime. Các đường dẫn dưới đây tương đối từ repository root `E:/Airrest_website`. Báo cáo khảo sát tĩnh tại 2026-12-09. Không có truy vấn dữ liệu production hoặc benchmark.

**Đơn vị kiểm kê:** 13 persona/ngữ cảnh nghiệp vụ, với **5 account types**. Các persona có thể trùng một cá nhân (A02/A03) và không được suy diễn thành 13 role kỹ thuật. Admin subroles OPS/SUPPORT/FINANCE/SYSADMIN được tách theo quyền; custom hotel roles có thể biến động theo cơ sở.

| Actor ID | Persona | Role / phân loại | Data scope | Evidence | Status |
|---|---|---|---|---|---|
| A00 | Khách không tài khoản / guest booking | GUEST JWT bookingCode | Chỉ một booking do token ủy quyền | backend/api/realtime/socket.ts; backend/lib/jwt.ts | VERIFIED |
| A01 | Hành khách có tài khoản | PASSENGER | account_id và booking của chính mình | backend/services/passengers/extras.ts; backend/api/modules/passengers/passengers.router.ts | VERIFIED |
| A02 | Chủ doanh nghiệp nhiều khách sạn | HOTEL + business_id + is_owner | business_id và hotel thuộc doanh nghiệp | backend/api/modules/business/business.router.ts; backend/services/authz.ts | VERIFIED |
| A03 | Chủ khách sạn | hotel_owner | hotel_id được quyền sở hữu | backend/config/roles.ts; backend/database/migrations/001_init.sql | VERIFIED |
| A04 | Lễ tân khách sạn | hotel_receptionist | hotel_id + booking:read/checkin | backend/config/roles.ts | VERIFIED |
| A05 | Quản lý khách sạn | hotel_manager | hotel_id + booking:decide/shuttle:handle | backend/config/roles.ts | VERIFIED |
| A06 | Nhân viên KS vai trò tùy chỉnh | scope=HOTEL custom_* | account_hotels + permissions hiện hành | backend/services/notifications.ts; backend/database/migrations/033_account_hotels.sql | VERIFIED |
| A07 | Tài xế khách sạn | DRIVER / hotel_driver | driver account + chuyến được phân công | backend/config/roles.ts; backend/api/realtime/socket.ts | VERIFIED |
| A08 | Nhân viên đơn vị chi trả / quầy | PAYER / payer_staff | payer_id và payer_station_id nếu có | backend/config/roles.ts; backend/api/modules/payer/payer.router.ts | VERIFIED |
| A09 | Nhân viên điều phối hệ thống | ADMIN OPS | admin permissions, chỉ tác vụ được phân | backend/config/roles.ts | VERIFIED |
| A10 | Nhân viên hỗ trợ hệ thống | ADMIN SUPPORT | support:handle, ticket được phép xử lý | backend/config/roles.ts; backend/api/modules/admin/support.router.ts | VERIFIED |
| A11 | Nhân viên tài chính hệ thống | ADMIN FINANCE | admin:payment:manage, settlement được phép | backend/config/roles.ts; backend/api/modules/admin/payments.router.ts | VERIFIED |
| A12 | Quản trị hệ thống | ADMIN SYSADMIN | admin:account:manage và các permission được cấp | backend/config/roles.ts | VERIFIED |


## Quyền và trách nhiệm
- **A00 Guest** truy cập booking bằng booking token, còn support/change request có lookup riêng. Giới hạn TTL và liên kết inbox đề xuất cần quyết định.
- **A01 Passenger** quản lý booking thuộc account; đọc thông báo do mình tạo hoặc được gắn vào booking. Không thể đọc các booking của người khác.
- **A02 Business owner** thao tác nhiều khách sạn cùng `business_id`, duyệt doanh thu đa KS. **A03 Hotel owner** là persona ngữ cảnh của một khách sạn, đôi khi cùng account A02.
- **A04 Receptionist** check-in và xem booking. **A05 Manager** phê duyệt booking, yêu cầu, xử lý xe. **A06 Custom staff** chỉ nhận theo permission thực tế tại hotel hiện hành, cần phân công cụ thể cho việc cá nhân.
- **A07 Driver** xử lý chuyến được giao, không xem dữ liệu tài chính/phòng.
- **A08 Payer staff** quản lý lô khách delay với giới hạn payer + station. `payers.kind` gồm AIRLINE/GROUND_HANDLER/AIRPORT; đây là đặc tính đơn vị, không tạo role AIRLINE tùy tiện.
- **A09 OPS** theo dõi cảnh báo và điều phối. **A10 SUPPORT** xử lý ticket. **A11 FINANCE** xử lý hoàn tiền/đối soát. **A12 SYSADMIN** xử lý quản lý tài khoản/đối tác trong phạm vi permission.

## Hệ thống bên ngoài, không tính là human actor
- **X01** Cổng thanh toán/callback (payment workflow), danh tính nhà cung cấp hiện tại cần đối chiếu riêng.
- **X02** Client ingest flight bằng payer API key (`backend/api/modules/payer/payer.router.ts`).
- **X03** Email transport/outbox. **X04** Cloudflare Tunnel. **X05** chatbot/Ollama (không tự có quyền truy cập thông báo).
- **UNKNOWN:** tài khoản dịch vụ/robot, external auditor, airline độc lập với payer có thật trong runtime hay chưa. Không bổ sung vào mẫu số persona.

## Use Case Diagram — PROPOSED
```mermaid
flowchart LR
  Guest["A00 Guest"] --> Booking["Theo dõi booking"]
  Passenger["A01 Passenger"] --> Booking
  Hotel["A02-A06 Hotel roles"] --> HotelTasks["Xử lý booking / staff / offer"]
  Driver["A07 Driver"] --> Trip["Chuyến xe được giao"]
  Payer["A08 Payer"] --> Delay["Lô delay / đối soát"]
  Ops["A09 OPS"] --> Alerts["Điều phối / cảnh báo"]
  Support["A10 Support"] --> Tickets["Ticket"]
  Finance["A11 Finance"] --> Money["Refund / payout"]
  Admin["A12 Sysadmin"] --> AdminTasks["Tài khoản / đối tác"]
  Booking --> Center["Notification Center"]
  HotelTasks --> Center
  Trip --> Center
  Delay --> Center
  Alerts --> Center
  Tickets --> Center
  Money --> Center
  AdminTasks --> Center
```

Mọi thao tác trên deep link được authorize lại bằng API module gốc, không dùng Notification ID làm permission.
