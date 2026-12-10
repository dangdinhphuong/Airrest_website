# 11 — ADR Revalidation after Runtime POC

**Ngày:** 2026-12-09. Các ADR gốc vẫn ở trạng thái đề xuất; báo cáo này bổ sung bằng chứng POC và trạng thái quyết định kỹ thuật để trình independent audit. Không có quyết định production được phê duyệt tự động.

## ADR-001 — Guest Identity

- **Previous decision:** Ưu tiên đánh giá Supabase Anonymous Sign-In, tạm giữ JWT ứng dụng hiện tại.
- **Runtime evidence:** `GI-001..010/013..015` PASS trong RLS/ownership DB POC. `GI-011/012/016..020` và `AUTH-001` BLOCKED.
- **Compatibility:** AIRREST hiện dùng custom HS256 JWT + booking-scoped guest JWT. Chưa có SDK/Auth bridging.
- **Security:** Claim GUC trong POC có thể bị SQL-capable client thay đổi; chưa có signed JWT và live RLS/grant audit.
- **Performance:** RLS query mô phỏng chạy 10/10 và 50/50 clients, chưa đo Supabase Auth cost.
- **Risks:** Recovery, stale claim, account merge, privilege escalation, abuse.
- **Alternatives:** Server-side guest grant với app JWT hiện tại; nghiên cứu Anonymous Sign-In khi có provider test.
- **Final recommendation:** Giữ mô hình hiện hữu cho tới khi có kiểm chứng identity mapping và lifecycle.
- **Remaining constraints:** Business approval cho recovery/linking, staging Auth, review toàn bộ RLS.
- **Decision status:** **BLOCKED** cho Anonymous Sign-In thật.

## ADR-002 — Transactional Outbox vs Supabase Queues

- **Previous decision:** Option A (PostgreSQL outbox + backend worker), Option B `pgmq` conditional.
- **Runtime evidence:** `OB-001..018` PASS, đo commit/rollback, lock/lease, retry, DEAD, idempotency và synthetic load.
- **Compatibility:** `withTransaction(tx)` và email outbox worker có sẵn trong source AIRREST; notification worker mới chưa tích hợp.
- **Security:** Outbox admin/claim chạy server-only, DB grants production chưa audit.
- **Performance:** Hai batch 100/1.000 event PASS; throughput POC chỉ có giá trị baseline máy local.
- **Risks:** Service crash, partial multi-recipient fanout, stale version, backlog và operations on-call.
- **Alternatives:** `pgmq` trong cùng SQL transaction nếu extension thực sự available và consumer được triển khai.
- **Final recommendation:** **Option A** phù hợp kỹ thuật trong POC, tiếp tục thiết kế transaction map và integration worker.
- **Remaining constraints:** Không có pgmq test, plan/cost và permission audit, SLA vận hành hoặc independent integration E2E.
- **Decision status:** **CONDITIONALLY FEASIBLE**.

## ADR-003 — Realtime

- **Previous decision:** Database authoritative, Supabase Private Broadcast có điều kiện; Socket.IO hiện có.
- **Runtime evidence:** `RT-001` BLOCKED, chưa có Supabase Realtime server.
- **Compatibility:** Custom JWT / Socket.IO hiện tại hoạt động theo source, token compatibility với private channel chưa chứng minh.
- **Security:** Chưa kiểm chứng policy `realtime.messages`, topic guessing, role revoke.
- **Performance:** Không đo channel latency, concurrent connections, quota.
- **Risks:** Missed push, stale permissions, multi-tab divergence.
- **Alternatives:** Dùng Socket.IO hiện có + authenticated REST re-sync, hoặc Postgres Changes khi kiểm chứng được RLS/publication.
- **Final recommendation:** Giữ REST source-of-truth và cách phát tín hiệu đang dùng; đánh giá Broadcast trên staging.
- **Remaining constraints:** Auth interoperability, RLS, provider plan, reconnect testing.
- **Decision status:** **BLOCKED** với Supabase-native Realtime.

## ADR-004 — Background Processing

- **Previous decision:** Tận dụng background worker hiện có của backend.
- **Runtime evidence:** `OB-005..016` kiểm chứng worker script độc lập bằng lease, concurrency, retry; chưa chạy notification worker trong Express.
- **Compatibility:** Email worker `SKIP LOCKED`/scheduler trong AIRREST là tiền lệ có thể tái sử dụng.
- **Security:** Worker cần server-only DB role, retry/replay giới hạn quyền.
- **Performance:** Synthetic throughput và concurrency có số đo; chưa có production pool saturation.
- **Risks:** Đồng tải AI/chat với worker, crash starvation, multiple replicas và cảnh báo backlog.
- **Alternatives:** Dedicated worker khi cần isolation, Supabase Cron/Edge/Queues nếu có bằng chứng vận hành.
- **Final recommendation:** Worker trong backend là khởi điểm phù hợp để tích hợp và stress test staging.
- **Remaining constraints:** Monitoring/alerting, graceful shutdown, deploy topology, connection budget.
- **Decision status:** **CONDITIONALLY FEASIBLE**.

## ADR-005 — RLS/Recipient Isolation

- **Previous decision:** Express API kiểm soát truy cập, Supabase anonymous và direct browser DB access chờ full RLS audit.
- **Runtime evidence:** 13 kịch bản GI liên quan DB PASS trên policy POC. Không có read-only audit production catalog.
- **Compatibility:** Direct `pg` hiện hữu có thể dùng DB user đặc quyền; role thực tế chưa biết.
- **Security:** GUC spoof, owner/BYPASSRLS và thiếu provider JWT verifier là blocking risks.
- **Performance:** Read/query simulated clients thành công, không đo hosted RLS.
- **Risks:** Cross-tenant IDOR qua API, SECURITY DEFINER, permissive policies, revoked stale cache.
- **Alternatives:** Server-side Express authorization kèm least-privilege DB role; thêm audited RLS layer sau khi design được duyệt.
- **Final recommendation:** Giữ deny-by-default ở API và thực hiện read-only production catalog audit trước mọi bật Anonymous/Auth/Realtimes.
- **Remaining constraints:** Toàn bộ exposed tables/views/functions/grants và partner/admin scope matrix.
- **Decision status:** **BLOCKED** về an ninh production.

**Tổng kết:** ADR-002/004 CONDITIONALLY FEASIBLE, ADR-001/003/005 BLOCKED. [ADR gốc 001](../23_ADR-001_GUEST_IDENTITY.md) · [002](../24_ADR-002_OUTBOX_VS_QUEUES.md) · [003](../25_ADR-003_REALTIME.md) · [004](../26_ADR-004_BACKGROUND.md) · [005](../27_ADR-005_RLS_ISOLATION.md) · [JSON evidence](../../../research/notification-poc/evidence/results.json).
