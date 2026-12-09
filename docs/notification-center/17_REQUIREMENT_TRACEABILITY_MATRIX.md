# Requirement Traceability Matrix

## Supabase-first cross-cutting traceability — 2026-12-09

The existing **47 event-to-rule-to-recipient-to-template chains** and original **40 FR / 9 NFR / 78 tests** remain in the baseline mapping below. New [SRS](09_NOTIFICATION_SRS.md) requirements extend the totals to **47 FR / 11 NFR / 105 test specifications**, including 27 new Supabase cases. All rows below are **PROPOSED / NOT EXECUTED**; approval/implementation remain blocked by Q-P0-01 and Q-P0-02.

| Requirement | Actor / recipient | Source and constraint | ADR / security contract | Test cases | Status |
|---|---|---|---|---|---|
| N-FR-41 | A00, guest principal bound to exact booking/ticket | `backend/api/modules/bookings/bookings.router.ts`, `backend/src/lib/jwt.ts`; verified step-up | [Guest design](22_GUEST_IDENTITY_DESIGN.md), [ADR-001](23_ADR-001_GUEST_IDENTITY.md) | N-TC-SUP-G01, N-TC-SUP-G02, N-TC-SUP-G03, N-TC-SUP-G04 | PROPOSED / P0 |
| N-FR-42 | A00 → A01 or existing permanent user after both proven | Explicit `auth.users.id` ↔ AIRREST ID mapping, read-state reconciliation | [ADR-001](23_ADR-001_GUEST_IDENTITY.md), [ADR-005](27_ADR-005_RLS_ISOLATION.md) | N-TC-SUP-G05, N-TC-SUP-G06, N-TC-SUP-G07 | PROPOSED / P0 |
| N-FR-43 | A00–A12 / all DB objects | 35 migrations with no RLS declarations, runtime RLS UNKNOWN | [Discovery](21_SUPABASE_DISCOVERY.md), [ADR-005](27_ADR-005_RLS_ISOLATION.md) | N-TC-SUP-S01, N-TC-SUP-S02, N-TC-SUP-S03, N-TC-SUP-S04 | PROPOSED / P0 |
| N-FR-44 | A00–A12 event recipients | `backend/database/pg.ts` transaction; Option A/B atomicity | [ADR-002](24_ADR-002_OUTBOX_VS_QUEUES.md) | N-TC-SUP-Q01, N-TC-SUP-Q02, N-TC-SUP-Q03 | PROPOSED / P0 |
| N-FR-45 | A00–A12 immutable recipient rows | `020_email_outbox.sql` precedent, new consumer design | [ADR-002](24_ADR-002_OUTBOX_VS_QUEUES.md), [ADR-004](26_ADR-004_BACKGROUND.md) | N-TC-SUP-Q04, N-TC-SUP-Q05, N-TC-SUP-Q06, N-TC-SUP-Q07, N-TC-SUP-Q08 | PROPOSED / P0 |
| N-FR-46 | A00–A12 with private topic & current scope | `backend/api/realtime/socket.ts`, proposed Broadcast; DB authoritative | [ADR-003](25_ADR-003_REALTIME.md), [ADR-005](27_ADR-005_RLS_ISOLATION.md) | N-TC-SUP-R01, N-TC-SUP-R02, N-TC-SUP-R03, N-TC-SUP-R04, N-TC-SUP-R05 | PROPOSED / P0 |
| N-FR-47 | A09–A12 operational monitoring; all recipients affected | Existing backend sweeps/worker, plan/cost unverified | [ADR-004](26_ADR-004_BACKGROUND.md), [Discovery](21_SUPABASE_DISCOVERY.md) | N-TC-SUP-O01, N-TC-SUP-O02, N-TC-SUP-O03 | PROPOSED / P1 |

