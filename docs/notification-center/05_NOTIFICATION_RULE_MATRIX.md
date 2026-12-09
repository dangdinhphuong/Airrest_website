# Notification Rule Matrix

## Supabase-first eligibility and recipient isolation

All 47 rule IDs and their paired template/recipient mappings remain in force as **PROPOSED**. Each rule resolves a server-verified AIRREST recipient principal before persistence. Guests require a verified `guest_principal_id -> booking_id/ticket_id` binding and rechecked access. Staff require current account status, hotel/payer/station scope and assignment. Historical role snapshots or notification preferences cannot grant business access. A Supabase `authenticated` role is never enough to infer recipient eligibility, because anonymous Auth users share that role. Administrative queue/audit events stay server-only. The exact rule output must survive retry and multi-consumer processing without duplicate recipient rows. [Resolver](07_RECIPIENT_RESOLUTION.md) · [ADR-005](27_ADR-005_RLS_ISOLATION.md).
*Dấu chứng cứ* — VERIFIED là hành vi có đường code trực tiếp. PROPOSED là thiết kế cần phê duyệt. UNKNOWN chưa đủ bằng chứng runtime. Các đường dẫn dưới đây tương đối từ repository root `E:/Airrest_website`. Báo cáo khảo sát tĩnh tại 2026-12-09. Không có truy vấn dữ liệu production hoặc benchmark.

Các dòng là **đặc tả PROPOSED** của recipient/rule tương lai. Những event có đường phát hotel hiện tại được đánh dấu VERIFIED riêng ở tài liệu 04, nơi đó chỉ xác minh hành vi cụ thể trong code. Với mọi rule, điều kiện chung là event đã commit, có transition ID và entity thuộc scope; không gửi khi rollback, duplicate, người nhận không còn ACTIVE/quyền truy cập bị thu hồi. Với A00 phải kiểm guest token + booking binding theo policy chưa chốt. Channel MVP `IN_APP` (đề xuất), gửi ngay sau commit trừ nhắc checkin. Retry theo outbox, hết hạn theo trạng thái entity và retention được phê duyệt.

