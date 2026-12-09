# Actor-to-Actor Notification Matrix

## Identity and transport qualification

The original actor/event mapping covers business intent, independent of transport. A00 requires booking/ticket verification and a durable principal before inbox delivery; current guest Socket.IO room access is a temporary lookup session. A01–A12 continue using application account IDs and live scope checks. Future Supabase anonymous UUIDs must be explicitly mapped, and `authenticated` alone is insufficient. For every actor, send only a safe invalidate ID/version on Socket.IO or an authorized Supabase private Broadcast topic; actual notification/detail/read access comes from the authenticated, scoped REST API. See [guest model](22_GUEST_IDENTITY_DESIGN.md) and [ADR-003](25_ADR-003_REALTIME.md).
*Dấu chứng cứ* — VERIFIED là hành vi có đường code trực tiếp. PROPOSED là thiết kế cần phê duyệt. UNKNOWN chưa đủ bằng chứng runtime. Các đường dẫn dưới đây tương đối từ repository root `E:/Airrest_website`. Báo cáo khảo sát tĩnh tại 2026-12-09. Không có truy vấn dữ liệu production hoặc benchmark.

| Actor | Vai trò gửi sự kiện (event IDs) | Vai trò nhận rule IDs | Scope | Ghi chú |
|---|---|---|---|---|
| A00 Khách không tài khoản / guest booking | N-E-01, N-E-03, N-E-10, N-E-12 | N-R-004, N-R-007, N-R-020, N-R-023, N-R-029 | Chỉ một booking do token ủy quyền | Bao phủ trong đặc tả |
| A01 Hành khách có tài khoản | N-E-01, N-E-10, N-E-12 | N-R-003, N-R-006, N-R-012, N-R-014, N-R-017, N-R-019, N-R-022, N-R-028 | account_id và booking của chính mình | Bao phủ trong đặc tả |
| A02 Chủ doanh nghiệp nhiều khách sạn | N-E-21 | N-R-036, N-R-038, N-R-041 | business_id và hotel thuộc doanh nghiệp | Bao phủ trong đặc tả |
| A03 Chủ khách sạn | N-E-04, N-E-11, N-E-18 | N-R-002, N-R-009, N-R-013, N-R-037, N-R-042 | hotel_id được quyền sở hữu | Bao phủ trong đặc tả |
| A04 Lễ tân khách sạn | N-E-02, N-E-04, N-E-11, N-E-18 | N-R-001, N-R-005, N-R-008, N-R-010, N-R-011, N-R-018, N-R-024, N-R-027, N-R-030, N-R-034 **(chỉ khi đủ quyền)** | hotel_id + permission nghiệp vụ hiện hành | Dynamic RBAC, không mặc định gửi cả 10 rule |
| A05 Quản lý khách sạn | N-E-02, N-E-04, N-E-11, N-E-18 | N-R-001, N-R-005, N-R-008, N-R-010, N-R-011, N-R-018, N-R-024, N-R-027, N-R-030, N-R-034 **(chỉ khi đủ quyền)** | hotel_id + permission/assignment hiện hành | Dynamic RBAC, không mặc định gửi cả 10 rule |
| A06 Nhân viên KS vai trò tùy chỉnh | N-E-02, N-E-04, N-E-11, N-E-18 | N-R-001, N-R-005, N-R-008, N-R-010, N-R-011, N-R-018, N-R-024, N-R-027, N-R-030, N-R-034 **(chỉ khi đủ quyền)**, N-R-046 | account_hotels + custom permissions hiện hành | Dynamic RBAC, event N-E-28 riêng về thay đổi vai trò |
| A07 Tài xế khách sạn | N-E-16 | N-R-026, N-R-047 | driver account + chuyến được phân công | Bao phủ trong đặc tả |
| A08 Nhân viên đơn vị chi trả / quầy | N-E-17, N-E-19, N-E-20, N-E-24, N-E-27 | N-R-031, N-R-032, N-R-040, N-R-044 | payer_id và payer_station_id nếu có | Bao phủ trong đặc tả |
| A09 Nhân viên điều phối hệ thống | N-E-27 | N-R-025, N-R-033, N-R-045 | admin permissions, chỉ tác vụ được phân | Bao phủ trong đặc tả |
| A10 Nhân viên hỗ trợ hệ thống | N-E-13 | N-R-016, N-R-021 | support:handle, ticket được phép xử lý | Bao phủ trong đặc tả |
| A11 Nhân viên tài chính hệ thống | N-E-25 | N-R-015, N-R-039 | admin:payment:manage, settlement được phép | Bao phủ trong đặc tả |
| A12 Quản trị hệ thống | N-E-22, N-E-23, N-E-26 | N-R-035, N-R-043 | admin:account:manage và các permission được cấp | Bao phủ trong đặc tả |


## Lưu ý tương tác
- A02 chủ doanh nghiệp và A03 chủ KS có thể trùng account. Nếu cùng account, hợp nhất notify cho một entity và hiển thị một item kèm scope phù hợp.
- A04/A05/A06 có thể cùng giữ permission. `RR-HOTEL-PERM` xét từng account có quyền thực tế và assignee/duty roster nếu tác vụ có người chịu trách nhiệm, không suy ra quyền gửi từ tên persona. Một tài khoản chỉ có một notification cùng event dù giữ nhiều role.
- A07 chỉ chuyến được phân công; A08 chỉ payer/station; A10 chỉ ticket trong queue hoặc được giao; A11 chỉ refund/settlement thuộc policy.
- A00 nhận thông báo qua booking guest token chỉ khi có thể chứng minh quyền sở hữu. Hợp đồng với ticket anonymous chờ Q-P0-01.

## Quy tắc xác minh
Tử số actor coverage = 13 persona có ít nhất một rule nhận trong 13 persona đã xác minh. Đây là coverage *specification*, không phải current implementation hay tổng số nhân viên hiện có.
