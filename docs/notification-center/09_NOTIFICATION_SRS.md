# Notification Center SRS — Proposed

## Supabase-first architectural requirements — 2026-12-09

The existing 29 event FRs, 11 shared FRs, 47 notification rules and nine NFR drafts remain the baseline. The following seven **additional proposed cross-cutting functional requirements** close gaps identified by [Supabase discovery](21_SUPABASE_DISCOVERY.md) and the [ADRs](23_ADR-001_GUEST_IDENTITY.md). The SRS now specifies **47 FRs and 11 NFRs** in total, pending approval. No requirement has been implemented or executed through this documentation update.

| ID | New requirement | Acceptance contract | Test reference |
|---|---|---|---|
| N-FR-41 | Guest durable identity and recovery | Binding to verified booking/ticket, expiry/revoke, new-device step-up, no cross-booking access | N-TC-SUP-G01..G04 |
| N-FR-42 | Anonymous-to-permanent conversion and existing link | Verified mapping to AIRREST identity, fresh `is_anonymous` claim, no auto-merge; read history retained | N-TC-SUP-G05..G07 |
| N-FR-43 | Full RLS/role isolation gate | Audit all app tables/RPCs/roles before anonymous Auth activation; deny IDOR and `authenticated` anonymous privilege escalation | N-TC-SUP-S01..S04 |
| N-FR-44 | Atomic notification event storage | Business state and outbox OR pgmq enqueue commit/rollback together; no post-commit gap | N-TC-SUP-Q01..Q03 |
| N-FR-45 | Consumer resilience | Visibility/lease/retry/DLQ, idempotency and version ordering under crash, replay and concurrent consumers | N-TC-SUP-Q04..Q08 |
| N-FR-46 | Realtime privacy and synchronization | Private topic auth, revocation/token refresh, missed-update REST replay, multi-tab unread consistency | N-TC-SUP-R01..R05 |
| N-FR-47 | Operating mode and Supabase limits | Existing worker prioritized, least privilege, plan/resource evidence, backlog/cost budget and operational alerting before release | N-TC-SUP-O01..O03 |

Additional proposed NFRs:

| ID | Requirement | Acceptance measurement |
|---|---|---|
| N-NFR-10 | Guest/Realtime authorization | Zero unauthorized cross-principal notifications or channel joins in exhaustive staged negative-case matrix; document revocation latency |
| N-NFR-11 | Outbox crash reliability/cost | Zero lost committed must-deliver events in crash/rollback/replay tests; measured max backlog latency, DB CPU/pool and plan usage |

**Release dependency:** Q-P0-01 and Q-P0-02 remain OPEN until independently reviewed evidence, ADR, security contract, acceptance criteria and test plan are accepted. Supabase Anonymous Sign-In, Realtime, Queues, Cron and RLS are conditional features. The app's own JWT remains active until compatibility is proven.
**Quy tắc actor theo quyền:** với các use case dùng `RR-HOTEL-PERM` (`N-E-01,02,03,04,05,10,14,15,17,20`), danh sách actor ghi dưới mỗi N-FR mô tả bên chịu trách nhiệm chính. Recipient vận hành mở rộng đến A04/A05/A06 **chỉ khi** account thực tế được cấp permission và assignment phù hợp tại hotel. Cần chạy các biến thể test từng vai trò trước nghiệm thu. Ma trận ở tài liệu 05/06/17 định nghĩa fanout.
*Dấu chứng cứ* — VERIFIED là hành vi có đường code trực tiếp. PROPOSED là thiết kế cần phê duyệt. UNKNOWN chưa đủ bằng chứng runtime. Các đường dẫn dưới đây tương đối từ repository root `E:/Airrest_website`. Báo cáo khảo sát tĩnh tại 2026-12-09. Không có truy vấn dữ liệu production hoặc benchmark.

