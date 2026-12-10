# Performance, Capacity & Operating Model

## Supabase resource and cost revision

The earlier E/F/U model remains a **planning assumption**. It must be expanded for Supabase-backed architecture using database size/index/WAL, `pg` pool concurrency, outbox queue depth, worker lease retries, replication/publication load if Postgres Changes is enabled, private Broadcast message count/channel joins, Auth monthly active user volume from anonymous enrollment, Edge/Cron/Queues overhead if adopted, and provider egress/retention. **AIRREST's subscription, quotas, active endpoint classification and usage were not confirmed. Do not present any plan limit or zero-cost claim as measured fact.** [Discovery](21_SUPABASE_DISCOVERY.md).

Compare Option A outbox on current PostgreSQL and existing in-process worker with Option B pgmq under identical E/F burst and failure-replay scenarios. Measure `p50/p95/p99` commit-to-recipient, oldest event age, duplicate recipient rate (must be zero), reclaim count, DEAD rate, DB CPU/IO/pool saturation, extra WAL/rows per event and impact on existing booking/payment latency. Simulate one- and multi-process backend and loss of consumer for one hour. Measure whether Socket.IO covers current topology; benchmark Supabase Broadcast/Postgres Changes only after identity and RLS security gates pass. [ADR-002](24_ADR-002_OUTBOX_VS_QUEUES.md) · [ADR-003](25_ADR-003_REALTIME.md) · [ADR-004](26_ADR-004_BACKGROUND.md). **No performance measurement executed.**
*Dấu chứng cứ* — VERIFIED là hành vi có đường code trực tiếp. PROPOSED là thiết kế cần phê duyệt. UNKNOWN chưa đủ bằng chứng runtime. Các đường dẫn dưới đây tương đối từ repository root `E:/Airrest_website`. Báo cáo khảo sát tĩnh tại 2026-12-09. Không có truy vấn dữ liệu production hoặc benchmark.

## Scenario model (ASSUMPTION only)
Let `E` = committed business events/min, `F` = eligible recipient count/event, `U` = concurrent websocket users. Notification inserts/min = `E × F`. Growth/day ≈ `1440 × E × F × S` bytes for average row footprint `S`. Sample `S=1200B` is a planning assumption incl. indexes.

| Scenario | Events/min E | Fanout F | Concurrent U | Recipients/min | Rows/day | Data/day @1.2KB |
|---|---|---|---|---|---|---|
| Normal (assumption) | 10 | 2 | 50 | 20 | 28,800 | ~35 MB |
| Peak (assumption) | 60 | 3 | 250 | 180 | 259,200 | ~311 MB |
| Burst 5 min (assumption) | 300 | 4 | 600 | 1,200 | 6,000 in 5m | ~7.2 MB in 5m |


## Performance strategy
- Postgres unique event and recipient insert, keyset index `(account_id,created_at DESC,id DESC)`, separate cheap unread query. Batch fanout and claims `SKIP LOCKED` to avoid lock storms.
- Socket.IO rooms count roughly U; payload IDs only. Client dedupe and debounce count refresh. REST fallback on reconnect.
- Bound UI to 30/page, max 100. Query count should be scoped and measured under index-only opportunities.
- Worker processing lease+backoff, max attempts TBD. Isolate resource budget from Ollama in Docker Desktop; watch host memory, CPU, disk I/O and connection count.
- Existing in-process email worker can guide concurrency pattern, but must not be assumed durable event source.
- Retention proposed 90d, partition/archive only if observed growth supports it. Peak math above is a thought experiment, not benchmark.

## Proposed NFR measurement plan
| Metric | Draft target | Collection |
|---|---|---|
| Event→DB persist p95 | ≤2 s normal | event occurred_at vs recipient created_at |
| Commit→socket signal p95 | ≤5 s normal | server and browser marks |
| Unread-count p95 | ≤300ms | k6 endpoint tagged |
| List p95 | ≤500ms for 30/page | k6 scoped account mix |
| Recovery p95 | ≤10s after reconnect | browser e2e offline toggle |
| Duplicate after retry | 0 per event/recipient | forced duplicate and concurrent workers |
| Cross scope access | 0 leaked items | multi-tenant adversarial e2e |
| Monthly availability | 99.5% draft | health/dashboard uptime |


## Test plan only
Run normal→peak→burst staged k6 in disposable test environment with seeded multi-hotel/payer and AI concurrent load. Measure P50/P95/P99, DB query plan, locks, memory, CPU, socket disconnects, event lag, dead-letter. Test Cloudflare Tunnel websocket compatibility separately. No load test was executed during this analysis.
