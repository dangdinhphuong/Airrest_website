# 06 — Transactional Outbox Feasibility

**Verdict: CONDITIONALLY FEASIBLE** cho nguyên lý PostgreSQL. **18/18 OB PASS** trong DB POC độc lập. Gồm 10 test nghiệp vụ/outbox và 8 test recovery.

## Bằng chứng giao dịch

| Test | Đầu vào / lỗi cố ý | Điều được xác minh |
|---|---|---|
| OB-001 | State transition hợp lệ và INSERT event trong cùng `BEGIN…COMMIT` | State + event commit đồng thời |
| OB-002 | Transition không đạt guard và transaction bị exception | Không có event, state giữ nguyên |
| OB-003 | Unique key outbox bị trùng | Outbox insert rollback cả business update |
| OB-004 | `ROLLBACK` chủ động | Không có business change hoặc event mới |
| OB-005/006 | Worker dừng rồi resume | Pending được lưu bền vững và xử lý sau |
| OB-007 | Concurrent reader khi transaction khác chưa commit | Event chưa commit không đọc được, rollback xóa event |

Số trạng thái **trước/sau** của `OB-001..007` nằm trong [database-evidence.json](../../../research/notification-poc/evidence/database-evidence.json). Trạng thái sau commit còn được kiểm bằng truy vấn, không chỉ dựa trên exit code.

## Thiết kế đã thử

`notification_outbox` chứa `event_id`, `aggregate_id`, `aggregate_version`, `event_type`, `recipient_id`, `tenant_id`, `idempotency_key`, `status`, `attempt_count`, `available_at`, `lease_until`, `processing_owner`, `created_at`, `processed_at`, `last_error`, `payload`. Index due-status và unique event/transition/idempotency bảo vệ tính nhất quán. `notification_inbox` có unique `(event_id,recipient_id)` và `read_at`.

Worker mô phỏng dùng `FOR UPDATE SKIP LOCKED`, lease 5 giây, claim theo batch và ack sau transaction chèn inbox. Crash sau INSERT trước ACK được xử lý bằng `ON CONFLICT DO NOTHING`. Retry có trạng thái RETRY/DEAD. Mọi thao tác chạy trên container POC.

## Những điểm chưa giải quyết

- **Business integration:** AIRREST `withTransaction(tx)` cần gắn một outbox insert bắt buộc vào từng transition thật. Source hiện tại có email outbox pattern nhưng chưa có notification outbox mới.
- **Ordering:** `OB-018` xác nhận worker không sửa business row mới hơn. Chưa thử chặn hiển thị notification stale theo revision trong UI.
- **Fanout:** POC mỗi event có đúng một recipient, chưa thử fanout đa principal, partial success hoặc template_version uniqueness.
- **Backoff:** test retry trạng thái và giới hạn số lần, chưa có exponential jitter hoặc vận hành DLQ/replay dashboard thật.
- **External notification:** chưa gửi email/push, chưa có duplicate suppression bên provider ngoài DB.
- **Supabase pgmq:** chưa cài/enable/test extension. Option B đang unverified.
- **Permission & cost:** chưa có production grant audit, DB connection budget và plan entitlement.

**P0-02 vẫn OPEN** cho tới khi thiết kế transaction từng event, quyền production, monitoring, replay và independent integration audit được xác nhận. Không có bằng chứng exactly-once delivery toàn hệ thống.

Evidence [run.mjs](../../../research/notification-poc/scripts/run.mjs) · [schema](../../../research/notification-poc/db/001_schema.sql) · [results.json](../../../research/notification-poc/evidence/results.json) · [ADR-002](../24_ADR-002_OUTBOX_VS_QUEUES.md).
