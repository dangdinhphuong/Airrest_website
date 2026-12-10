# Notification Test Cases — Specification

## Supabase-first acceptance cases — SPECIFIED / NOT EXECUTED (27 new)

The original **78** cases remain unchanged. The following **27** additional cases correspond to new [N-FR-41..47](09_NOTIFICATION_SRS.md) and the five ADRs. New total **105**. Preconditions require an isolated staging environment with representative app data, separate tenant/guest accounts, valid Supabase role configurations for any option actually tested, and failure injection capabilities. These cases are specifications only; no database mutations or live testing occurred.

| Case ID | Requirement | Preconditions / fixture | Action | Expected result | Priority | Type |
|---|---|---|---|---|---|---|
| N-TC-SUP-G01 | N-FR-41 | Guest A verified for booking A; booking B same hotel | Request B notification, count, detail, read, ticket and action as A | Denied without metadata, count remains A-only | P0 | Identity / IDOR |
| N-TC-SUP-G02 | N-FR-41 | Guest A valid, revoked guest grant for A | Reuse bearer/socket and request A resources | 401/404 on REST, no further sensitive delivery, audit revocation | P0 | Revocation |
| N-TC-SUP-G03 | N-FR-41 | Anonymous session stored in browser A | Clear browser data, sign out, or use device B | No automatic access; approved ownership step-up required, then exact permitted history restored | P0 | Recovery |
| N-TC-SUP-G04 | N-FR-41 | Guest A receives booking and independent support ticket grants | Rebind booking; brute-force code/phone, replay proof, try ticket B | Challenge rate-limited/CAPTCHA risk control, generic errors, correct binding, no cross-ticket leak | P0 | Abuse |
| N-TC-SUP-G05 | N-FR-42 | Verified anonymous user with unread receipts, new permanent identity | Complete conversion and refresh session | `is_anonymous` changes after refresh, old rights narrowed, inbox/read state retained without duplicates | P0 | Conversion |
| N-TC-SUP-G06 | N-FR-42 | Anonymous principal, preexisting unrelated permanent account | Attempt link with matching email/phone but without independent account control | Reject link/merge, no disclosure of existing data, no identity takeover | P0 | Account linking |
| N-TC-SUP-G07 | N-FR-42 | Two simultaneous link attempts with same principal/read records | Parallel conversion, transaction rollback injection | Unique mapping preserved, one canonical recipient/read state, no half-converted state | P0 | Concurrency |
| N-TC-SUP-S01 | N-FR-43 | Auth anonymous and permanent account, matrix of all 50 app tables | Exercise permitted SELECT/INSERT/UPDATE/DELETE/RPC including other tenant rows | Deny by default; `authenticated` anonymous cannot inherit permanent privileges | P0 | RLS |
| N-TC-SUP-S02 | N-FR-43 | Read-only inventory of live table owners, policies, grants, roles and publications | Validate `USING`/`WITH CHECK`, BYPASSRLS/owner role, FORCE RLS and role mappings | Complete signed policy inventory, no unaudited exposed object or bypass assumption | P0 | Security audit |
| N-TC-SUP-S03 | N-FR-43 | Custom AIRREST JWT, provider JWT with different `iss/aud/sub` | Attempt cross-provider bearer exchange, forged claims and stale is_anonymous | Reject invalid issuer/audience/signature; explicit verified mapping only | P0 | Token integrity |
| N-TC-SUP-S04 | N-FR-43 | Client anon/authenticated SDK under test environment | Invoke `pgmq`, `pgmq_public`, outbox/admin and direct identity-link endpoints | No grants and no read/write/admin queue operations | P0 | Privilege boundary |
| N-TC-SUP-Q01 | N-FR-44 | Booking state + outbox SQL in one `withTransaction(tx)` | Force error/ROLLBACK before COMMIT | Both state and event absent, 0 recipient rows | P0 | Atomic rollback |
| N-TC-SUP-Q02 | N-FR-44 | B pgmq option enabled in disposable staging, one DB tx | Force error after `pgmq.send` before COMMIT, then successful commit | Rollback removes both; commit persists both; separate API calls fail atomicity audit | P0 | pgmq transaction |
| N-TC-SUP-Q03 | N-FR-44 | Mandatory notification transition, DB insert failure | Inject failed outbox write | Business tx aborts, API reports failure, no invisible success/commit gap | P0 | Reliability |
| N-TC-SUP-Q04 | N-FR-45 | Two workers, due items with expired and active lease | Claim concurrently and restart a worker | No simultaneous ownership of active claim, expired lease reclaims | P0 | Concurrent claim |
| N-TC-SUP-Q05 | N-FR-45 | Event committed, worker fanout persisted, ACK pending | Crash and restart worker; duplicate delivery attempt | One recipient row per event/principal/template version, eventual ACK | P0 | Idempotency |
| N-TC-SUP-Q06 | N-FR-45 | Retryable DB failures then poison event | Apply backoff through approved max attempts | Attempts bounded, DEAD/DLQ recorded, safe manual replay, no hot loop | P0 | Retry / DLQ |
| N-TC-SUP-Q07 | N-FR-45 | Two revisions for same booking processed out of order | Dispatch newer then older revision | Stale event cannot restore obsolete action/state; both auditable as applicable | P0 | Ordering |
| N-TC-SUP-Q08 | N-FR-45 | Worker unavailable after committed events for 1 hour | Recover worker and drain backlog | No committed event loss; safe duplicates, lag/age alert and complete per-recipient ledger | P0 | Recovery |
| N-TC-SUP-R01 | N-FR-46 | Private Supabase Broadcast test channel, 2 users | Guess topic, join without grant, send forged payload | Join/write denied by `realtime.messages` policy and server authorization | P0 | Private Realtime |
| N-TC-SUP-R02 | N-FR-46 | Authorized joined channel then role/recovery grant revoked | Revoke, rotate token and attempt continued stream/REST | No further server sensitive events; REST denied; forced rejoin bounded by approved window | P0 | Permission revocation |
| N-TC-SUP-R03 | N-FR-46 | Client disconnected while 10 new notifications persisted | Reconnect and call cursor REST sync | All 10 available exactly once, unread count correct despite lost signals | P1 | Missed events |
| N-TC-SUP-R04 | N-FR-46 | Two browser tabs, one offline then returning | Read item in tab A and refocus tab B | Same authoritative DB unread count; idempotent read and no auto-mark-all | P1 | Multi-tab |
| N-TC-SUP-R05 | N-FR-46 | Provider token near expiry and linked identity with stale claim | Refresh/rejoin topic and retry from REST; compare Postgres Changes/Broadcast | Access reflects refreshed claims, no PII in signal, subscription recovery succeeds | P0 | Token / transport |
| N-TC-SUP-O01 | N-FR-47 | Existing Express process with email and notification workers | Measure bounded batches under simulated API/AI load | Meets agreed latency/connection budget, API requests remain available | P1 | Resources |
| N-TC-SUP-O02 | N-FR-47 | Project-specific Supabase subscription and staging usage report | Compare A/B DB storage, Queue, Cron, Edge, Realtime, Auth MAU costs | Approved documented per-feature quota/usage/cost baseline, no unsupported free-tier assumption | P1 | Cost |
| N-TC-SUP-O03 | N-FR-47 | Backlog, lease expiry and DEAD fixtures | Alert operator, inspect audit, replay with least privilege | Alert, audit trace and safe replay runbook work, queue/admin access restricted | P1 | Operations |

