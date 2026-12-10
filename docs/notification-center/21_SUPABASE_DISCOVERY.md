# Supabase Discovery — AIRREST Notification Center

**Reviewed 2026-12-09. Scope:** static repository inspection and official Supabase product documentation. **Runtime/database introspection: NOT EXECUTED.** Do not confuse repository absence with absence from the deployed Supabase project.

## Evidence classification and deployment

**VERIFIED IN SOURCE:** AIRREST uses PostgreSQL through Node `pg`, direct connection pooling, Express APIs, application-owned `jsonwebtoken` JWT, server-side authorization, and application-owned Socket.IO. `backend/database/pg.ts` exposes `withTransaction(tx => ...)` with BEGIN/COMMIT/ROLLBACK, retry on 40001/40P01 and `afterCommit` hooks. All statements requiring atomicity must use the passed `tx`. Post-commit hooks are ephemeral and do not provide durable notification delivery.

**CONFIG INDICATION:** `docker-compose.yml` describes an online Supabase database via `backend/.env`, and an optional local Postgres 16 container under the `local` profile. A configured connection URI exists in `backend/.env`, but its hostname was not confirmed as a recognized Supabase-managed host by a redacted classification check. Thus **Cloud versus self-hosted versus alternative PostgreSQL for the active environment is UNVERIFIED**. Do not equate a Compose comment or developer intention with live project identity.

**CONFIDENTIALITY:** No connection URI, host, project reference, key, password, account identifiers, or secrets are reproduced here. The subscription, billing and resource entitlements are unknown.

| Discovery item | Repository evidence | Status / interpretation |
|---|---|---|
| Cloud or self-hosted | `docker-compose.yml` documents online Supabase with local Postgres fallback; active endpoint classification inconclusive | CONFIG INDICATION; deployed provider UNKNOWN |
| Supabase SDK & version | Package manifests for backend and `apps/web`, source/dependency searches have no `@supabase/supabase-js` reference | No SDK integration VERIFIED in inspected application paths; version N/A |
| DB driver | `backend/package.json` `pg ^8.23.1`; `backend/database/pg.ts` | VERIFIED declared dependency |
| Schema | 35 SQL migration files, 50 `CREATE TABLE` statements, covering bookings, accounts, hotel, payer, support, shuttle, delay, payment and notification | VERIFIED migration design; deployed schema drift UNKNOWN |
| Authentication | `backend/src/lib/jwt.ts`, `backend/api/realtime/socket.ts` and `backend/README.md` | Custom HS256 account and booking-scoped guest JWT VERIFIED; Supabase Auth integration absent in inspected code |
| Supabase Auth | No Supabase auth SDK/API call in inspected backend/frontend; README explicitly states it is unused | NOT INTEGRATED in inspected code; Auth dashboard toggle UNKNOWN |
| RLS | No `CREATE POLICY` or `ENABLE ROW LEVEL SECURITY` in 35 migrations; README says RLS not enabled | No repo-managed RLS VERIFIED; live policies, grants and table owners UNKNOWN |
| Database Functions/RPC | No `CREATE FUNCTION`/`CREATE OR REPLACE FUNCTION` in SQL migrations | No repo-defined function; hosted built-in functions UNKNOWN |
| Database Triggers | No `CREATE TRIGGER` in migrations | No repo-defined trigger; hosted state UNKNOWN |
| Realtime | `backend/api/realtime/*` uses application Socket.IO, local event buses | Supabase Realtime integration not observed; publication/channel settings UNKNOWN |
| Extensions | No `CREATE EXTENSION` in migrations | Installed extension catalog UNKNOWN, including `pgmq` and `pg_cron` |
| Edge Functions | No `supabase/functions` deployment artifact identified | Deployment and invocation UNKNOWN |
| Supabase Queues | No application pgmq calls or queue migration | Not integrated; availability and activation UNKNOWN |
| Supabase Cron | Existing `setInterval` sweeps in `backend/api/server.ts`, no pg_cron migration | Not integrated; availability and activation UNKNOWN |
| Plan & limits | No trustworthy plan entitlement or usage report in repository | UNKNOWN. Verify project-specific settings, database/storage/compute, Realtime connections/messages, Auth MAU, Edge invocations and quotas before approval |

## Existing persistence and reliability

- `backend/database/migrations/035_notifications.sql` creates hotel-scoped `notifications`, `notification_reads` and `notification_settings`. Role IDs are delivery snapshots, not permanent current authorization. Existing passenger feed is derived from `bookings.status_history` and `accounts.notif_seen_at` (`backend/services/passengers/extras.ts`).
- `backend/database/migrations/020_email_outbox.sql` and `backend/services/email/outbox.ts` implement a **separate email outbox** with durable rows, lease and retry. `backend/api/server.ts` starts `startEmailWorker()` and several in-process sweeps.
- `backend/services/notifications.ts` catches insertion failure and logs it. It sends `notify:new` through a single-process Socket.IO instance. It has **no atomic notification event outbox**.
- `backend/src/lib/jwt.ts` signs guest tokens after booking ownership lookup with booking code and phone (route `backend/api/modules/bookings/bookings.router.ts`). `GUEST_TOKEN_EXPIRES_IN` defaults to 2h and account `JWT_EXPIRES_IN` defaults to 1h in `backend/config/env.ts`. These tokens are **not Supabase Auth sessions**.
- Existing application authentication, permission cache and direct database access must be considered in every Anonymous Sign-In or Realtime proposal.

## Read-only verification still required before activation

With an authorized database admin and a safe, read-only route, review `pg_class.relrowsecurity/relforcerowsecurity`, `pg_policies`, `information_schema.role_table_grants`, `pg_roles`/object ownership, `pg_proc`, `pg_trigger`, `pg_extension`, `pg_publication_tables`, relevant Realtime settings, Supabase Auth providers/anonymous policy, and project plan/usage. Export policy definitions to a secure review environment with secrets redacted. Cross-check every app-exposed table and view, functions with SECURITY DEFINER, direct PostgreSQL roles versus JWT-derived API roles, and default privileges. Evaluate data drift against all migration files.

The instructions for this task prohibit configuration changes, migrations and production database writes. No live query, Supabase admin action, schema change, policy change or deployment was executed. **A repository-only review cannot certify live RLS isolation.**

## Supabase official documentation reviewed

- Anonymous identity and authenticated role: https://supabase.com/docs/guides/auth/auth-anonymous
- Anonymous claim-based control: https://supabase.com/docs/guides/auth/auth-anonymous/access-control
- Identity linking/session refresh: https://supabase.com/docs/guides/auth/auth-anonymous/convert
- PGMQ queue semantics: https://supabase.com/docs/guides/queues/pgmq
- Queue API exposure risks: https://supabase.com/docs/guides/queues/quickstart
- Private Realtime authorization: https://supabase.com/docs/guides/realtime/authorization
- Postgres Changes: https://supabase.com/docs/guides/realtime/postgres-changes
- Cron: https://supabase.com/docs/guides/cron

These references describe product capabilities. **They do not establish which features are enabled, permitted or billable in this AIRREST project.**

## Design links

[Guest binding](22_GUEST_IDENTITY_DESIGN.md) · [ADR-001](23_ADR-001_GUEST_IDENTITY.md) · [ADR-002](24_ADR-002_OUTBOX_VS_QUEUES.md) · [ADR-003](25_ADR-003_REALTIME.md) · [ADR-004](26_ADR-004_BACKGROUND.md) · [ADR-005](27_ADR-005_RLS_ISOLATION.md)
