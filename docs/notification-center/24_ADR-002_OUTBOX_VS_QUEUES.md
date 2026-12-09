# ADR-002 — PostgreSQL Transactional Outbox versus Supabase Queues

**Date:** 2026-12-09 · **Status:** PROPOSED, IMPLEMENTATION UNVERIFIED · **P0:** Q-P0-02

## Candidates and decision

**Option A (preferred for present AIRREST):** persisted `notification_events` + `notification_outbox` in existing PostgreSQL, processed by existing backend's worker pattern. **Option B (conditional later):** `pgmq` durable queue plus a real consumer, provided project extension availability, security and transaction integration are proven. Both use existing database resources. Neither provides exactly-once **business processing** by itself.

| Dimension | A — table outbox + existing worker | B — pgmq + consumer |
|---|---|---|
| Durable event | Normal WAL-backed table, committed alongside business update | pgmq logged queue row; avoid unlogged queue |
| Atomic transition | `withTransaction(tx)` updates entity and inserts outbox on SAME client before COMMIT | `withTransaction(tx)` updates entity and calls `SELECT pgmq.send(...)` on SAME tx/client, or one DB function wrapping both |
| Invalid approach | `afterCommit` or separate `db.query` for required insert | Two independent HTTP/API/RPC calls to update business state and enqueue |
| Visibility timeout | Model `lease_until` / `next_attempt_at` and reclaim with `SKIP LOCKED` | Native visibility timeout; message reappears after timeout |
| Retry and backoff | Increment attempt, scheduled retry, max attempt, exponential backoff | Delay/visibility extension and read count, custom policy |
| Dead letter | Status DEAD plus reason, dashboard/manual replay ledger | Separate DLQ/audit table or controlled archive policy; configure explicitly |
| Idempotency | Unique domain transition ID and unique event+recipient+template_version | Consumer still needs those unique constraints; queue message ID alone insufficient |
| Concurrency | Atomic claim query with `FOR UPDATE SKIP LOCKED` | Safe queue claim within visibility window, duplicate after timeout possible |
| Ordering | Per aggregate version and stale-transition suppression | Queue order is not a cross-worker guarantee; per aggregate version required |
| Crash recovery | Lease expires, pending jobs re-claimed | Message becomes visible again if not archived/deleted |
| Transaction rollback | Both state and event rollback in same SQL transaction | Enqueue rollback only if performed inside SAME SQL transaction |
| Duplicate processing | Expected at-least-once retries; bounded by ledger uniqueness | Also expected around visibility expiry, crash or reprocessing |
| Monitoring | Pending/oldest age, retries, DEAD, attempts, consumer health | Queue length/visibility/read count, archive/DLQ, consumer health |
| Retention | Explicit TTL for inbox and separate outbox audit policy | Queue removal/archive and separate notification history policy |
| Security | Private server-side SQL tables and admin-only claim/retry | Never expose `pgmq` or `pgmq_public` admin operations to browser |
| Resource/cost | Extra indexed table writes and worker CPU using current app | DB extension overhead plus consumer, polling/retention and possible plan constraints |
| Deployment | Fits current `pg` transaction layer and `startEmailWorker` pattern | Verify `pgmq` is installed/permitted and consumer actually scheduled |

## Transaction boundary and failure matrix

The business service must call `withTransaction(async tx => { ...validate/lock...; ...UPDATE state...; ...INSERT notification_outbox...; })` with both statements on **tx**. Each meaningful transition uses a stable, versioned `event_id` or natural dedupe key. An event insert failure MUST abort the transaction if the business event is notification-mandatory. For optional alerts, product policy must document what failure is tolerable. Never catch-and-log the mandatory outbox insert.

An RPC or PostgreSQL function can provide atomicity **only if** it executes the business mutation and enqueue inside a single server-side PostgreSQL transaction. A REST API call to a business endpoint followed by a separate Supabase RPC call does not satisfy atomicity. A `SECURITY DEFINER` function requires fixed search path, least privilege, validated caller ownership and a separate security review.

| Failure injection | Expected persisted outcome |
|---|---|
| Abort before commit | Neither state change nor outbox/pgmq message exists |
| Commit succeeds then API crashes | Durable event retained for consumer |
| Worker claims then crashes before recipient insert | Lease/visibility expiry reprocesses event |
| Worker inserts recipients then crashes before ACK | Retry hits unique recipient/event constraints, ACK eventually |
| Two workers claim same event | One lease owner at a time or equivalent claim logic, no duplicate recipient |
| Consumer is down for hours | Backlog retained; lag alert, resumes without event loss |
| Older version processed after newer one | Version check suppresses stale action/state regression |
| Poison event exceeds policy | DEAD/DLQ with reason and controlled manual replay, no infinite hot-loop |

## Deduplication and ordering contract

Persist event identity independent from delivery attempts, with `UNIQUE(entity_type,entity_id,transition_revision,event_type)`. For each recipient write `UNIQUE(event_id,recipient_principal_id,template_version)`. Retried fanout uses `INSERT ... ON CONFLICT DO NOTHING`. Use explicit state revision, not only `TYPE:bookingCode`. Keep unread/read status canonical in PostgreSQL. Do not mark an event DONE until *all* mandatory recipient writes are committed. Where partial fanout is possible, checkpoint per-recipient in DB and resume safely. Claim/retry error handling must not leave permanent CLAIMED state.

## Evidence and gate

Current `backend/database/pg.ts` supports PostgreSQL transactions; `020_email_outbox.sql` and `backend/services/email/outbox.ts` prove an existing worker pattern. Neither the notification outbox nor pgmq is deployed in the inspected migrations. Extension installation, provider plan and production permission are unverified.

**Recommendation:** approve Option A design subject to business criticality and load sign-off. **P0-02 stays OPEN until** a complete transition-by-transition transaction map, failure semantics, production topology, replay/runbook, permission contract, acceptance criteria and rollback/concurrency/crash tests are approved and executed in a test environment. Implementation PASS is out of scope.

**References:** [discovery](21_SUPABASE_DISCOVERY.md), [background ADR](26_ADR-004_BACKGROUND.md), https://supabase.com/docs/guides/queues/pgmq, https://supabase.com/docs/guides/queues/quickstart.