## Business Rules
- **N-BR-001:** Mỗi notification được tạo từ một state transition commit hoặc scheduler đã kiểm trạng thái.
- **N-BR-002:** Người nhận phải qua resolver + account ACTIVE + permission và organization/hotel/payer/booking scope.
- **N-BR-003:** Dedupe theo transition ID, recipient ID và template version.
- **N-BR-004:** Đọc thông báo không đồng nghĩa hoàn thành công việc, và không tự mark-all khi mở.
- **N-BR-005:** Notification payload vào websocket chỉ gồm id, category, version, không chứa PII.
- **N-BR-006:** Bất cứ deep link nào cũng phải authorize bằng domain API; thông báo revoked không cấp quyền.
- **N-BR-007:** Security/payment/refund alerts bắt buộc theo chính sách đã phê duyệt, preference không thể vô hiệu hóa tùy tiện.

## Functional Requirements theo business event
### N-FR-01 — booking.pending
- **Actor:** A05 Quản lý khách sạn; A03 Chủ khách sạn. **Priority:** HIGH. **Evidence:** `backend/api/realtime/bookingFeed.ts`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** PENDING_PAYMENT/created → PENDING.
- **Main flow:** transaction commit → persist event → resolve người nhận (A05,A03) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-01`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-02 — booking.confirmed
- **Actor:** A01 Hành khách có tài khoản; A00 Khách không tài khoản / guest booking; A04 Lễ tân khách sạn. **Priority:** HIGH. **Evidence:** `backend/api/realtime/bookingFeed.ts; backend/database/migrations/001_init.sql`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** PENDING → CONFIRMED hoặc tạo mới đã confirmed.
- **Main flow:** transaction commit → persist event → resolve người nhận (A01,A00,A04) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-02`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-03 — booking.cancelled
- **Actor:** A01 Hành khách có tài khoản; A00 Khách không tài khoản / guest booking; A04 Lễ tân khách sạn. **Priority:** HIGH. **Evidence:** `backend/api/realtime/bookingFeed.ts`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** any cancellable → CANCELLED.
- **Main flow:** transaction commit → persist event → resolve người nhận (A01,A00,A04) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-03`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-04 — booking.no_show
- **Actor:** A03 Chủ khách sạn; A04 Lễ tân khách sạn. **Priority:** HIGH. **Evidence:** `backend/api/realtime/bookingFeed.ts`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** CONFIRMED → NO_SHOW.
- **Main flow:** transaction commit → persist event → resolve người nhận (A03,A04) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-04`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-05 — booking.checkin_soon
- **Actor:** A04 Lễ tân khách sạn. **Priority:** HIGH. **Evidence:** `backend/services/notifications.ts`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** CONFIRMED; stay_from within 2h.
- **Main flow:** transaction commit → persist event → resolve người nhận (A04) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-05`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-06 — payment.succeeded
- **Actor:** A01 Hành khách có tài khoản; A03 Chủ khách sạn. **Priority:** HIGH. **Evidence:** `backend/api/realtime/bookingFeed.ts; backend/services/payments/payments.service.ts`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** INITIATED/PENDING → SUCCEEDED.
- **Main flow:** transaction commit → persist event → resolve người nhận (A01,A03) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-06`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-07 — payment.failed
- **Actor:** A01 Hành khách có tài khoản. **Priority:** HIGH. **Evidence:** `backend/database/migrations/001_init.sql`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** INITIATED/PENDING → FAILED.
- **Main flow:** transaction commit → persist event → resolve người nhận (A01) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-07`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-08 — refund.manual_required
- **Actor:** A11 Nhân viên tài chính hệ thống; A10 Nhân viên hỗ trợ hệ thống. **Priority:** CRITICAL. **Evidence:** `backend/database/migrations/001_init.sql; backend/api/modules/admin/payments.router.ts`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** PENDING/PROCESSING → MANUAL_REQUIRED.
- **Main flow:** transaction commit → persist event → resolve người nhận (A11,A10) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-08`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-09 — refund.refunded
- **Actor:** A01 Hành khách có tài khoản. **Priority:** NORMAL. **Evidence:** `backend/database/migrations/001_init.sql`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** PROCESSING → REFUNDED.
- **Main flow:** transaction commit → persist event → resolve người nhận (A01) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-09`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-10 — change.requested
- **Actor:** A05 Quản lý khách sạn. **Priority:** HIGH. **Evidence:** `backend/api/modules/changeRequests/changeRequests.router.ts; backend/database/migrations/005_change_requests.sql`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** created → PENDING.
- **Main flow:** transaction commit → persist event → resolve người nhận (A05) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-10`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-11 — change.decided
- **Actor:** A01 Hành khách có tài khoản; A00 Khách không tài khoản / guest booking. **Priority:** HIGH. **Evidence:** `backend/api/modules/changeRequests/changeRequests.router.ts`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** PENDING → APPROVED/REJECTED.
- **Main flow:** transaction commit → persist event → resolve người nhận (A01,A00) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-11`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-12 — support.opened
- **Actor:** A10 Nhân viên hỗ trợ hệ thống. **Priority:** HIGH. **Evidence:** `backend/api/modules/support/support.router.ts; backend/database/migrations/006_support.sql`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** created → OPEN.
- **Main flow:** transaction commit → persist event → resolve người nhận (A10) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-12`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-13 — support.replied
- **Actor:** A01 Hành khách có tài khoản; A00 Khách không tài khoản / guest booking. **Priority:** NORMAL. **Evidence:** `backend/api/modules/admin/support.router.ts`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** OPEN/IN_PROGRESS → new reply.
- **Main flow:** transaction commit → persist event → resolve người nhận (A01,A00) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-13`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-14 — shuttle.external_needed
- **Actor:** A05 Quản lý khách sạn; A09 Nhân viên điều phối hệ thống. **Priority:** CRITICAL. **Evidence:** `backend/api/realtime/shuttleFeed.ts`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** trip → NEEDS_EXTERNAL.
- **Main flow:** transaction commit → persist event → resolve người nhận (A05,A09) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-14`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-15 — shuttle.reassigned
- **Actor:** A07 Tài xế khách sạn; A05 Quản lý khách sạn. **Priority:** HIGH. **Evidence:** `backend/api/realtime/shuttleFeed.ts`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** trip assignment changes.
- **Main flow:** transaction commit → persist event → resolve người nhận (A07,A05) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-15`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-16 — shuttle.arrived
- **Actor:** A01 Hành khách có tài khoản; A00 Khách không tài khoản / guest booking. **Priority:** HIGH. **Evidence:** `backend/database/migrations/014_shuttle_trips.sql; backend/api/realtime/shuttleFeed.ts`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** EN_ROUTE → ARRIVED.
- **Main flow:** transaction commit → persist event → resolve người nhận (A01,A00) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-16`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-17 — delay.offer_created
- **Actor:** A05 Quản lý khách sạn. **Priority:** HIGH. **Evidence:** `backend/api/realtime/delayFeed.ts; backend/database/migrations/017_airport_delay.sql`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** delay_room_offers → PENDING.
- **Main flow:** transaction commit → persist event → resolve người nhận (A05) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-17`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-18 — delay.offer_decided
- **Actor:** A08 Nhân viên đơn vị chi trả / quầy. **Priority:** HIGH. **Evidence:** `backend/api/modules/hotelDelay/hotelDelay.router.ts`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** PENDING → CONFIRMED/REJECTED.
- **Main flow:** transaction commit → persist event → resolve người nhận (A08) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-18`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-19 — delay.alert
- **Actor:** A08 Nhân viên đơn vị chi trả / quầy; A09 Nhân viên điều phối hệ thống. **Priority:** CRITICAL. **Evidence:** `backend/api/realtime/delayFeed.ts`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** payer alert published.
- **Main flow:** transaction commit → persist event → resolve người nhận (A08,A09) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-19`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-20 — delay.extension_requested
- **Actor:** A05 Quản lý khách sạn. **Priority:** HIGH. **Evidence:** `backend/api/modules/delayTimeChange/delayTimeChange.router.ts`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** NONE/PROPOSED → REQUESTED.
- **Main flow:** transaction commit → persist event → resolve người nhận (A05) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-20`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-21 — hotel.submitted
- **Actor:** A12 Quản trị hệ thống. **Priority:** HIGH. **Evidence:** `backend/api/modules/business/business.router.ts`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** DRAFT → PENDING_APPROVAL.
- **Main flow:** transaction commit → persist event → resolve người nhận (A12) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-21`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-22 — hotel.approval_updated
- **Actor:** A02 Chủ doanh nghiệp nhiều khách sạn; A03 Chủ khách sạn. **Priority:** HIGH. **Evidence:** `backend/api/modules/admin/hotels.router.ts`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** PENDING_APPROVAL → ACTIVE/REJECTED.
- **Main flow:** transaction commit → persist event → resolve người nhận (A02,A03) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-22`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-23 — business.approval_updated
- **Actor:** A02 Chủ doanh nghiệp nhiều khách sạn. **Priority:** HIGH. **Evidence:** `backend/api/modules/admin/businesses.router.ts`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** PENDING_APPROVAL → ACTIVE/REJECTED.
- **Main flow:** transaction commit → persist event → resolve người nhận (A02) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-23`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-24 — settlement.disputed
- **Actor:** A11 Nhân viên tài chính hệ thống; A08 Nhân viên đơn vị chi trả / quầy. **Priority:** HIGH. **Evidence:** `backend/database/migrations/024_settlements.sql`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** SENT → DISPUTED.
- **Main flow:** transaction commit → persist event → resolve người nhận (A11,A08) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-24`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-25 — payout.paid
- **Actor:** A02 Chủ doanh nghiệp nhiều khách sạn; A03 Chủ khách sạn. **Priority:** NORMAL. **Evidence:** `backend/database/migrations/024_settlements.sql`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** LOCKED → PAID.
- **Main flow:** transaction commit → persist event → resolve người nhận (A02,A03) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-25`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-26 — account.locked
- **Actor:** A12 Quản trị hệ thống. **Priority:** CRITICAL. **Evidence:** `backend/database/migrations/001_init.sql; backend/api/modules/admin/accounts.router.ts`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** ACTIVE → LOCKED.
- **Main flow:** transaction commit → persist event → resolve người nhận (A12) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-26`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-27 — flight.changed
- **Actor:** A08 Nhân viên đơn vị chi trả / quầy; A09 Nhân viên điều phối hệ thống. **Priority:** HIGH. **Evidence:** `backend/database/migrations/008_flights.sql; backend/api/modules/admin/flights.router.ts`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** ONTIME/DELAYED → DELAYED/CANCELLED.
- **Main flow:** transaction commit → persist event → resolve người nhận (A08,A09) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-27`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-28 — staff.role_changed
- **Actor:** A06 Nhân viên KS vai trò tùy chỉnh. **Priority:** HIGH. **Evidence:** `backend/api/modules/hotelStaff/hotelStaff.router.ts`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** role assignment changed.
- **Main flow:** transaction commit → persist event → resolve người nhận (A06) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-28`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.