| New NFR | Validation | Contract | Status |
|---|---|---|---|
| N-NFR-10 | N-TC-SUP-S01, N-TC-SUP-S02, N-TC-SUP-S03, N-TC-SUP-S04, N-TC-SUP-R01, N-TC-SUP-R02, N-TC-SUP-R03, N-TC-SUP-R04, N-TC-SUP-R05, N-TC-SUP-G01, N-TC-SUP-G02, N-TC-SUP-G03, N-TC-SUP-G04, N-TC-SUP-G05, N-TC-SUP-G06, N-TC-SUP-G07 | Zero unauthorized guest/account cross-scope access and documented maximum revocation window | PROPOSED |
| N-NFR-11 | N-TC-SUP-Q01, N-TC-SUP-Q02, N-TC-SUP-Q03, N-TC-SUP-Q04, N-TC-SUP-Q05, N-TC-SUP-Q06, N-TC-SUP-Q07, N-TC-SUP-Q08, N-TC-SUP-O01, N-TC-SUP-O02, N-TC-SUP-O03 | No lost committed mandatory events under failure, bounded queue recovery and approved measured resource budget | PROPOSED |

The original 47 template IDs are reused unchanged; added identity/transport requirements are cross-cutting and do not invent new notification event or template IDs. New guest enrollment and system-queue operations are **server functions**, not client-accessible notification events. [ADR index](21_SUPABASE_DISCOVERY.md).
*Dấu chứng cứ* — VERIFIED là hành vi có đường code trực tiếp. PROPOSED là thiết kế cần phê duyệt. UNKNOWN chưa đủ bằng chứng runtime. Các đường dẫn dưới đây tương đối từ repository root `E:/Airrest_website`. Báo cáo khảo sát tĩnh tại 2026-12-09. Không có truy vấn dữ liệu production hoặc benchmark.