| Rule ID | Event | Recipient | Resolver | Điều kiện nghiệp vụ/định danh | Priority | Channel | When | Template | Deep link (route draft) | Status |
|---|---|---|---|---|---|---|---|---|---|---|
| N-R-001 | N-E-01 | A04/A05/A06 nhân viên đủ quyền theo hotel | RR-HOTEL-PERM | account_hotels/hotel claim khớp, permission loại sự kiện hợp lệ | HIGH | IN_APP | after commit | N-T-001 | /hotel?notification={notificationId} | PROPOSED |
| N-R-002 | N-E-01 | A03 Chủ khách sạn | RR-HOTEL-OWNER | owner_account_id và hotel thuộc phạm vi hiện hành | HIGH | IN_APP | after commit | N-T-002 | /hotel?notification={notificationId} | PROPOSED |
| N-R-003 | N-E-02 | A01 Hành khách có tài khoản | RR-ACCOUNT-OWNER | account_id sở hữu entity, account ACTIVE | HIGH | IN_APP | after commit | N-T-003 | /tai-khoan?notification={notificationId} | PROPOSED |
| N-R-004 | N-E-02 | A00 Khách không tài khoản / guest booking | RR-GUEST-BOOKING | guest token còn hạn và khớp booking/ticket | HIGH | IN_APP | after commit | N-T-004 | /tra-cuu?notification={notificationId} | PROPOSED |
| N-R-005 | N-E-02 | A04/A05/A06 nhân viên đủ quyền theo hotel | RR-HOTEL-PERM | account_hotels/hotel claim khớp, permission loại sự kiện hợp lệ | HIGH | IN_APP | after commit | N-T-005 | /hotel?notification={notificationId} | PROPOSED |
| N-R-006 | N-E-03 | A01 Hành khách có tài khoản | RR-ACCOUNT-OWNER | account_id sở hữu entity, account ACTIVE | HIGH | IN_APP | after commit | N-T-006 | /tai-khoan?notification={notificationId} | PROPOSED |
| N-R-007 | N-E-03 | A00 Khách không tài khoản / guest booking | RR-GUEST-BOOKING | guest token còn hạn và khớp booking/ticket | HIGH | IN_APP | after commit | N-T-007 | /tra-cuu?notification={notificationId} | PROPOSED |
| N-R-008 | N-E-03 | A04/A05/A06 nhân viên đủ quyền theo hotel | RR-HOTEL-PERM | account_hotels/hotel claim khớp, permission loại sự kiện hợp lệ | HIGH | IN_APP | after commit | N-T-008 | /hotel?notification={notificationId} | PROPOSED |
| N-R-009 | N-E-04 | A03 Chủ khách sạn | RR-HOTEL-OWNER | owner_account_id và hotel thuộc phạm vi hiện hành | HIGH | IN_APP | after commit | N-T-009 | /hotel?notification={notificationId} | PROPOSED |
| N-R-010 | N-E-04 | A04/A05/A06 nhân viên đủ quyền theo hotel | RR-HOTEL-PERM | account_hotels/hotel claim khớp, permission loại sự kiện hợp lệ | HIGH | IN_APP | after commit | N-T-010 | /hotel?notification={notificationId} | PROPOSED |
| N-R-011 | N-E-05 | A04/A05/A06 nhân viên đủ quyền theo hotel | RR-HOTEL-PERM | account_hotels/hotel claim khớp, permission loại sự kiện hợp lệ | HIGH | IN_APP | 2h before check-in | N-T-011 | /hotel?notification={notificationId} | PROPOSED |
| N-R-012 | N-E-06 | A01 Hành khách có tài khoản | RR-ACCOUNT-OWNER | account_id sở hữu entity, account ACTIVE | HIGH | IN_APP | after commit | N-T-012 | /tai-khoan?notification={notificationId} | PROPOSED |
| N-R-013 | N-E-06 | A03 Chủ khách sạn | RR-HOTEL-OWNER | owner_account_id và hotel thuộc phạm vi hiện hành | HIGH | IN_APP | after commit | N-T-013 | /hotel?notification={notificationId} | PROPOSED |
| N-R-014 | N-E-07 | A01 Hành khách có tài khoản | RR-ACCOUNT-OWNER | account_id sở hữu entity, account ACTIVE | HIGH | IN_APP | after commit | N-T-014 | /tai-khoan?notification={notificationId} | PROPOSED |
| N-R-015 | N-E-08 | A11 Nhân viên tài chính hệ thống | RR-FINANCE-PERM | FINANCE có quyền quản lý refund/settlement | CRITICAL | IN_APP | after commit | N-T-015 | /admin?notification={notificationId} | PROPOSED |
| N-R-016 | N-E-08 | A10 Nhân viên hỗ trợ hệ thống | RR-TICKET-ASSIGNEE | staff được giao ticket hoặc SUPPORT_HANDLE với policy phân phối | CRITICAL | IN_APP | after commit | N-T-016 | /admin?notification={notificationId} | PROPOSED |
| N-R-017 | N-E-09 | A01 Hành khách có tài khoản | RR-ACCOUNT-OWNER | account_id sở hữu entity, account ACTIVE | NORMAL | IN_APP | after commit | N-T-017 | /tai-khoan?notification={notificationId} | PROPOSED |
| N-R-018 | N-E-10 | A04/A05/A06 nhân viên đủ quyền theo hotel | RR-HOTEL-PERM | account_hotels/hotel claim khớp, permission loại sự kiện hợp lệ | HIGH | IN_APP | after commit | N-T-018 | /hotel?notification={notificationId} | PROPOSED |
| N-R-019 | N-E-11 | A01 Hành khách có tài khoản | RR-ACCOUNT-OWNER | account_id sở hữu entity, account ACTIVE | HIGH | IN_APP | after commit | N-T-019 | /tai-khoan?notification={notificationId} | PROPOSED |
| N-R-020 | N-E-11 | A00 Khách không tài khoản / guest booking | RR-GUEST-BOOKING | guest token còn hạn và khớp booking/ticket | HIGH | IN_APP | after commit | N-T-020 | /tra-cuu?notification={notificationId} | PROPOSED |
| N-R-021 | N-E-12 | A10 Nhân viên hỗ trợ hệ thống | RR-TICKET-ASSIGNEE | staff được giao ticket hoặc SUPPORT_HANDLE với policy phân phối | HIGH | IN_APP | after commit | N-T-021 | /admin?notification={notificationId} | PROPOSED |
| N-R-022 | N-E-13 | A01 Hành khách có tài khoản | RR-ACCOUNT-OWNER | account_id sở hữu entity, account ACTIVE | NORMAL | IN_APP | after commit | N-T-022 | /tai-khoan?notification={notificationId} | PROPOSED |
| N-R-023 | N-E-13 | A00 Khách không tài khoản / guest booking | RR-GUEST-BOOKING | guest token còn hạn và khớp booking/ticket | NORMAL | IN_APP | after commit | N-T-023 | /tra-cuu?notification={notificationId} | PROPOSED |
| N-R-024 | N-E-14 | A04/A05/A06 nhân viên đủ quyền theo hotel | RR-HOTEL-PERM | account_hotels/hotel claim khớp, permission loại sự kiện hợp lệ | CRITICAL | IN_APP | after commit | N-T-024 | /hotel?notification={notificationId} | PROPOSED |
| N-R-025 | N-E-14 | A09 Nhân viên điều phối hệ thống | RR-ADMIN-PERM | permission ADMIN_ALERTS/SHUTTLE_HANDLE và phạm vi nghiệp vụ | CRITICAL | IN_APP | after commit | N-T-025 | /admin?notification={notificationId} | PROPOSED |
| N-R-026 | N-E-15 | A07 Tài xế khách sạn | RR-ASSIGNED-DRIVER | trips.driver_account_id bằng recipient account | HIGH | IN_APP | after commit | N-T-026 | /driver?notification={notificationId} | PROPOSED |
| N-R-027 | N-E-15 | A04/A05/A06 nhân viên đủ quyền theo hotel | RR-HOTEL-PERM | account_hotels/hotel claim khớp, permission loại sự kiện hợp lệ | HIGH | IN_APP | after commit | N-T-027 | /hotel?notification={notificationId} | PROPOSED |
| N-R-028 | N-E-16 | A01 Hành khách có tài khoản | RR-ACCOUNT-OWNER | account_id sở hữu entity, account ACTIVE | HIGH | IN_APP | after commit | N-T-028 | /tai-khoan?notification={notificationId} | PROPOSED |
| N-R-029 | N-E-16 | A00 Khách không tài khoản / guest booking | RR-GUEST-BOOKING | guest token còn hạn và khớp booking/ticket | HIGH | IN_APP | after commit | N-T-029 | /tra-cuu?notification={notificationId} | PROPOSED |
| N-R-030 | N-E-17 | A04/A05/A06 nhân viên đủ quyền theo hotel | RR-HOTEL-PERM | account_hotels/hotel claim khớp, permission loại sự kiện hợp lệ | HIGH | IN_APP | after commit | N-T-030 | /hotel?notification={notificationId} | PROPOSED |
| N-R-031 | N-E-18 | A08 Nhân viên đơn vị chi trả / quầy | RR-PAYER-STATION | payer_id khớp và station_id khớp nếu có | HIGH | IN_APP | after commit | N-T-031 | /payer?notification={notificationId} | PROPOSED |
| N-R-032 | N-E-19 | A08 Nhân viên đơn vị chi trả / quầy | RR-PAYER-STATION | payer_id khớp và station_id khớp nếu có | CRITICAL | IN_APP | after commit | N-T-032 | /payer?notification={notificationId} | PROPOSED |
| N-R-033 | N-E-19 | A09 Nhân viên điều phối hệ thống | RR-ADMIN-PERM | permission ADMIN_ALERTS/SHUTTLE_HANDLE và phạm vi nghiệp vụ | CRITICAL | IN_APP | after commit | N-T-033 | /admin?notification={notificationId} | PROPOSED |
| N-R-034 | N-E-20 | A04/A05/A06 nhân viên đủ quyền theo hotel | RR-HOTEL-PERM | account_hotels/hotel claim khớp, permission loại sự kiện hợp lệ | HIGH | IN_APP | after commit | N-T-034 | /hotel?notification={notificationId} | PROPOSED |
| N-R-035 | N-E-21 | A12 Quản trị hệ thống | RR-SYSADMIN | SYSADMIN có quyền với entity; event nhạy cảm được kiểm tra lại | HIGH | IN_APP | after commit | N-T-035 | /admin?notification={notificationId} | PROPOSED |
| N-R-036 | N-E-22 | A02 Chủ doanh nghiệp nhiều khách sạn | RR-BUSINESS-OWNER | business_id sở hữu entity và business ACTIVE | HIGH | IN_APP | after commit | N-T-036 | /hotel?notification={notificationId} | PROPOSED |
| N-R-037 | N-E-22 | A03 Chủ khách sạn | RR-HOTEL-OWNER | owner_account_id và hotel thuộc phạm vi hiện hành | HIGH | IN_APP | after commit | N-T-037 | /hotel?notification={notificationId} | PROPOSED |
| N-R-038 | N-E-23 | A02 Chủ doanh nghiệp nhiều khách sạn | RR-BUSINESS-OWNER | business_id sở hữu entity và business ACTIVE | HIGH | IN_APP | after commit | N-T-038 | /hotel?notification={notificationId} | PROPOSED |
| N-R-039 | N-E-24 | A11 Nhân viên tài chính hệ thống | RR-FINANCE-PERM | FINANCE có quyền quản lý refund/settlement | HIGH | IN_APP | after commit | N-T-039 | /admin?notification={notificationId} | PROPOSED |
| N-R-040 | N-E-24 | A08 Nhân viên đơn vị chi trả / quầy | RR-PAYER-STATION | payer_id khớp và station_id khớp nếu có | HIGH | IN_APP | after commit | N-T-040 | /payer?notification={notificationId} | PROPOSED |
| N-R-041 | N-E-25 | A02 Chủ doanh nghiệp nhiều khách sạn | RR-BUSINESS-OWNER | business_id sở hữu entity và business ACTIVE | NORMAL | IN_APP | after commit | N-T-041 | /hotel?notification={notificationId} | PROPOSED |
| N-R-042 | N-E-25 | A03 Chủ khách sạn | RR-HOTEL-OWNER | owner_account_id và hotel thuộc phạm vi hiện hành | NORMAL | IN_APP | after commit | N-T-042 | /hotel?notification={notificationId} | PROPOSED |
| N-R-043 | N-E-26 | A12 Quản trị hệ thống | RR-SYSADMIN | SYSADMIN có quyền với entity; event nhạy cảm được kiểm tra lại | CRITICAL | IN_APP | after commit | N-T-043 | /admin?notification={notificationId} | PROPOSED |
| N-R-044 | N-E-27 | A08 Nhân viên đơn vị chi trả / quầy | RR-PAYER-STATION | payer_id khớp và station_id khớp nếu có | HIGH | IN_APP | after commit | N-T-044 | /payer?notification={notificationId} | PROPOSED |
| N-R-045 | N-E-27 | A09 Nhân viên điều phối hệ thống | RR-ADMIN-PERM | permission ADMIN_ALERTS/SHUTTLE_HANDLE và phạm vi nghiệp vụ | HIGH | IN_APP | after commit | N-T-045 | /admin?notification={notificationId} | PROPOSED |
| N-R-046 | N-E-28 | A06 Nhân viên KS vai trò tùy chỉnh | RR-HOTEL-ASSIGN | current assignment + permission hotel tương ứng | HIGH | IN_APP | after commit | N-T-046 | /hotel?notification={notificationId} | PROPOSED |
| N-R-047 | N-E-29 | A07 Tài xế khách sạn | RR-ASSIGNED-DRIVER | trips.driver_account_id bằng recipient account | HIGH | IN_APP | after commit | N-T-047 | /driver?notification={notificationId} | PROPOSED |