### N-FR-29 — shuttle.assigned
- **Actor:** A07 Tài xế khách sạn. **Priority:** HIGH. **Evidence:** `backend/services/shuttle/dispatch.ts; backend/database/migrations/014_shuttle_trips.sql`.
- **Precondition:** account/guest token hợp lệ, entity ở trạng thái trước phù hợp, callback/command có quyền thực hiện. **Trigger:** OFFERED → assignment to driver.
- **Main flow:** transaction commit → persist event → resolve người nhận (A07) → áp từng rule → render template → lưu notification → phát signal → render badge/inbox.
- **Alternate flow:** entity chuyển trạng thái mới trước khi dispatch thì đánh giá lại relevance, revoke/expire action cũ. **Exception:** rollback, duplicate hoặc permission fail thì không tạo bản mới.
- **Postcondition:** các recipient đủ điều kiện có tối đa một thông báo cho mỗi transition và truy cập được bằng API; actor không liên quan không nhìn thấy.
- **Acceptance:** testcase rule trong [16](16_TEST_CASES.md) theo `N-E-29`, kiểm đủ condition, title, action và deny cross-scope. **Status:** PROPOSED.


## Functional Requirements nền tảng
| ID | Title | Actors | Acceptance Criteria | Priority | Source |
|---|---|---|---|---|---|
| N-FR-30 | Notification bell/guest entry | A00–A12 (guest scope có điều kiện) | badge đúng unread, =0 ẩn, 99+, keyboard; guest chỉ hiển thị booking inbox đã xác thực | P1 | apps/web/src/components/hotel/NotificationBell.jsx |
| N-FR-31 | Dropdown + page | A00–A12 (guest scope có điều kiện) | latest 30, filters, cursor, loading/error/offline; không auto mark-all | P1 | apps/web/src/screens/user/AccountExtras.jsx |
| N-FR-32 | Recipient identity | A00–A12 | đúng exact user, org scope, permission, reassignment | P0 | backend/services/authz.ts |
| N-FR-33 | Durable publish | A00–A12 | event commit tạo outbox, crash/retry không mất hay trùng | P0 | backend/services/events.ts |
| N-FR-34 | Read synchronization | A00–A12 (guest policy Q-P0-01) | mark one/all idempotent, synchronized cross-tab/device when identity is durable | P1 | backend/database/migrations/035_notifications.sql |
| N-FR-35 | Preferences | A01–A12 | per user/category/channel, bắt buộc không tắt | P2 | backend/services/notifications.ts |
| N-FR-36 | Authorized deep-link | A00–A12 | 404/403 khi không còn quyền, không redirect tùy ý | P0 | backend/services/authz.ts |
| N-FR-37 | Reminders & escalation | A03,A05,A08,A10,A11 | stop condition, business hours và SLA cấu hình, không repeat trùng | P2 | backend/services/notifications.ts |
| N-FR-38 | Compatibility migration | A01–A06 | giữ read state của dữ liệu cũ qua migration, backfill an toàn | P0 | backend/services/passengers/extras.ts |
| N-FR-39 | Realtime reconciliation | A00–A12 (guest scope có điều kiện) | socket reconnect gọi GET cursor, read/update đồng bộ; guest chỉ lấy đúng booking | P1 | backend/api/realtime/socket.ts |
| N-FR-40 | Audit delivery | A09–A12 | định danh event, attempts, failure, audit không lộ PII | P1 | backend/services/email/outbox.ts |


