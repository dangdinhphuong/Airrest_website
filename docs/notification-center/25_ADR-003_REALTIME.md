# ADR-003 — Supabase Realtime Strategy

**Date:** 2026-12-09 · **Status:** CONDITIONAL DESIGN · **Priority:** data consistency and recipient privacy

## Context and decision

The active system uses `backend/api/realtime/socket.ts`, custom JWT and Socket.IO rooms with server-selected membership. `backend/services/events.ts` is process-local. The app does not currently use Supabase Realtime or `@supabase/supabase-js`. All persistent notifications and read receipts remain in PostgreSQL; real-time transport broadcasts **only an invalidation signal**. Every connect/reconnect, tab refocus, token change and permission change triggers an authenticated REST sync.

**Preferred long-term Supabase path:** private **Broadcast** for per-principal invalidation after durable commit, conditional on verifying Auth JWT interoperability and `realtime.messages` authorization. **Current compatible path:** retain existing Socket.IO in initial implementation, with an explicitly tested cross-instance fanout/reconnect solution if multiple API processes are run. Migration to Broadcast is gated, not assumed.

## Option analysis

| Dimension | Supabase Postgres Changes | Supabase Broadcast private | Existing Socket.IO |
|---|---|---|---|
| Trigger | WAL/publication filtered row changes | Server emits safe event or DB trigger/function after persisted change | Service calls `emitToRoom` |
| Authorization | Table RLS/grants per subscriber, replica/publication considerations | Private channel RLS on `realtime.messages` plus JWT and topic check | Existing server-side resolveAuth and room assignment |
| Confidentiality | Row payload requires careful column/RLS design, DELETE caveats | Send IDs/version only and fetch via REST | Currently notify:new uses ID/type |
| Scalability | Per-subscriber authorization overhead on changes | Fanout favorable, subject to project quotas | Single process works; multi-process transport unverified |
| Dependencies | Supabase SDK + publication + verified token path | SDK + private policies + verified token path + emit strategy | Current app dependency |
| Cost | Realtime database/connection/message usage | Realtime usage + potential triggers | Existing app CPU/RAM/connections |
| Failure | Missed event on disconnect; REST reconciliation | Same | Same |

## Security and synchronization contract

1. **Topic naming:** opaque user/principal-scoped topics, not booking codes, phone numbers or discoverable tenant IDs alone. Join requires current entity binding, account status and authorization. No ability for browser to choose another recipient's topic.
2. **RLS distinction:** `realtime.messages` policies authorize private Broadcast joins and writes. Application `notifications`/`notification_recipients` RLS independently gates Postgres Changes and direct API access. Both need audited grants. A single table policy does not replace channel authorization.
3. **Client credentials:** use a short-lived provider-compatible access token after explicit auth interoperability work. Token refresh requires update to Realtime client and channel reauthorization/rejoin. Current application JWT cannot be assumed accepted by Supabase Realtime. Never expose service-role credentials or use privileged client for tenant topics.
4. **Revocation:** active subscribed channel permission is not guaranteed to be instantly re-evaluated when a role or binding changes. Stop targeted broadcasts immediately on server; disconnect/re-authorize on token or permission changes and use short bounded token TTL. REST always enforces latest scope. Define measurable revocation window before production.
5. **Recovery:** channel SUBSCRIBED event, reconnect, browser focus, network online and periodic low-frequency fallback all perform `GET /notifications/sync` from a persisted cursor. Do not count an emitted event as delivery. Treat duplicate, missing, delayed and out-of-order invalidations as normal.
6. **Unread:** persisted `notification_recipients.read_at` is authoritative. After mutation or invalidate, reconcile count using authenticated REST. Multi-tab `BroadcastChannel`/storage event may trigger local refetch but cannot override database truth. Tab A read + tab B offline must converge on reconnect.
7. **Payload:** `{notificationId,version,scopeVersion}` or purely `{version}` with no PII, booking code, payment data, phone or session token. Prefer server-generated opaque identifiers.
8. **Postgres Changes caveats:** verify `supabase_realtime` publication scope, replication overhead, RLS and DELETE limitations before exposing notification tables. Never subscribe to outbox or audit ledger directly from browser.
9. **Delivery timing:** insert/update recipient rows and read status durably first; emit *after commit*. If event emission fails, REST history still recovers it. No trigger, policy, publication or extension change is authorized in this research task.

## Acceptance strategy

Test guessed topic join rejection, anonymous versus permanent claims, expired/rotated tokens, revocation during active channel, multitab unread convergence, 30-minute disconnect with missed inserts, duplicate delivery, DB load and connection quotas, multi-API-node events, and disabled Supabase Realtime fallback. See [test cases](16_TEST_CASES.md), [RLS ADR](27_ADR-005_RLS_ISOLATION.md), [architecture](11_NOTIFICATION_ARCHITECTURE.md). **No live tests executed.**

**References:** https://supabase.com/docs/guides/realtime/authorization, https://supabase.com/docs/guides/realtime/postgres-changes, https://supabase.com/docs/guides/realtime/broadcast.