## Chính sách rule

**Mức độ xác minh:** các rule `N-R-xxx` định nghĩa recipient cá nhân, điều kiện và action của thiết kế tương lai. Mã nguồn khách sạn hiện tại đã có loại thông báo và ma trận quyền *theo role*, lưu `role_ids` snapshot. Việc fanout đến đúng từng account/actor theo các hàng dưới đây và deep link đến entity chưa được kiểm chứng. Do đó từng rule được gắn `PROPOSED`; tag `VERIFIED` của event gốc ở tài liệu 04 chỉ chứng minh đường phát liên quan đã tồn tại.

- **Link target:** `?notification={notificationId}` là placeholder định danh bản ghi inbox, không phải ID rule. API `action.routeRef` + `entityId` sẽ resolve qua route registry, kiểm quyền hiện hành trước khi mở chi tiết. Các prefix portal `/hotel`, `/admin`, `/payer`, `/driver`, `/tai-khoan`, `/tra-cuu` đều cần đối chiếu route thực tế khi implementation.
- **Scope:** hotel_id, business_id, payer_id/station_id, booking_id, assigned_driver_id hoặc ticket ownership tùy resolver. Account ở trạng thái `INVITED/LOCKED` hoặc entity không còn quyền được loại khỏi recipient.
- **Không gửi:** tiếp nhận idempotency key trùng, form tạm, event chưa commit, recipient tự gây sự kiện mà không có nhu cầu confirmation, trạng thái bị thay thế. Nếu cần self-confirmation, đưa vào quyết định từng event.
- **Dedupe:** `event_type + business_entity_id + transition_revision + recipient_account_id + template_version`; không dùng `event_type + booking_code` cho các lần chuyển hợp lệ khác nhau.
- **Retry:** lỗi xử lý retry backoff, giới hạn và dead-letter/ops alert từ policy đã được chốt. Socket emit có thể best-effort vì persisted REST là source of truth.
- **TTL/reminder:** E05 ngừng khi không còn CONFIRMED, E17 ngừng sau offer terminal, E29 ngừng sau trip terminal/reassigned. SLA các case khác xem Q ở tài liệu 19.
- **Deep links:** path trong ma trận là **route draft**, phải map sang route thật khi triển khai; mọi đường dẫn bắt buộc ủy quyền lại.
- **Đối tượng nhiều role:** dedupe theo account+event, ưu tiên personalized assignment; chỉ phân phối fanout theo quyền khi thực sự cần nhóm trực ca.

