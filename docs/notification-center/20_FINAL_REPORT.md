# AIRREST-NOTIFICATION-BA-001 — Final Analysis Report

## Supabase-first revision — 2026-12-09

**Status: PARTIAL PASS, DESIGN CONDITIONAL, P0-01 OPEN, P0-02 OPEN, IMPLEMENTATION NOT READY.** Current code uses direct PostgreSQL via `pg`, application JWT and Socket.IO. The existing email worker is a reuse candidate. Source migrations declare 50 tables across 35 files and none of the Supabase-specific Auth, RLS, Realtime, pgmq, pg_cron, functions, triggers or extension integration needed to assert them live. Cloud provider/hosted policies, active extensions, plan and limits remain unverified. [Discovery](21_SUPABASE_DISCOVERY.md).

**Design disposition:** prioritize existing PostgreSQL transactional outbox with atomic `withTransaction(tx)` and existing backend worker. Supabase Queues is a conditional alternative after extension/grant/transaction verification. Supabase Anonymous Sign-In is a preferred **research candidate**, gated on full live RLS review, compatibility mapping and cross-device recovery design. Private Supabase Broadcast is a conditional later invalidation transport. Existing Socket.IO is retained as current-compatible signaling. REST and persisted DB remain canonical. [ADR-001](23_ADR-001_GUEST_IDENTITY.md) · [ADR-002](24_ADR-002_OUTBOX_VS_QUEUES.md) · [ADR-003](25_ADR-003_REALTIME.md) · [ADR-004](26_ADR-004_BACKGROUND.md) · [ADR-005](27_ADR-005_RLS_ISOLATION.md).

**Expanded design inventory:** 28 Markdown documents (original 21 revised plus 7 new discovery/guest/ADR documents). Baseline 13 personas, 5 account types, 29 candidate events, 47 recipient rules, 47 templates. Baseline 40 FR + 7 Supabase-specific FR = **47 FR**; baseline 9 NFR + 2 = **11 NFR**; baseline 78 test cases + 27 Supabase-specific cases = **105 test cases**. All new cases trace through [SRS](09_NOTIFICATION_SRS.md), [test suite](16_TEST_CASES.md) and [RTM](17_REQUIREMENT_TRACEABILITY_MATRIX.md). All tests **NOT EXECUTED**. Historical persona/event mapping remains below with the revised totals reflected in the report inventory and review.

**Exit blockers:** live Supabase plan/config/grant/RLS audit, guest principal ownership/recovery agreement, JWT migration compatibility, per-transition transaction proof, failure/replay runbook, staging authorization and crash tests, business/security sign-off. No evidence supports P0 design closure or implementation PASS. This task changed only `docs/notification-center/*.md`.
**Verdict:** PARTIAL PASS · **Implementation readiness:** NOT READY · **Reviewed:** 2026-12-09

*Dấu chứng cứ* — VERIFIED là hành vi có đường code trực tiếp. PROPOSED là thiết kế cần phê duyệt. UNKNOWN chưa đủ bằng chứng runtime. Các đường dẫn dưới đây tương đối từ repository root `E:/Airrest_website`. Báo cáo khảo sát tĩnh tại 2026-12-09. Không có truy vấn dữ liệu production hoặc benchmark.

## 1. Discovery Summary
| Hạng mục | Số lượng | Trạng thái |
|---|---|---|
| Business personas/contexts | 13 | VERIFIED code-defined context; not unique persons |
| Account types | 5 | VERIFIED migrations |
| Business modules assessed | 10 | Static audit |
| Business use cases | 29 | Selected event-associated cases; further workflow edge review required |
| State-transition graph | — | PARTIAL; SQL enums verified, every legal edge not validated |
| Event candidates | 29 | PROPOSED catalog with source evidence |
| Notification rules | 47 | Design complete, runtime implementation mostly proposed |
| Templates | 47 | Design draft vi-VN |
| FR | 47 | 40 baseline (29 event + 11 shared) + 7 Supabase-first additions |
| NFR | 11 | 9 baseline + 2 Supabase-first additions, all proposed |
| Business rules | 7 | Proposed |
| API operations | 8 | Proposed |
| Test cases | 105 | 78 baseline + 27 Supabase-first tests, all NOT EXECUTED |
| Open questions | 20 | Two P0 |