## Event → rule → recipient → template → requirement → test
| Requirement ID | Actor | Use case | Event ID | Rule ID | Resolver | Template | UI | API | Test | Status | Evidence |
|---|---|---|---|---|---|---|---|---|---|---|---|
| N-FR-01 | A04,A05,A06 | Booking | N-E-01 | N-R-001 | RR-HOTEL-PERM | N-T-001 | Bell/Center | GET /notifications | N-TC-001 | PROPOSED | backend/api/realtime/bookingFeed.ts |
| N-FR-01 | A03 | Booking | N-E-01 | N-R-002 | RR-HOTEL-OWNER | N-T-002 | Bell/Center | GET /notifications | N-TC-002 | PROPOSED | backend/api/realtime/bookingFeed.ts |
| N-FR-02 | A01 | Booking | N-E-02 | N-R-003 | RR-ACCOUNT-OWNER | N-T-003 | Bell/Center | GET /notifications | N-TC-003 | PROPOSED | backend/api/realtime/bookingFeed.ts; backend/database/migrations/001_init.sql |
| N-FR-02 | A00 | Booking | N-E-02 | N-R-004 | RR-GUEST-BOOKING | N-T-004 | Bell/Center | GET /notifications | N-TC-004 | PROPOSED | backend/api/realtime/bookingFeed.ts; backend/database/migrations/001_init.sql |
| N-FR-02 | A04,A05,A06 | Booking | N-E-02 | N-R-005 | RR-HOTEL-PERM | N-T-005 | Bell/Center | GET /notifications | N-TC-005 | PROPOSED | backend/api/realtime/bookingFeed.ts; backend/database/migrations/001_init.sql |
| N-FR-03 | A01 | Booking | N-E-03 | N-R-006 | RR-ACCOUNT-OWNER | N-T-006 | Bell/Center | GET /notifications | N-TC-006 | PROPOSED | backend/api/realtime/bookingFeed.ts |
| N-FR-03 | A00 | Booking | N-E-03 | N-R-007 | RR-GUEST-BOOKING | N-T-007 | Bell/Center | GET /notifications | N-TC-007 | PROPOSED | backend/api/realtime/bookingFeed.ts |
| N-FR-03 | A04,A05,A06 | Booking | N-E-03 | N-R-008 | RR-HOTEL-PERM | N-T-008 | Bell/Center | GET /notifications | N-TC-008 | PROPOSED | backend/api/realtime/bookingFeed.ts |
| N-FR-04 | A03 | Booking | N-E-04 | N-R-009 | RR-HOTEL-OWNER | N-T-009 | Bell/Center | GET /notifications | N-TC-009 | PROPOSED | backend/api/realtime/bookingFeed.ts |
| N-FR-04 | A04,A05,A06 | Booking | N-E-04 | N-R-010 | RR-HOTEL-PERM | N-T-010 | Bell/Center | GET /notifications | N-TC-010 | PROPOSED | backend/api/realtime/bookingFeed.ts |
| N-FR-05 | A04,A05,A06 | Booking | N-E-05 | N-R-011 | RR-HOTEL-PERM | N-T-011 | Bell/Center | GET /notifications | N-TC-011 | PROPOSED | backend/services/notifications.ts |
| N-FR-06 | A01 | Payment | N-E-06 | N-R-012 | RR-ACCOUNT-OWNER | N-T-012 | Bell/Center | GET /notifications | N-TC-012 | PROPOSED | backend/api/realtime/bookingFeed.ts; backend/services/payments/payments.service.ts |
| N-FR-06 | A03 | Payment | N-E-06 | N-R-013 | RR-HOTEL-OWNER | N-T-013 | Bell/Center | GET /notifications | N-TC-013 | PROPOSED | backend/api/realtime/bookingFeed.ts; backend/services/payments/payments.service.ts |
| N-FR-07 | A01 | Payment | N-E-07 | N-R-014 | RR-ACCOUNT-OWNER | N-T-014 | Bell/Center | GET /notifications | N-TC-014 | PROPOSED | backend/database/migrations/001_init.sql |
| N-FR-08 | A11 | Refund | N-E-08 | N-R-015 | RR-FINANCE-PERM | N-T-015 | Bell/Center | GET /notifications | N-TC-015 | PROPOSED | backend/database/migrations/001_init.sql; backend/api/modules/admin/payments.router.ts |
| N-FR-08 | A10 | Refund | N-E-08 | N-R-016 | RR-TICKET-ASSIGNEE | N-T-016 | Bell/Center | GET /notifications | N-TC-016 | PROPOSED | backend/database/migrations/001_init.sql; backend/api/modules/admin/payments.router.ts |
| N-FR-09 | A01 | Refund | N-E-09 | N-R-017 | RR-ACCOUNT-OWNER | N-T-017 | Bell/Center | GET /notifications | N-TC-017 | PROPOSED | backend/database/migrations/001_init.sql |
| N-FR-10 | A04,A05,A06 | Change Request | N-E-10 | N-R-018 | RR-HOTEL-PERM | N-T-018 | Bell/Center | GET /notifications | N-TC-018 | PROPOSED | backend/api/modules/changeRequests/changeRequests.router.ts; backend/database/migrations/005_change_requests.sql |
| N-FR-11 | A01 | Change Request | N-E-11 | N-R-019 | RR-ACCOUNT-OWNER | N-T-019 | Bell/Center | GET /notifications | N-TC-019 | PROPOSED | backend/api/modules/changeRequests/changeRequests.router.ts |
| N-FR-11 | A00 | Change Request | N-E-11 | N-R-020 | RR-GUEST-BOOKING | N-T-020 | Bell/Center | GET /notifications | N-TC-020 | PROPOSED | backend/api/modules/changeRequests/changeRequests.router.ts |
| N-FR-12 | A10 | Support | N-E-12 | N-R-021 | RR-TICKET-ASSIGNEE | N-T-021 | Bell/Center | GET /notifications | N-TC-021 | PROPOSED | backend/api/modules/support/support.router.ts; backend/database/migrations/006_support.sql |
| N-FR-13 | A01 | Support | N-E-13 | N-R-022 | RR-ACCOUNT-OWNER | N-T-022 | Bell/Center | GET /notifications | N-TC-022 | PROPOSED | backend/api/modules/admin/support.router.ts |
| N-FR-13 | A00 | Support | N-E-13 | N-R-023 | RR-GUEST-BOOKING | N-T-023 | Bell/Center | GET /notifications | N-TC-023 | PROPOSED | backend/api/modules/admin/support.router.ts |
| N-FR-14 | A04,A05,A06 | Shuttle | N-E-14 | N-R-024 | RR-HOTEL-PERM | N-T-024 | Bell/Center | GET /notifications | N-TC-024 | PROPOSED | backend/api/realtime/shuttleFeed.ts |
| N-FR-14 | A09 | Shuttle | N-E-14 | N-R-025 | RR-ADMIN-PERM | N-T-025 | Bell/Center | GET /notifications | N-TC-025 | PROPOSED | backend/api/realtime/shuttleFeed.ts |
| N-FR-15 | A07 | Shuttle | N-E-15 | N-R-026 | RR-ASSIGNED-DRIVER | N-T-026 | Bell/Center | GET /notifications | N-TC-026 | PROPOSED | backend/api/realtime/shuttleFeed.ts |
| N-FR-15 | A04,A05,A06 | Shuttle | N-E-15 | N-R-027 | RR-HOTEL-PERM | N-T-027 | Bell/Center | GET /notifications | N-TC-027 | PROPOSED | backend/api/realtime/shuttleFeed.ts |
| N-FR-16 | A01 | Shuttle | N-E-16 | N-R-028 | RR-ACCOUNT-OWNER | N-T-028 | Bell/Center | GET /notifications | N-TC-028 | PROPOSED | backend/database/migrations/014_shuttle_trips.sql; backend/api/realtime/shuttleFeed.ts |
| N-FR-16 | A00 | Shuttle | N-E-16 | N-R-029 | RR-GUEST-BOOKING | N-T-029 | Bell/Center | GET /notifications | N-TC-029 | PROPOSED | backend/database/migrations/014_shuttle_trips.sql; backend/api/realtime/shuttleFeed.ts |
| N-FR-17 | A04,A05,A06 | Delay | N-E-17 | N-R-030 | RR-HOTEL-PERM | N-T-030 | Bell/Center | GET /notifications | N-TC-030 | PROPOSED | backend/api/realtime/delayFeed.ts; backend/database/migrations/017_airport_delay.sql |
| N-FR-18 | A08 | Delay | N-E-18 | N-R-031 | RR-PAYER-STATION | N-T-031 | Bell/Center | GET /notifications | N-TC-031 | PROPOSED | backend/api/modules/hotelDelay/hotelDelay.router.ts |
| N-FR-19 | A08 | Delay | N-E-19 | N-R-032 | RR-PAYER-STATION | N-T-032 | Bell/Center | GET /notifications | N-TC-032 | PROPOSED | backend/api/realtime/delayFeed.ts |
| N-FR-19 | A09 | Delay | N-E-19 | N-R-033 | RR-ADMIN-PERM | N-T-033 | Bell/Center | GET /notifications | N-TC-033 | PROPOSED | backend/api/realtime/delayFeed.ts |
| N-FR-20 | A04,A05,A06 | Delay | N-E-20 | N-R-034 | RR-HOTEL-PERM | N-T-034 | Bell/Center | GET /notifications | N-TC-034 | PROPOSED | backend/api/modules/delayTimeChange/delayTimeChange.router.ts |
| N-FR-21 | A12 | Hotel | N-E-21 | N-R-035 | RR-SYSADMIN | N-T-035 | Bell/Center | GET /notifications | N-TC-035 | PROPOSED | backend/api/modules/business/business.router.ts |
| N-FR-22 | A02 | Hotel | N-E-22 | N-R-036 | RR-BUSINESS-OWNER | N-T-036 | Bell/Center | GET /notifications | N-TC-036 | PROPOSED | backend/api/modules/admin/hotels.router.ts |
| N-FR-22 | A03 | Hotel | N-E-22 | N-R-037 | RR-HOTEL-OWNER | N-T-037 | Bell/Center | GET /notifications | N-TC-037 | PROPOSED | backend/api/modules/admin/hotels.router.ts |
| N-FR-23 | A02 | Business | N-E-23 | N-R-038 | RR-BUSINESS-OWNER | N-T-038 | Bell/Center | GET /notifications | N-TC-038 | PROPOSED | backend/api/modules/admin/businesses.router.ts |
| N-FR-24 | A11 | Settlement | N-E-24 | N-R-039 | RR-FINANCE-PERM | N-T-039 | Bell/Center | GET /notifications | N-TC-039 | PROPOSED | backend/database/migrations/024_settlements.sql |
| N-FR-24 | A08 | Settlement | N-E-24 | N-R-040 | RR-PAYER-STATION | N-T-040 | Bell/Center | GET /notifications | N-TC-040 | PROPOSED | backend/database/migrations/024_settlements.sql |
| N-FR-25 | A02 | Settlement | N-E-25 | N-R-041 | RR-BUSINESS-OWNER | N-T-041 | Bell/Center | GET /notifications | N-TC-041 | PROPOSED | backend/database/migrations/024_settlements.sql |
| N-FR-25 | A03 | Settlement | N-E-25 | N-R-042 | RR-HOTEL-OWNER | N-T-042 | Bell/Center | GET /notifications | N-TC-042 | PROPOSED | backend/database/migrations/024_settlements.sql |
| N-FR-26 | A12 | Account | N-E-26 | N-R-043 | RR-SYSADMIN | N-T-043 | Bell/Center | GET /notifications | N-TC-043 | PROPOSED | backend/database/migrations/001_init.sql; backend/api/modules/admin/accounts.router.ts |
| N-FR-27 | A08 | Flight | N-E-27 | N-R-044 | RR-PAYER-STATION | N-T-044 | Bell/Center | GET /notifications | N-TC-044 | PROPOSED | backend/database/migrations/008_flights.sql; backend/api/modules/admin/flights.router.ts |
| N-FR-27 | A09 | Flight | N-E-27 | N-R-045 | RR-ADMIN-PERM | N-T-045 | Bell/Center | GET /notifications | N-TC-045 | PROPOSED | backend/database/migrations/008_flights.sql; backend/api/modules/admin/flights.router.ts |
| N-FR-28 | A06 | Access | N-E-28 | N-R-046 | RR-HOTEL-ASSIGN | N-T-046 | Bell/Center | GET /notifications | N-TC-046 | PROPOSED | backend/api/modules/hotelStaff/hotelStaff.router.ts |
| N-FR-29 | A07 | Shuttle | N-E-29 | N-R-047 | RR-ASSIGNED-DRIVER | N-T-047 | Bell/Center | GET /notifications | N-TC-047 | PROPOSED | backend/services/shuttle/dispatch.ts; backend/database/migrations/014_shuttle_trips.sql |