## Reminder & escalation decision matrix — PROPOSED

Các mốc chưa có chính sách nghiệp vụ phải giữ `TBD` đến khi Q-P1-08 được giải quyết. `N-E-05` là kiểm tra 2 giờ trước `stay_from` đã tìm thấy trong code, chưa suy ra SLA cho các tình huống khác.

| Workflow | Trigger time | Recipient | SLA | Repeat / max attempts | Escalation recipient | Stop / cancellation | Timezone / business hours |
|---|---|---|---|---|---|---|---|
| Check-in soon (`N-E-05`) | `stay_from` trong 2h tới | A04 hoặc staff có quyền `BOOKING_CHECKIN` | Existing 2h sweep, không suy ra SLA | Dedupe once per booking; retry worker TBD | TBD | Booking không CONFIRMED, CHECKED_IN, CANCELLED, NO_SHOW | Theo timestamp `stay_from`; timezone hiển thị TBD |
| Pending booking decision (`N-E-01`) | Sau khi PENDING được commit | A05 hoặc staff có `BOOKING_DECIDE` | TBD | TBD | Hotel owner/shift lead TBD | CONFIRMED/REJECTED/CANCELLED/EXPIRED | Hotel timezone & business hours TBD |
| Support ticket open (`N-E-12`) | Ticket OPEN chưa được xử lý | A10 assignee hoặc queue được phân quyền | TBD | TBD | Support supervisor TBD | IN_PROGRESS/RESOLVED, reassigned | Support operating hours TBD |
| Payment failed (`N-E-07`) | Payment FAILED sau callback authoritative | A01, guest nếu được chấp thuận policy | TBD | TBD | Finance/support TBD | Payment SUCCEEDED, EXPIRED hoặc booking terminal | Payment provider clock UTC; display locale TBD |
| Refund manual (`N-E-08`) | Refund MANUAL_REQUIRED | A11 finance assignee | TBD | TBD | Finance lead TBD | REFUNDED, policy-approved rejection/closure | Finance business hours TBD |
| Shuttle needs external (`N-E-14`) | Trip NEEDS_EXTERNAL | A05 và OPS được giao | TBD | TBD | Dispatch lead TBD | Trip reassigned/ACCEPTED/CANCELLED/completed | Service location timezone TBD |
| Delay offer pending (`N-E-17`) | Offer PENDING | Hotel assignee | TBD | TBD | Duty manager TBD | CONFIRMED/REJECTED/EXPIRED/CANCELLED | Flight/timezone and shift TBD |
| Settlement dispute (`N-E-24`) | DISPUTED | A11 + payer station permitted | TBD | TBD | Finance lead TBD | LOCKED/settled or resolved dispute | Finance business hours TBD |

Khi scheduler chạy, đánh giá lại current assignee, state và scope trước mỗi lần gửi hoặc escalated fanout. Lịch sử lần gửi và stop reason phải kiểm chứng bằng `N-TC-REM-01/02`.