## Flow mẫu — N-FR-32
1. Người dùng đã login, entity đã phát event sau commit.
2. Resolver lấy actor đích và entity scope, kiểm account ACTIVE + current assignment + permission.
3. Tạo recipient snapshot cho account cụ thể, phân phối in-app.
4. Nếu user bị rút role trước khi đọc, API trả 404 hoặc 403, link không cho xem entity.
5. Nếu không tìm được assignee, ghi unresolved để vận hành, không phát broadcast cả hotel không kiểm soát.

## NFR đo lường
| ID | Requirement | Proposed target | Method |
|---|---|---|---|
| N-NFR-01 | Event-to-persist P95 | ≤2 s (bình thường), báo lỗi nếu quá 30 s | correlation_id timestamps |
| N-NFR-02 | Event-to-badge P95 | ≤5 s khi websocket ổn | browser+server timestamp |
| N-NFR-03 | GET unread P95 | ≤300 ms @ normal load | k6 staged |
| N-NFR-04 | GET list P95 | ≤500 ms @ normal load | k6 30/page |
| N-NFR-05 | Recovery after reconnect | ≤10 s từ khi mạng khôi phục | offline-reconnect e2e |
| N-NFR-06 | Duplicate persisted recipient | 0 cho cùng transition+recipient | unique violation test |
| N-NFR-07 | Tenant isolation | 0 cross-tenant disclosures | IDOR/security matrix |
| N-NFR-08 | Availability | ≥99.5% tháng (draft) | metrics uptime |
| N-NFR-09 | Retention | 90 ngày (draft, Q-P1) | time-sweep + privacy review |

Mỗi NFR là **PROPOSED TARGET**, không phải số đo hoặc SLA đã xác nhận.
