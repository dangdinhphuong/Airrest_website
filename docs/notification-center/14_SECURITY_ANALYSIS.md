# Security, Privacy & Authorization Threat Model

## Supabase-first additional threat model

**RLS discovery limitation:** repository migrations have no RLS policy definitions; the live database permissions have not been audited. Supabase Anonymous Auth users share the `authenticated` PostgreSQL role with permanent Auth users. A future direct Data API/Realtime channel therefore requires verified `is_anonymous` claim checks, exact `auth.uid()` namespace mapping, tenant ownership and a full grant/RLS review. Current Express APIs must enforce current AIRREST permissions independently of database owner RLS bypass. [ADR-005](27_ADR-005_RLS_ISOLATION.md).

| Added threat | Proposed control | Acceptance test |
|---|---|---|
| Anonymous guest inherits permanent-user RLS grants | Audit every authenticated policy, restrict claim and per-resource membership | N-TC-SUP-S01, S02 |
| Application JWT confused with Supabase Auth JWT | Verify issuer/audience/signature and explicit app principal mapping | N-TC-SUP-S03 |
| Forged private Broadcast topic or stale channel on revoke | `realtime.messages` topic RLS, safe payload, server recipient stop, forced rejoin | N-TC-SUP-R01, R02 |
| Anonymous session lost/new device, unverified merge | Step-up booking/ticket proof, explicit conversion/account link | N-TC-SUP-G03, G06 |
| Queue exposed via `pgmq_public` or privileged service key | Server-only grants, forbid browser access and log administrative retries | N-TC-SUP-S04 |
| Outbox insert after domain commit or missing retry record | Same-transaction SQL, rollback/crash injection, unique recipient | N-TC-SUP-Q01, Q03, Q05 |
| Live table owners bypass intended RLS | Check connection role, table owners and FORCE RLS grants in approved read-only audit | N-TC-SUP-S02 |

Security contract also covers CAPTCHA/rate limits, verified ownership/session lifecycle, role/tenant/station drift, token-refresh claim staleness, webhook idempotency, private-channel membership after permission revocation, and sensitive data removal from Realtime frames. No live RLS, extension, Auth or configuration changes took place.
*Dấu chứng cứ* — VERIFIED là hành vi có đường code trực tiếp. PROPOSED là thiết kế cần phê duyệt. UNKNOWN chưa đủ bằng chứng runtime. Các đường dẫn dưới đây tương đối từ repository root `E:/Airrest_website`. Báo cáo khảo sát tĩnh tại 2026-12-09. Không có truy vấn dữ liệu production hoặc benchmark.

## Threat / control / validation
| Threat | Attack surface | Control — PROPOSED | Test |
|---|---|---|---|
| IDOR account A/B | GET/POST /notifications/:id | recipient account_id + resource access check; 404 inaccessible | N-TC-SEC-01 |
| Cross hotel | hotel_id / business_id switching | verify account_hotels or business ownership; re-eval permissions | N-TC-SEC-02 |
| Cross payer/station | payer alert event leak | payer_id and payer_station_id exact filtering | N-TC-SEC-03 |
| Driver reassignment | old trip notifications | assigned_driver match now; revoke old links | N-TC-SEC-04 |
| Role revoked/locked | stale JWT/socket | resolveAuth, immediate invalidation plan, reconnect, server revocation | N-TC-SEC-05 |
| Guest token replay | booking lookup | bound booking JWT TTL, token rotation/revoke, disallow arbitrary booking code | N-TC-SEC-06 |
| XSS injection | title/body/template | escape output, limit variables, plain text render | N-TC-SEC-07 |
| Websocket injection | rooms/list | server-chosen room only; payload IDs, no PII | N-TC-SEC-08 |
| Open redirect | action URL | server route registry and allowlist | N-TC-SEC-09 |
| Sensitive data leakage | push, logs, finance | mask phone/email/bank, no tokens in event/logs | N-TC-SEC-10 |
| Forged callbacks / duplicates | payment/payer ingest | verify signature/key, state guard, dedupe stable source event | N-TC-SEC-11 |
| Race on permissions | fanout async | revalidate at persist, GET, deep link | N-TC-SEC-12 |


## Data minimization
Templates use booking reference and generic context only. `notify:new` signal already excludes PII. Disable browser push preview on shared devices by default until consent. Never send reset password or access tokens by notification.

## Required checks before production
- Audit all role permission derivations in `authz.ts` and claims used by `notifications.router.ts`.
- Revoke hotel access immediately when staff detached, account locked or business suspended. Existing cache TTL=30s is a risk window to mitigate.
- Mutate only through a scoped query with account ID, not a global notification ID. Verify both on mark-read.
- Store events with integrity and restricted operational logs. Track admin-access auditing, rate limits, retention deletion/DSAR policy.
- Use 401 when no auth, 404 for resource unavailable, 403 for known forbidden context per system standard.
