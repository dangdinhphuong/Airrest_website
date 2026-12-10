# 13 — Remaining Risks, Decisions and Next Audit Gates

| ID | Mức độ | Rủi ro / evidence gap | Chủ trì đề xuất | Điều kiện đóng |
|---|---|---|---|---|
| R-01 | P0 | Chưa xác nhận deployed Supabase provider/plan, Auth, live policies, DB role ownership | Platform + Security | Read-only provider, catalog và grant audit được ký duyệt |
| R-02 | P0 | Anonymous Auth và custom JWT không có interoperability POC | Backend/Auth | Test signed JWT end-to-end trên staging, issuer/audience và principal mapping |
| R-03 | P0 | RLS GUC claim có thể bị SQL client giả mạo; quyền production chưa rõ | Security | Verified gateway trust boundary, deny direct SQL, exhaustive scope negatives |
| R-04 | P0 | Guest recovery, conversion và existing-account linking chưa có business decision | Product + Security | Phê duyệt proof-of-ownership và merge/recovery/revoke contract |
| R-05 | P0 | Transactional Outbox chưa tích hợp AIRREST business transitions thật | Backend | Per-event transaction map, integration test commit/rollback với production-like DB role |
| R-06 | P0 | Recipient Resolver / multi-recipient fanout, stale ordering và template dedupe chưa E2E | Backend + QA | Staging E2E cho các event booking/payment/cancel và nhiều actor |
| R-07 | P0 | Private Realtime channel không được kiểm thử | Frontend + Platform | Provider staging, join/deny/reconnect/refresh/revoke tests |
| R-08 | P1 | Backoff/jitter, poison replay, queue monitor và alert owner chưa triển khai | SRE + Backend | Runbook, SLO, on-call và retry/replay được duyệt |
| R-09 | P1 | Benchmark chỉ đo PostgreSQL trong Docker với overhead CLI | Performance/Platform | App-like staging load, pool metrics, p95 HTTP, benchmark thực plan |
| R-10 | P1 | Chưa đo quota/cost Supabase, connection, storage và retention | Product + Platform | Cost budget theo plan thật, retention và abuse policy |
| R-11 | P1 | Notification migration/legacy data và 13-actor permission matrix chưa thử | QA + Product | RTM trace và integration regression được review |
| R-12 | P1 | App server multi-replica Socket.IO/worker propagation chưa được chứng minh | Backend + Platform | Multi-node failure/reconnect test hoặc tài liệu single-node constraint |

## Quyết định cần chủ dự án phê duyệt

Định nghĩa kênh khôi phục guest identity khi mất session, quyền merge nhiều booking/account, thời gian giữ guest/notification, yêu cầu CAPTCHA/rate-limit, revocation window, trạng thái mandatory vs optional notification theo event, SLO backlog/event-to-inbox, mô hình support runbook và ngân sách Supabase plan.

## Independent audit checklist

1. Xác minh artifact POC và safety guard không trỏ production. Kiểm tra quyền thực thi `DROP SCHEMA` chỉ trong container được đánh label đúng.
2. Đọc `results.json` kèm source SQL để xác nhận assertion thật, đặc biệt claim spoof, claim race và benchmark.
3. Rà soát toàn bộ raw DB production catalog dưới quyền read-only được phê duyệt, không chạm cấu hình.
4. Kiểm tra bắt buộc shared `tx` giữa business mutation và outbox insert, audit worker role và partial fanout.
5. Mở độc lập staging Auth/Realtime sau khi có business/security approval. Không chuyển bất kỳ P0 nào sang CLOSED chỉ dựa vào PostgreSQL POC.

**Implementation readiness: NOT READY.** Independent technical audit là bước kế tiếp trước khi lập kế hoạch triển khai.

Tham chiếu [ADR revalidation](11_ADR_REVALIDATION.md) · [full outcomes](../../../research/notification-poc/evidence/results.json).
