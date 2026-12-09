# Implementation Roadmap — Proposal only

## Revised Supabase-first decision gates (research stage, no execution)

| Gate | Evidence and approval required | Exit |
|---|---|---|
| G0 provider discovery | Verify actual Cloud/self-hosted endpoint, SDK usage, 50-table schema drift, plan/quota, extension inventory, `pg_policies`/grants/functions/triggers/publication | Verified environment inventory + security review |
| G1 guest P0-01 | ADR-001/005, approved binding/recovery/identity-conversion, current JWT coexistence, all `authenticated` RLS paths; anonymous abuse controls | Signed guest security contract, G/S/R negative test plan |
| G2 atomic P0-02 | ADR-002/004, per-business-transition transaction mapping, A outbox baseline and B pgmq feasibility/permissions, crash/rollback/poison replay semantics | Signed atomicity and consumer runbook, Q acceptance tests |
| G3 notifications foundation | After P0 design sign-off, propose schema and application/API changes in a **later authorized implementation task** | Staging migration and rollback plan |
| G4 realtime evaluation | Preserve Socket.IO compatibility; trial Supabase private Broadcast only after full JWT/RLS proof | Security, reconnection, multi-tab, capacity test results |
| G5 release | Demonstrated isolation, idempotency, recovery, measured capacity and budget | Independent acceptance, implementation gate |

**Constraint:** this task only changed Markdown documents. No Supabase login switch, extension enablement, RLS, DB migration, service deployment or source change. Existing sprint table below is a proposal subordinate to these gates and [ADRs](21_SUPABASE_DISCOVERY.md).
*Dấu chứng cứ* — VERIFIED là hành vi có đường code trực tiếp. PROPOSED là thiết kế cần phê duyệt. UNKNOWN chưa đủ bằng chứng runtime. Các đường dẫn dưới đây tương đối từ repository root `E:/Airrest_website`. Báo cáo khảo sát tĩnh tại 2026-12-09. Không có truy vấn dữ liệu production hoặc benchmark.

Các sprint cần bắt đầu sau BA signoff, không có code được triển khai trong task này.

| Sprint | Scope / tasks | Dependencies | Risks | Deliverables | Exit gate | Rollback |
|---|---|---|---|---|---|---|
| 0 Decision Gate | Chốt P0 guest/recipient, must-deliver, SLA, legacy migration, category | Business owner approval | Ambiguity phát sai người | Approved rules + ADR | P0 decisions signed | Không triển khai |
| 1 Foundation | Outbox, event IDs, recipient scope, persistence, scoped API | Sprint 0, authz, Postgres | Race/replay/permission | schema proposal + tests | N-TC-SEC-01–12; REL-01–02 pass | Feature flag off, legacy read intact |
| 2 Hotel + Passenger UI | Bell shared, dropdown, page, read state, responsive, legacy adapter | Sprint 1 | Read migration regression | UX states + APIs | UI-01–04, REL-04–06 pass | Route back to legacy adapter |
| 3 Business integration | Booking, refund, support, change, hotel admin, driver, payer modules | Sprint 2 | Fanout sai/over-notify | 29 event adapters + templates | Rule-by-rule scenarios pass | Turn off per-event toggle |
| 4 Realtime hardening | Socket invalidate, retry, dead-letter, replay, multi-device | Sprint 3 | Outage and out-of-order | Reliability suite + monitoring | REL-01–05 pass | Fallback REST polling |
| 5 Reminders & preferences | Reminder scheduler, escalation, opt-outs, optional push evaluation | SLA decision & Sprint 4 | Noise/consent | Policy + scheduler | N-TC-REM-01/02, PREF-01/02 pass | Disable optional rule |
| 6 QA & production gate | E2E, authorization, performance, Cloudflare smoke, monitoring | All previous | Self-host resource conflict | Release checklist | Acceptance signoff, metric thresholds | Rollback deploy with dual read |


## Dependency graph
1. P0 identity and policy → data model → recipient resolver + authz → outbox → event adapters.
2. API contract → compatibility adapter → UI bell → center page → PWA.
3. Runtime restart/replay, multi-tenant, mobile/PWA, load and security gates → gradual production rollout.

## Release gates
No delivery rollout until every active event has signed rule, individual resolver, template, tested fallback, and authorized action target. Compare each sprint against [RTM](17_REQUIREMENT_TRACEABILITY_MATRIX.md). Feature flags should be per event/module to support safe rollback without deleting historical notifications.
