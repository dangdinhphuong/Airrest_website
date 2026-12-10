# 09 — End-to-End POC

**Verdict: PARTIAL.** `E2E-DB` PASS, `E2E-HTTP` BLOCKED.

## Luồng được thực thi bằng database driver

```mermaid
flowchart LR
  A[State transition] --> B[Single SQL transaction]
  B --> C[Durable outbox]
  C --> D[Worker claim lease]
  D --> E[Idempotent inbox insert]
  E --> F[Client-role RLS query]
  F --> G[Unread / mark-read]
```

Trong PostgreSQL POC, business transition và outbox commit/rollback cùng transaction (`OB-001..004`). Worker claim qua SKIP LOCKED, retry và write inbox (`OB-005..016`). Guest A đọc inbox theo subject mô phỏng, lấy unread count, mark-read (`GI-001/014/015`). `E2E-DB` xác minh một truy vấn end-to-end tổng hợp sau xử lý.

## Bước chưa có runtime evidence

| Bước | Trạng thái |
|---|---|
| HTTP guest login hoặc guest booking code challenge thực | BLOCKED, không gọi AIRREST production |
| Mapping account/guest và recipient resolver từ business model thật | BLOCKED, recipient đã được gán trực tiếp vào fixture |
| Template processor render nội dung theo 47 template | BLOCKED, POC dùng placeholder `POC_TEMPLATE` |
| Supabase Broadcast signal và private topic access | BLOCKED, provider không tồn tại trong POC |
| UI notification bell, click/deep-link, multi-tab, reconnect | BLOCKED, cần staging web/API |
| Email/push provider và đa recipient | BLOCKED, chưa có adapter thật |
| 13 actor và các event ngoài mẫu | Chưa thử, cần integration matrix trong staging |

**Gate E:** chỉ có DB path PASS, luồng giao diện/HTTP/provider chưa được nghiệm thu. Kịch bản chuyển booking/payment/cancel trong POC chưa tương đương cùng nghiệp vụ trong AIRREST đang chạy.

Xem [results.json](../../../research/notification-poc/evidence/results.json), [event catalog](../04_NOTIFICATION_EVENT_CATALOG.md), [API contract](../13_API_CONTRACT.md), [ADR-002](../24_ADR-002_OUTBOX_VS_QUEUES.md).