**Traceability:** [RTM](17_REQUIREMENT_TRACEABILITY_MATRIX.md), [guest design](22_GUEST_IDENTITY_DESIGN.md), [ADR-002](24_ADR-002_OUTBOX_VS_QUEUES.md), [ADR-003](25_ADR-003_REALTIME.md), [ADR-005](27_ADR-005_RLS_ISOLATION.md). All **105 cases NOT EXECUTED**.
*Dấu chứng cứ* — VERIFIED là hành vi có đường code trực tiếp. PROPOSED là thiết kế cần phê duyệt. UNKNOWN chưa đủ bằng chứng runtime. Các đường dẫn dưới đây tương đối từ repository root `E:/Airrest_website`. Báo cáo khảo sát tĩnh tại 2026-12-09. Không có truy vấn dữ liệu production hoặc benchmark.

## Event-to-rule functional + business cases
Mỗi case dưới đây cần chạy cả success, duplicate và deny-scope biến thể. Given event commit và recipient đúng scope, When dispatcher xử lý và user GET, Then nhận một notification chứa template tương ứng. Given rollback/role revoked, When replay or GET, Then không nhìn thấy item. **Tất cả test chưa thực thi.**

| Test ID | Requirement ID | Actor | Module | Preconditions | Steps | Expected | Priority | Type |
|---|---|---|---|---|---|---|---|---|
| N-TC-001 | N-FR-01 | A04/A05/A06 | Booking | account_hotels/hotel claim khớp, permission loại sự kiện hợp lệ | Commit N-E-01; deliver; GET as A05; repeat same transition | One per eligible account using N-T-001; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-002 | N-FR-01 | A03 | Booking | owner_account_id và hotel thuộc phạm vi hiện hành | Commit N-E-01; deliver; GET as A03; repeat same transition | One N-T-002; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-003 | N-FR-02 | A01 | Booking | account_id sở hữu entity, account ACTIVE | Commit N-E-02; deliver; GET as A01; repeat same transition | One N-T-003; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-004 | N-FR-02 | A00 | Booking | guest token còn hạn và khớp booking/ticket | Commit N-E-02; deliver; GET as A00; repeat same transition | One N-T-004; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-005 | N-FR-02 | A04/A05/A06 | Booking | account_hotels/hotel claim khớp, permission loại sự kiện hợp lệ | Commit N-E-02; deliver; GET as A04; repeat same transition | One per eligible account using N-T-005; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-006 | N-FR-03 | A01 | Booking | account_id sở hữu entity, account ACTIVE | Commit N-E-03; deliver; GET as A01; repeat same transition | One N-T-006; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-007 | N-FR-03 | A00 | Booking | guest token còn hạn và khớp booking/ticket | Commit N-E-03; deliver; GET as A00; repeat same transition | One N-T-007; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-008 | N-FR-03 | A04/A05/A06 | Booking | account_hotels/hotel claim khớp, permission loại sự kiện hợp lệ | Commit N-E-03; deliver; GET as A04; repeat same transition | One per eligible account using N-T-008; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-009 | N-FR-04 | A03 | Booking | owner_account_id và hotel thuộc phạm vi hiện hành | Commit N-E-04; deliver; GET as A03; repeat same transition | One N-T-009; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-010 | N-FR-04 | A04/A05/A06 | Booking | account_hotels/hotel claim khớp, permission loại sự kiện hợp lệ | Commit N-E-04; deliver; GET as A04; repeat same transition | One per eligible account using N-T-010; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-011 | N-FR-05 | A04/A05/A06 | Booking | account_hotels/hotel claim khớp, permission loại sự kiện hợp lệ | Commit N-E-05; deliver; GET as A04; repeat same transition | One per eligible account using N-T-011; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-012 | N-FR-06 | A01 | Payment | account_id sở hữu entity, account ACTIVE | Commit N-E-06; deliver; GET as A01; repeat same transition | One N-T-012; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-013 | N-FR-06 | A03 | Payment | owner_account_id và hotel thuộc phạm vi hiện hành | Commit N-E-06; deliver; GET as A03; repeat same transition | One N-T-013; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-014 | N-FR-07 | A01 | Payment | account_id sở hữu entity, account ACTIVE | Commit N-E-07; deliver; GET as A01; repeat same transition | One N-T-014; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-015 | N-FR-08 | A11 | Refund | FINANCE có quyền quản lý refund/settlement | Commit N-E-08; deliver; GET as A11; repeat same transition | One N-T-015; unread=true; action authorized; repeat → 0 new; cross-scope denied | CRITICAL | Functional/Business |
| N-TC-016 | N-FR-08 | A10 | Refund | staff được giao ticket hoặc SUPPORT_HANDLE với policy phân phối | Commit N-E-08; deliver; GET as A10; repeat same transition | One N-T-016; unread=true; action authorized; repeat → 0 new; cross-scope denied | CRITICAL | Functional/Business |
| N-TC-017 | N-FR-09 | A01 | Refund | account_id sở hữu entity, account ACTIVE | Commit N-E-09; deliver; GET as A01; repeat same transition | One N-T-017; unread=true; action authorized; repeat → 0 new; cross-scope denied | NORMAL | Functional/Business |
| N-TC-018 | N-FR-10 | A04/A05/A06 | Change Request | account_hotels/hotel claim khớp, permission loại sự kiện hợp lệ | Commit N-E-10; deliver; GET as A05; repeat same transition | One per eligible account using N-T-018; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-019 | N-FR-11 | A01 | Change Request | account_id sở hữu entity, account ACTIVE | Commit N-E-11; deliver; GET as A01; repeat same transition | One N-T-019; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-020 | N-FR-11 | A00 | Change Request | guest token còn hạn và khớp booking/ticket | Commit N-E-11; deliver; GET as A00; repeat same transition | One N-T-020; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-021 | N-FR-12 | A10 | Support | staff được giao ticket hoặc SUPPORT_HANDLE với policy phân phối | Commit N-E-12; deliver; GET as A10; repeat same transition | One N-T-021; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-022 | N-FR-13 | A01 | Support | account_id sở hữu entity, account ACTIVE | Commit N-E-13; deliver; GET as A01; repeat same transition | One N-T-022; unread=true; action authorized; repeat → 0 new; cross-scope denied | NORMAL | Functional/Business |
| N-TC-023 | N-FR-13 | A00 | Support | guest token còn hạn và khớp booking/ticket | Commit N-E-13; deliver; GET as A00; repeat same transition | One N-T-023; unread=true; action authorized; repeat → 0 new; cross-scope denied | NORMAL | Functional/Business |
| N-TC-024 | N-FR-14 | A04/A05/A06 | Shuttle | account_hotels/hotel claim khớp, permission loại sự kiện hợp lệ | Commit N-E-14; deliver; GET as A05; repeat same transition | One per eligible account using N-T-024; unread=true; action authorized; repeat → 0 new; cross-scope denied | CRITICAL | Functional/Business |
| N-TC-025 | N-FR-14 | A09 | Shuttle | permission ADMIN_ALERTS/SHUTTLE_HANDLE và phạm vi nghiệp vụ | Commit N-E-14; deliver; GET as A09; repeat same transition | One N-T-025; unread=true; action authorized; repeat → 0 new; cross-scope denied | CRITICAL | Functional/Business |
| N-TC-026 | N-FR-15 | A07 | Shuttle | trips.driver_account_id bằng recipient account | Commit N-E-15; deliver; GET as A07; repeat same transition | One N-T-026; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-027 | N-FR-15 | A04/A05/A06 | Shuttle | account_hotels/hotel claim khớp, permission loại sự kiện hợp lệ | Commit N-E-15; deliver; GET as A05; repeat same transition | One per eligible account using N-T-027; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-028 | N-FR-16 | A01 | Shuttle | account_id sở hữu entity, account ACTIVE | Commit N-E-16; deliver; GET as A01; repeat same transition | One N-T-028; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-029 | N-FR-16 | A00 | Shuttle | guest token còn hạn và khớp booking/ticket | Commit N-E-16; deliver; GET as A00; repeat same transition | One N-T-029; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-030 | N-FR-17 | A04/A05/A06 | Delay | account_hotels/hotel claim khớp, permission loại sự kiện hợp lệ | Commit N-E-17; deliver; GET as A05; repeat same transition | One per eligible account using N-T-030; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-031 | N-FR-18 | A08 | Delay | payer_id khớp và station_id khớp nếu có | Commit N-E-18; deliver; GET as A08; repeat same transition | One N-T-031; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-032 | N-FR-19 | A08 | Delay | payer_id khớp và station_id khớp nếu có | Commit N-E-19; deliver; GET as A08; repeat same transition | One N-T-032; unread=true; action authorized; repeat → 0 new; cross-scope denied | CRITICAL | Functional/Business |
| N-TC-033 | N-FR-19 | A09 | Delay | permission ADMIN_ALERTS/SHUTTLE_HANDLE và phạm vi nghiệp vụ | Commit N-E-19; deliver; GET as A09; repeat same transition | One N-T-033; unread=true; action authorized; repeat → 0 new; cross-scope denied | CRITICAL | Functional/Business |
| N-TC-034 | N-FR-20 | A04/A05/A06 | Delay | account_hotels/hotel claim khớp, permission loại sự kiện hợp lệ | Commit N-E-20; deliver; GET as A05; repeat same transition | One per eligible account using N-T-034; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-035 | N-FR-21 | A12 | Hotel | SYSADMIN có quyền với entity; event nhạy cảm được kiểm tra lại | Commit N-E-21; deliver; GET as A12; repeat same transition | One N-T-035; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-036 | N-FR-22 | A02 | Hotel | business_id sở hữu entity và business ACTIVE | Commit N-E-22; deliver; GET as A02; repeat same transition | One N-T-036; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-037 | N-FR-22 | A03 | Hotel | owner_account_id và hotel thuộc phạm vi hiện hành | Commit N-E-22; deliver; GET as A03; repeat same transition | One N-T-037; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-038 | N-FR-23 | A02 | Business | business_id sở hữu entity và business ACTIVE | Commit N-E-23; deliver; GET as A02; repeat same transition | One N-T-038; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-039 | N-FR-24 | A11 | Settlement | FINANCE có quyền quản lý refund/settlement | Commit N-E-24; deliver; GET as A11; repeat same transition | One N-T-039; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-040 | N-FR-24 | A08 | Settlement | payer_id khớp và station_id khớp nếu có | Commit N-E-24; deliver; GET as A08; repeat same transition | One N-T-040; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-041 | N-FR-25 | A02 | Settlement | business_id sở hữu entity và business ACTIVE | Commit N-E-25; deliver; GET as A02; repeat same transition | One N-T-041; unread=true; action authorized; repeat → 0 new; cross-scope denied | NORMAL | Functional/Business |
| N-TC-042 | N-FR-25 | A03 | Settlement | owner_account_id và hotel thuộc phạm vi hiện hành | Commit N-E-25; deliver; GET as A03; repeat same transition | One N-T-042; unread=true; action authorized; repeat → 0 new; cross-scope denied | NORMAL | Functional/Business |
| N-TC-043 | N-FR-26 | A12 | Account | SYSADMIN có quyền với entity; event nhạy cảm được kiểm tra lại | Commit N-E-26; deliver; GET as A12; repeat same transition | One N-T-043; unread=true; action authorized; repeat → 0 new; cross-scope denied | CRITICAL | Functional/Business |
| N-TC-044 | N-FR-27 | A08 | Flight | payer_id khớp và station_id khớp nếu có | Commit N-E-27; deliver; GET as A08; repeat same transition | One N-T-044; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-045 | N-FR-27 | A09 | Flight | permission ADMIN_ALERTS/SHUTTLE_HANDLE và phạm vi nghiệp vụ | Commit N-E-27; deliver; GET as A09; repeat same transition | One N-T-045; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-046 | N-FR-28 | A06 | Access | current assignment + permission hotel tương ứng | Commit N-E-28; deliver; GET as A06; repeat same transition | One N-T-046; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |
| N-TC-047 | N-FR-29 | A07 | Shuttle | trips.driver_account_id bằng recipient account | Commit N-E-29; deliver; GET as A07; repeat same transition | One N-T-047; unread=true; action authorized; repeat → 0 new; cross-scope denied | HIGH | Functional/Business |