## 2. Actor Coverage
| Actor | Candidate source events | Receive rules | Scope |
|---|---|---|---|
| A00 Khách không tài khoản / guest booking | 4 | 5 | Chỉ một booking do token ủy quyền |
| A01 Hành khách có tài khoản | 3 | 8 | account_id và booking của chính mình |
| A02 Chủ doanh nghiệp nhiều khách sạn | 1 | 3 | business_id và hotel thuộc doanh nghiệp |
| A03 Chủ khách sạn | 3 | 5 | hotel_id được quyền sở hữu |
| A04 Lễ tân khách sạn | 4 | 10 conditional | hotel_id + permission/assignment thực tế |
| A05 Quản lý khách sạn | 4 | 10 conditional | hotel_id + permission/assignment thực tế |
| A06 Nhân viên KS vai trò tùy chỉnh | 4 | 11 conditional | account_hotels + permissions hiện hành; 10 theo dynamic RBAC + 1 role change |
| A07 Tài xế khách sạn | 1 | 2 | driver account + chuyến được phân công |
| A08 Nhân viên đơn vị chi trả / quầy | 5 | 4 | payer_id và payer_station_id nếu có |
| A09 Nhân viên điều phối hệ thống | 1 | 3 | admin permissions, chỉ tác vụ được phân |
| A10 Nhân viên hỗ trợ hệ thống | 1 | 2 | support:handle, ticket được phép xử lý |
| A11 Nhân viên tài chính hệ thống | 1 | 2 | admin:payment:manage, settlement được phép |
| A12 Quản trị hệ thống | 3 | 2 | admin:account:manage và các permission được cấp |

Số lượng source events phía trên lấy từ candidate mapping trong [06](06_ACTOR_NOTIFICATION_MATRIX.md), **chưa xác minh tất cả endpoint của actor thực sự phát các event đó**. `Receive rules` là số điều kiện có thể áp dụng theo design, với A04–A06 chỉ gửi nếu quyền và assignment thực tế cho phép.


## 3. Metrics
- Actor-to-rule design coverage `13/13=100%`.
- Selected event-to-rule `29/29=100%`.
- Rule-to-resolver, template and test `47/47=100%`.
- Threat/test specification mapping `12/12=100%`. Security test *executed* `0/12`.
- Business module assessment `10/10` identified families, but deeper state transition code audit not exhaustive. Event assessment covers selected catalogue, not all possible domain writes.
- Runtime notification functionality `UNKNOWN`; no tests or data mutations run.

## 4. Architecture decision
PostgreSQL transactional outbox, per-account recipient records, server-side current authorization, Socket.IO for invalidation and REST sync for replay. Reuses existing Express/Postgres/Socket infrastructure. See [11](11_NOTIFICATION_ARCHITECTURE.md).

## 5. Critical findings
- **P0** guest identity and policy for durable notification (Q-P0-01).
- **P0** crash-safe outbox to guarantee creation after domain commit (Q-P0-02).
- **P1** hotel role-based notifications need exact account binding; previous membership cannot be reconstructed.
- **P1** existing hotel `notification_settings` can override role-level delivery eligibility. Clarify delivery eligibility separately from current entity action permission (Q-P1-14).
- **P1** dedupe `type:bookingCode` masks legitimate repeated changes; passenger auto-read changes visibility.
- **P1** admin/driver/payer inbox not observed; templates and APIs require integration.
- **P2** cursor, retention, SLO, load and notification telemetry unspecified.

## 6. Open questions
20 questions in [19_OPEN_QUESTIONS.md](19_OPEN_QUESTIONS.md), including 2 P0 that prevent full PASS.

## 7. Generated documents
The 21 original documents were revised and seven Supabase-first discovery, guest and ADR documents were added. All 28 are included in the current deliverable.