## Cross-cutting requirements → tests
| Requirement | Actor | Business use case | Event | Rule | Template | UI | API | Test | Status | Evidence |
|---|---|---|---|---|---|---|---|---|---|---|
| N-FR-30 | A00–A12 conditional guest | Bell/unread | all | all | all | Bell/Guest entry | GET unread-count | N-TC-UI-01, N-TC-UI-04 | PROPOSED | apps/web/src/components/hotel/NotificationBell.jsx |
| N-FR-31 | A00–A12 conditional guest | List/filters | all | all | all | Dropdown/Page | GET /notifications | N-TC-UI-02, N-TC-UI-03, N-TC-UI-04 | PROPOSED | apps/web/src/App.jsx |
| N-FR-32 | A00–A12 | Recipient resolution | all | all | all | all | GET /notifications/:id | N-TC-SEC-01, N-TC-SEC-02, N-TC-SEC-03, N-TC-SEC-04, N-TC-SEC-06, N-TC-SEC-12 | PROPOSED | backend/services/authz.ts |
| N-FR-33 | A00–A12 | Transaction outbox | all | all | all | all | server worker | N-TC-REL-01, N-TC-REL-02, N-TC-SEC-11 | PROPOSED | backend/services/events.ts |
| N-FR-34 | A00–A12 conditional guest | Read one/all | all | all | all | Bell/Page | POST /:id/read, /read-all | N-TC-REL-04, N-TC-REL-05, N-TC-LIF-01 | PROPOSED | backend/database/migrations/035_notifications.sql |
| N-FR-35 | A01–A12 | Preferences | all | all | all | Settings | GET/PUT preferences | N-TC-PREF-01, N-TC-PREF-02 | PROPOSED | backend/services/notifications.ts |
| N-FR-36 | A00–A12 | Deep links | all | all | all | All | GET/:id | N-TC-SEC-05, N-TC-SEC-07, N-TC-SEC-08, N-TC-SEC-09, N-TC-LIF-02 | PROPOSED | backend/services/authz.ts |
| N-FR-37 | A03,A05,A08,A10,A11 | Reminder | N-E-05 | N-R derived | N-T derived | Action required | GET | N-TC-REM-01, N-TC-REM-02 | PROPOSED | backend/services/notifications.ts |
| N-FR-38 | A01–A06 | Legacy migration | all | all | all | All | legacy adapters | N-TC-REL-06 | PROPOSED | backend/services/passengers/extras.ts |
| N-FR-39 | A00–A12 conditional guest | Reconnect | all | all | all | Bell/Page | GET sync | N-TC-REL-03 | PROPOSED | backend/api/realtime/socket.ts |
| N-FR-40 | A09–A12 | Delivery audit | all | all | all | Admin | operational logs | N-TC-SEC-10, N-TC-AUD-01 | PROPOSED | backend/services/email/outbox.ts |