## Cross-cutting security, reliability, UI
| Test ID | Requirement | Given | When | Then | Priority | Type |
|---|---|---|---|---|---|---|
| N-TC-SEC-01 | N-FR-32 | A and B accounts | A guesses B notification ID | 404, no data | P0 | Security |
| N-TC-SEC-02 | N-FR-32 | Two hotels | swap hotel claim and direct link | No cross-hotel disclosure | P0 | Security |
| N-TC-SEC-03 | N-FR-32 | Two payer stations | station A GET station B alert | No record | P0 | Security |
| N-TC-SEC-04 | N-FR-32 | Driver reassigned | old driver opens detail | 404, next assignee sees | P0 | Security |
| N-TC-SEC-05 | N-FR-36 | Locked account/role revoked | reuse JWT/socket | 401/403 after invalidation policy | P0 | Security |
| N-TC-SEC-06 | N-FR-32 | Guest token expired | GET guest notice | 401/404 | P0 | Security |
| N-TC-SEC-07 | N-FR-36 | Malicious HTML variables | render item | Escaped text, no XSS | P0 | Security |
| N-TC-SEC-08 | N-FR-36 | Authenticated socket | forge room join | Server refuses unauthorized room | P0 | Security |
| N-TC-SEC-09 | N-FR-36 | Action ref external URL | click | No open redirect | P0 | Security |
| N-TC-SEC-10 | N-FR-40 | Payment/PII payload | deliver/log | Only masked safe fields | P0 | Security |
| N-TC-SEC-11 | N-FR-33 | Repeated provider webhook | process same transition | One notification per user | P0 | Reliability |
| N-TC-SEC-12 | N-FR-32 | Role revoked during worker lag | publish then read | Current authZ denies | P0 | Security |
| N-TC-REL-01 | N-FR-33 | DB transaction aborts | emit attempt | 0 event and 0 notifications | P0 | Reliability |
| N-TC-REL-02 | N-FR-33 | Worker crash after persist | restart worker | Retry safe, one recipient row | P0 | Reliability |
| N-TC-REL-03 | N-FR-39 | Socket disconnected | reconnect + GET sync | Missed items recovered | P1 | Reliability |
| N-TC-REL-04 | N-FR-34 | Two tabs/devices | read on tab A | tab B eventually unread decrement | P1 | Reliability |
| N-TC-REL-05 | N-FR-34 | Read-all concurrent create | mark-all | newer notifications remain unread | P1 | Reliability |
| N-TC-REL-06 | N-FR-38 | Legacy passenger history | migration cutover | preserve seen state | P0 | Migration |
| N-TC-UI-01 | N-FR-30 | Unread=0/1/130 | render bell | hidden/1/99+ | P1 | UI |
| N-TC-UI-02 | N-FR-31 | Mobile keyboard/SR | open dropdown/page | Escape/focus/accessible labels | P1 | UI |
| N-TC-UI-03 | N-FR-31 | Network offline or 500 | open center | Offline/error/retry state | P1 | UI |
| N-TC-UI-04 | N-FR-31 | Guest reads item | open dropdown | No auto mark-all | P1 | UI |
| N-TC-PERF-01 | N-NFR-01–05 | 3 model loads | k6 + sockets | Measured draft thresholds | P1 | Performance |
| N-TC-PERF-02 | N-NFR-06–09 | Extended load/retention and operational SLI collection | replay, retention sweep, tenant-isolation tests; collect monthly uptime telemetry when available | 0 duplicate, no tenant leak, scoped retention; availability SLO cannot PASS without full approved observation window | P1 | Performance/Operations |
| N-TC-PREF-01 | N-FR-35 | Mandatory alert category + signed-in account | PUT disabled=true for mandatory category; GET preference | 422; mandatory remains enabled and critical event still delivers | P1 | Functional/Security |
| N-TC-PREF-02 | N-FR-35 | Two accounts with different optional category/channel preferences | Update A preference, publish same optional event, GET as A and B | Only eligible channel/recipient respects own preferences; no cross-account effect | P2 | Functional |
| N-TC-REM-01 | N-FR-37 | Pending decision with approved SLA, business calendar, timezone, and repeat limit | Advance clock across due time and terminal transition | Due reminder once per schedule key, never outside approved window, stops at terminal state | P1 | Business/Clock |
| N-TC-REM-02 | N-FR-37 | Assigned handler becomes unavailable before escalation | Advance beyond approved threshold; change assignee; replay worker | Escalation to current permitted assignee, bounded max attempts, no duplicates, audit stop reason | P1 | Business/Reliability |
| N-TC-LIF-01 | N-FR-34 | Persisted delivered unread item in two devices | Mark read, retry read, optionally archive after approved policy | read_at stable, other device synchronized, action remains required until entity resolved | P1 | Lifecycle/UI |
| N-TC-LIF-02 | N-FR-36 | Read/unread item with expiring TTL or role revoked | Expire/revoke; GET detail and follow action URL | 404/403 without PII leak, action disabled, count excludes inaccessible items | P0 | Lifecycle/Security |
| N-TC-AUD-01 | N-FR-40 | Operator with limited audit scope and failed outbox event | Query attempts/errors, retry and inspect structured audit | eventId/attemptCount/reason recorded; least-privilege access, no raw PII or token | P1 | Operations/Security |


## Critical Gherkin examples
**N-TC-SEC-02:** Given user A belongs only to Hotel A and Hotel B has a booking. When A requests a notification ID from Hotel B, Then the API returns 404 and no sensitive metadata.

**N-TC-REL-02:** Given a committed transition is present in outbox. When the worker crashes after persist before ACK and restarts, Then there is exactly one notification recipient and status becomes done.

**N-TC-UI-04:** Given 3 unread notifications. When the user opens dropdown, Then unread remains 3 until explicit action, and opening another tab gives the same count.

## Execution status
All cases `NOT EXECUTED`. No DB seeding, server restart, browser automation, or production service calls within this task.
