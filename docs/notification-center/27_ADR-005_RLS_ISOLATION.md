# ADR-005 — Supabase RLS and Recipient Isolation

**Date:** 2026-12-09 · **Status:** SECURITY BLOCKED PENDING LIVE EVIDENCE · **P0:** Q-P0-01 and access gate for Q-P0-02

## Verified state and decision

There are **zero** `CREATE POLICY` / `ENABLE ROW LEVEL SECURITY` statements in the inspected 35 repository migrations. `backend/README.md` states that Supabase Auth/Realtime/REST and RLS are not currently used; requests use direct `pg` and server-side JWT/AuthZ. **The live database's current RLS policy set, grants, role ownership and privileged connections have not been queried.**

**Decision:** keep Express API as the only application-facing database access layer while designing a server-side recipient-isolation contract. Do not enable Supabase anonymous login, client-accessible Data API/Realtime or new table grants until a full live read-only policy review and end-to-end negative authorization testing is approved. Later database RLS adds a defense layer and may be mandatory for browser-direct access, but server-side scope checks remain required.

## Security invariants

1. **Principal namespaces:** AIRREST `accounts.id`, custom `GUEST bookingCode` and Supabase `auth.users.id` are different namespaces. Never assume Supabase `auth.uid()` matches AIRREST account UUID. Define authenticated server mapping table and proof of link before any policy references it.
2. **Role semantics:** Supabase Auth anonymous and permanent users both use database role `authenticated`. Restrict anonymous identities using verified `is_anonymous` claim plus resource binding, not role membership alone. A claim can remain stale after identity linking until refresh.
3. **Default deny:** no recipient rows, notification details, unread counts, business entities, audit logs, outbox or preference updates accessible without account status, actual recipient binding and current business/hotel/payer/station/driver/support assignment.
4. **Explicit operation scopes:** `SELECT` and `UPDATE read_at` only for own currently authorized recipients. `INSERT` into notification event, recipient, outbox and queue are backend-only. `DELETE` and administrative replay are backend-only.
5. **Legacy hotel delivery:** snapshot `role_ids` is provenance and eligibility, not authorization forever. Staff must have current hotel assignment and scope to view/click. A notification preference override cannot grant missing business permission.
6. **Revocation:** account disabled, role/assignment changed, booking ownership lost or guest grant revoked must reject REST reads/actions. Define token/cache propagation bound. Current AuthZ cache can delay enforcement across backend replicas.
7. **RLS evaluation:** inspect all exposed app tables, views, `SECURITY DEFINER` functions, publications, policies with implicit permissive OR, `USING` versus `WITH CHECK`, object ownership, grant matrices, bypass roles, default privileges, and `realtime.messages` topic policy separately.
8. **Server connection:** PostgreSQL owners/BYPASSRLS roles may bypass RLS. Determine actual DB role and `FORCE ROW LEVEL SECURITY` state before claiming RLS protects direct `pg` calls.
9. **Realtime:** `realtime.messages` channel authorization depends on JWT/topic and its own policies. Postgres Changes must respect table RLS and publication configuration. Direct use of custom JWT requires proven provider compatibility. Disconnect/rejoin/recheck when permission is revoked.
10. **Queue security:** pgmq queue tables and administrative functions stay private. Do not grant queue operations or `pgmq_public` to frontend roles. Treat guest identity and app tokens as untrusted for administrative SQL.

## Read-only audit and test strategy

Conduct an authorized catalog audit of `pg_policies`, `pg_class`, `pg_roles`, `pg_extension`, `pg_proc`, `information_schema.role_table_grants`, `pg_publication_tables` and `realtime.messages` policies. For each of the 50 migration-created tables, label exposure, actor classes, CRUD grants, tenant key, policy guards, privileged ownership and expected denial cases. Verify actual hosted schema and Supabase Auth settings separately. Do not run mutation tests against production.

In isolated staging, test every matrix pair of {anonymous, permanent passenger, hotel staff, multi-hotel owner, payer/station, driver, support, admin} × {own object, other booking, other hotel, other payer, revoked role, expired binding} for list/detail/mark-read/unread/channel join/sync. Include malicious direct SQL/RPC/API requests where the intended architecture exposes them, login after conversion with stale claim, replay of revoked JWT, private topic guessing, concurrent updates and staff reassignment.

**P0-01 and RLS gate stay OPEN** until complete live policy evidence, signed security contract, threat-model results and passing staging tests. No RLS or Supabase setting was changed.

**References:** [discovery](21_SUPABASE_DISCOVERY.md), [guest design](22_GUEST_IDENTITY_DESIGN.md), https://supabase.com/docs/guides/auth/auth-anonymous/access-control, https://supabase.com/docs/guides/realtime/authorization.