## Non-functional requirements → validation

| Requirement | Validation | Metric / invariant | Status |
|---|---|---|---|
| N-NFR-01 | N-TC-PERF-01 | Event commit → durable inbox P95 | PROPOSED |
| N-NFR-02 | N-TC-PERF-01 | Event commit → badge P95 when socket healthy | PROPOSED |
| N-NFR-03 | N-TC-PERF-01 | GET unread P95 under staged load | PROPOSED |
| N-NFR-04 | N-TC-PERF-01 | GET list P95 under staged load | PROPOSED |
| N-NFR-05 | N-TC-PERF-01, N-TC-REL-03 | Recovery/reconcile after reconnect | PROPOSED |
| N-NFR-06 | N-TC-PERF-02, N-TC-REL-02, N-TC-SEC-11 | Unique per transition and recipient | PROPOSED |
| N-NFR-07 | N-TC-PERF-02, N-TC-SEC-01, N-TC-SEC-02, N-TC-SEC-03 | Zero cross-tenant disclosure | PROPOSED |
| N-NFR-08 | N-TC-PERF-02 | Approved monthly uptime SLO with complete observation period | PROPOSED |
| N-NFR-09 | N-TC-PERF-02, N-TC-LIF-02 | Retention sweep, expired/unauthorized action lifecycle | PROPOSED |


## Coverage calculation
- **Actor coverage:** 13/13 = 100% các persona trong phạm vi kiểm kê được liên kết ít nhất một rule. Đây là *coverage thiết kế*.
- **Event rule coverage:** 29/29 = 100% selected events có rule.
- **Rule recipient+template+test:** 47/47 = 100% có định danh artefact.
- **Implementation/runtime coverage:** UNKNOWN, không chạy smoke/integration/load test.
- **SRS FR acceptance:** 29 FR event có acceptance và 11 FR nền tảng có criteria; NFR targets chưa phê duyệt.
- **Threat model:** 12/12 threats có test ID, số case executed 0.
- **Cảnh báo:** độ đầy đủ của rule trong runtime, chính sách delivery của guest và trạng thái state-machine chưa đóng P0. Không tuyên bố PASS.

## Consistency checks
Các liên kết template, resolver, requirement và test là logical IDs trong bộ docs. Route deep link là route dự thảo cần mapping thực tế, vì vậy không tự tuyên bố click-through verified.