- [00_EXECUTIVE_SUMMARY.md](00_EXECUTIVE_SUMMARY.md)
- [01_CURRENT_SYSTEM_AUDIT.md](01_CURRENT_SYSTEM_AUDIT.md)
- [02_ACTOR_INVENTORY.md](02_ACTOR_INVENTORY.md)
- [03_BUSINESS_WORKFLOW_ANALYSIS.md](03_BUSINESS_WORKFLOW_ANALYSIS.md)
- [04_NOTIFICATION_EVENT_CATALOG.md](04_NOTIFICATION_EVENT_CATALOG.md)
- [05_NOTIFICATION_RULE_MATRIX.md](05_NOTIFICATION_RULE_MATRIX.md)
- [06_ACTOR_NOTIFICATION_MATRIX.md](06_ACTOR_NOTIFICATION_MATRIX.md)
- [07_RECIPIENT_RESOLUTION.md](07_RECIPIENT_RESOLUTION.md)
- [08_NOTIFICATION_TEMPLATES.md](08_NOTIFICATION_TEMPLATES.md)
- [09_NOTIFICATION_SRS.md](09_NOTIFICATION_SRS.md)
- [10_UI_UX_SPECIFICATION.md](10_UI_UX_SPECIFICATION.md)
- [11_NOTIFICATION_ARCHITECTURE.md](11_NOTIFICATION_ARCHITECTURE.md)
- [12_DATABASE_DESIGN.md](12_DATABASE_DESIGN.md)
- [13_API_CONTRACT.md](13_API_CONTRACT.md)
- [14_SECURITY_ANALYSIS.md](14_SECURITY_ANALYSIS.md)
- [15_PERFORMANCE_ANALYSIS.md](15_PERFORMANCE_ANALYSIS.md)
- [16_TEST_CASES.md](16_TEST_CASES.md)
- [17_REQUIREMENT_TRACEABILITY_MATRIX.md](17_REQUIREMENT_TRACEABILITY_MATRIX.md)
- [18_IMPLEMENTATION_ROADMAP.md](18_IMPLEMENTATION_ROADMAP.md)
- [19_OPEN_QUESTIONS.md](19_OPEN_QUESTIONS.md)
- [20_FINAL_REPORT.md](20_FINAL_REPORT.md)
- [21_SUPABASE_DISCOVERY.md](21_SUPABASE_DISCOVERY.md)
- [22_GUEST_IDENTITY_DESIGN.md](22_GUEST_IDENTITY_DESIGN.md)
- [23_ADR-001_GUEST_IDENTITY.md](23_ADR-001_GUEST_IDENTITY.md)
- [24_ADR-002_OUTBOX_VS_QUEUES.md](24_ADR-002_OUTBOX_VS_QUEUES.md)
- [25_ADR-003_REALTIME.md](25_ADR-003_REALTIME.md)
- [26_ADR-004_BACKGROUND.md](26_ADR-004_BACKGROUND.md)
- [27_ADR-005_RLS_ISOLATION.md](27_ADR-005_RLS_ISOLATION.md)

## 8. Independent review
This is a **self-review**, not independent-agent review. Static consistency review checked 28 Markdown artifacts, links and identifier counts. It also found and corrected unsupported per-account `VERIFIED` rule claims, placeholder deep links and missing lifecycle test mappings. All 27 new Supabase test IDs are referenced explicitly in the RTM. Source paths existing on disk do not establish that every business transition is valid. Findings remain open until signed decisions and implementation tests.

| Static review check | Result | Limit |
|---|---|---|
| Required Markdown deliverables | 28/28 present | Static content only |
| Mermaid diagrams | 10/10 included in 7 files | Not rendered in browser |
| Actor design mapping | A00–A12 (13/13) | User/role assignment runtime unknown |
| Event/rule/recipient/template/test chain | 47/47 internally consistent | Recipient semantics require approved policy |
| Distinct candidate events | 29/29 mapped | Allowed transition edges not exhaustively verified |
| Test case specifications | 105 (all NOT EXECUTED) | 27/27 new Supabase test IDs mapped to RTM; integration/security/load results unavailable |
| Relative Markdown links | 174 checked, 0 broken | Local targets only, external URLs not included |
| Referenced source paths | 42 distinct, 0 missing | Path existence only, no runtime proof |
| Personalized rule statuses | 47 PROPOSED | Current hotel types/roles separately verified in code |

## 9. Implementation readiness
**NOT READY**. P0 decisions outstanding, no live verification or security/performance test. Suggested Sprint 0 before feature implementation.

## 10. Change verification
Task writes Markdown documents only under `docs/notification-center/`. No source, Docker, SQL migration, production configuration, Git commit or push is authorized. Existing working-tree changes outside this directory predate this task.
