# ADR-004 — Notification Background Processing

**Date:** 2026-12-09 · **Status:** PROPOSED · **Scope:** cost/resource-conscious operation

## Evidence and selection

`backend/api/server.ts` currently schedules periodic booking, check-in, shuttle, support and delay sweeps in its Node process and starts `startEmailWorker()`. The email worker claims PostgreSQL rows using a lease and `FOR UPDATE SKIP LOCKED` (`backend/services/email/outbox.ts`). This proves a reusable runtime pattern and deploy footprint for **Option A outbox**. It does not prove a notification worker exists yet or that hosted Supabase Cron/Queues are enabled.

**Proposed decision:** implement a small notification consumer within the **existing backend runtime** using the existing DB transaction/worker idiom. No extra service or infrastructure for MVP. Only if measured starvation, scaling isolation or outage requirements demand it, evaluate a dedicated worker or Supabase-native scheduler. Include backpressure so AI requests, WebSockets and notification dispatch do not starve the API.

| Choice | Pros | Risks / prerequisite | Design position |
|---|---|---|---|
| Existing backend worker (`setInterval`/loop) | Lowest new cost, uses `pg`, existing deployment, direct SQL access | Stops when API stops, retry and health monitoring, multiple replicas require safe claims | **Preferred** for initial design |
| Supabase Cron / `pg_cron` | Managed schedule in current PostgreSQL, run history, SQL/function/HTTP invocation | Extension must be enabled, credentials/least privilege, concurrency and billing constraints | Optional trigger/maintenance after verification |
| Supabase Edge Function | Scalable HTTP consumer and no always-on separate host | New deployment/auth, invocation/runtime quotas, network calls and duplicate invocation | Optional after workload proof |
| Supabase Queues + consumer | Queue lease/visibility behavior, PostgreSQL durability | Queue by itself does not execute consumers. Need poller/Edge/Cron/job | Conditional on ADR-002 Option B |
| PostgreSQL database function | Atomic transactional work and small operations | External API delivery inside DB transaction is unsafe, long transaction/permissions impact | Appropriate for atomic enqueue/resolver primitives, no long-running consumer |

## Operation contract

- Claim bounded batches using row locks/lease, process in bounded concurrency, and commit recipient fanout before ACK. Do not keep DB transaction open around slow email/network calls.
- Worker must survive deployment restarts and multiple instances through idempotent recipient unique keys, lease expiry, retry with jitter/backoff, DEAD state after approved max attempts and controlled replay.
- Collect backlog depth, oldest pending age, processing duration, retry/DEAD counts, commit-to-inbox lag, failed authorizations, and database pool saturation. Define SLO, thresholds, paging owner and runbook before launch.
- Reserve DB connection budget for API. Rate-limit fanout per batch and entity. Stop gracefully without losing lease state, monitor saturation under concurrent photo/AI/chat workloads if relevant to deployed process.
- Separation of duties: server-only service DB role may claim/ACK work. Browser/anon/authenticated API role cannot inspect queues, dead letters or audit rows.
- Retention and archival policies for ledger, messages, attempts and notifications need product/security review. No entitlement/cost assertion can be made without actual Supabase plan/usage data.

## Gate

Evidence of active worker scheduling, DB grants, safe claim SQL, retry/replay handling, concurrent worker tests, crash injection, backlog restoration and production operational ownership is needed. No worker or scheduler has been deployed by this documentation task.

**References:** [ADR-002](24_ADR-002_OUTBOX_VS_QUEUES.md), [discovery](21_SUPABASE_DISCOVERY.md), https://supabase.com/docs/guides/cron, https://supabase.com/docs/guides/queues.
