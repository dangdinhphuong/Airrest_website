# Recipient Resolution — AuthZ & Assignment Policy

## Supabase-first identity resolver extension

**P0-01 OPEN.** Existing resolver `RR-GUEST-BOOKING` describes short-lived booking JWT lookup. Durable notification recipients require a stable `guest_principal_id`, explicit verification-to-`booking_id` or `ticket_id` grant, expiry/revocation, and recovery proof. If Supabase Anonymous Sign-In is chosen later, map `auth.users.id` to that principal after reviewing *every* live `authenticated` policy and app JWT compatibility. A lost anonymous browser session is not automatically recoverable from another device. Existing `accounts.id` remains canonical for A01–A12. On list, count, detail, read, sync and action, verify principal, association and current domain scope. Current role-based eligibility and preference override must never bypass access permission. [Detailed contract](22_GUEST_IDENTITY_DESIGN.md) · [ADR-001](23_ADR-001_GUEST_IDENTITY.md) · [ADR-005](27_ADR-005_RLS_ISOLATION.md).
*Dấu chứng cứ* — VERIFIED là hành vi có đường code trực tiếp. PROPOSED là thiết kế cần phê duyệt. UNKNOWN chưa đủ bằng chứng runtime. Các đường dẫn dưới đây tương đối từ repository root `E:/Airrest_website`. Báo cáo khảo sát tĩnh tại 2026-12-09. Không có truy vấn dữ liệu production hoặc benchmark.

## Resolver registry
| Resolver | Target | Lookup và scope | Deny / revalidation |
|---|---|---|---|
| RR-HOTEL-PERM | A04/A05/A06 nhân sự khách sạn có permission hiện hành | account_hotels/hotel claim khớp, permission loại sự kiện hợp lệ; chỉ phân phối người đang được phân ca/nhận task nếu nghiệp vụ yêu cầu assignee | Check account ACTIVE, entity scope, permission lúc đọc/click |
| RR-HOTEL-OWNER | A03 Chủ khách sạn | owner_account_id và hotel thuộc phạm vi hiện hành | Check account ACTIVE, entity scope, permission lúc đọc/click |
| RR-ACCOUNT-OWNER | A01 Hành khách có tài khoản | account_id sở hữu entity, account ACTIVE | Check account ACTIVE, entity scope, permission lúc đọc/click |
| RR-GUEST-BOOKING | A00 Khách không tài khoản / guest booking | guest token còn hạn và khớp booking/ticket | Verify guest booking/ticket binding and token expiry at every read/click; guest has no account ACTIVE state |
| RR-FINANCE-PERM | A11 Nhân viên tài chính hệ thống | FINANCE có quyền quản lý refund/settlement | Check account ACTIVE, entity scope, permission lúc đọc/click |
| RR-TICKET-ASSIGNEE | A10 Nhân viên hỗ trợ hệ thống | staff được giao ticket hoặc SUPPORT_HANDLE với policy phân phối | Check account ACTIVE, entity scope, permission lúc đọc/click |
| RR-ADMIN-PERM | A09 Nhân viên điều phối hệ thống | permission ADMIN_ALERTS/SHUTTLE_HANDLE và phạm vi nghiệp vụ | Check account ACTIVE, entity scope, permission lúc đọc/click |
| RR-ASSIGNED-DRIVER | A07 Tài xế khách sạn | trips.driver_account_id bằng recipient account | Check account ACTIVE, entity scope, permission lúc đọc/click |
| RR-PAYER-STATION | A08 Nhân viên đơn vị chi trả / quầy | payer_id khớp và station_id khớp nếu có | Check account ACTIVE, entity scope, permission lúc đọc/click |
| RR-SYSADMIN | A12 Quản trị hệ thống | SYSADMIN có quyền với entity; event nhạy cảm được kiểm tra lại | Check account ACTIVE, entity scope, permission lúc đọc/click |
| RR-BUSINESS-OWNER | A02 Chủ doanh nghiệp nhiều khách sạn | business_id sở hữu entity và business ACTIVE | Check account ACTIVE, entity scope, permission lúc đọc/click |
| RR-HOTEL-ASSIGN | A06 Nhân viên KS vai trò tùy chỉnh | current assignment + permission hotel tương ứng | Check account ACTIVE, entity scope, permission lúc đọc/click |


## Luồng quyết định
```mermaid
flowchart TD
  E["Committed event + entity ID"] --> Scope["Load canonical business entity and scope"]
  Scope --> Candidates["Resolve owner, assignee, hotel roles, payer station"]
  Candidates --> Active{"Account ACTIVE & org ACTIVE?"}
  Active -->|No| Drop["Skip / revoke"]
  Active -->|Yes| Role{"Has permission + entity access?"}
  Role -->|No| Drop
  Role -->|Yes| Exact{"Specific assignment required?"}
  Exact -->|Yes| Assignee["Match current assignee"]
  Exact -->|No| Fanout["Authorized duty roster"]
  Assignee --> Dedup["Unique event + user"]
  Fanout --> Dedup
  Dedup --> Insert["Persist recipient"]
```

## Chính sách cụ thể
1. **User scope:** chỉ khóa theo `accounts.id`; A01 phải match `bookings.account_id`. Với guest A00 dùng bookingCode từ server-validated JWT, không dùng code truyền trực tiếp làm đủ xác thực.
2. **Hotel scope:** với A02 kiểm `hotels.business_id = auth.businessId`, với A03 kiểm ownership. A04–A06 kiểm `account_hotels` và permission ở hotel hiện hành. `role_ids` snapshot giữ provenance nhưng không là quyền đọc vĩnh viễn.
3. **Driver:** `shuttle_trips.driver_account_id` hoặc assignment hiện hành, không bắn cho toàn bộ DRIVER. Tái phân công cần revoke/freeze link của người cũ, thông báo mới cho người mới.
4. **Payer:** nếu `payer_station_id` có giá trị thì bắt buộc trùng station; cấp payer chỉ khi account được cấp quyền payer-wide.
5. **Support/Finance/Ops/Admin:** quyền chức năng là cần nhưng chưa đủ cho task nhạy cảm; lọc assignment/queue và entity scope trước khi hiển thị.
6. **Hết quyền:** deactivate account, unassign hotel, revoke role, chuyển station hoặc booking owner change → ngừng phân phối, cập nhật availability=REVOKED (đề xuất). GET detail/click luôn authorize bằng state hiện tại. Auth cache hiện có 30 giây, cần chiến lược invalidate chủ động.
7. **Multi-device:** cùng account một notification recipient, read_at đồng bộ theo DB. Không gửi dữ liệu PII qua socket.
8. **Self-notify:** chỉ khi event có confirmation rõ ràng, mặc định không phản hồi cho actor tự thay đổi bằng alert vô nghĩa.
9. **Khác ngôn ngữ:** resolve locale tại user/preference, render snapshot theo template/version; fallback vi-VN.

**Quyền nhận vs quyền hành động:** cơ chế hiện tại cho phép `notification_settings` override eligibility theo `role_id/type`, kể cả khi quyền nền tảng của role khác với mặc định type. Đặc tả `RR-HOTEL-PERM` yêu cầu kiểm current permission và task assignment ở thời điểm đọc/click; việc tiếp tục tôn trọng override để **nhận notification** trong inbox cần quyết định tại Q-P1-14. Không được coi role notification setting là quyền để xem booking, payment hoặc thao tác hành động.

**P0 cần chốt:** guest identity bền vững, notification cho ticket anonymous, quyền truy cập sau khi guest token hết hạn; chi tiết tại [19](19_OPEN_QUESTIONS.md).
