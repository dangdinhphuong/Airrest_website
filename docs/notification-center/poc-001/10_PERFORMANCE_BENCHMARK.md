# 10 — Performance Benchmark

**Phạm vi:** PostgreSQL 16 cục bộ, Docker `--network none`, POC driver Node.js trên Windows. Các phép đo gồm chi phí `docker exec psql` và vòng lặp worker mô phỏng. Mẫu nhỏ, một lần chạy được lưu trong [results.json](../../../research/notification-poc/evidence/results.json).

## Thông lượng và latency

| Batch | Workers | Processed / Total | Inbox unique | Throughput | p50 event→inbox | p95 | p99 |
|---|---:|---:|---:|---:|---:|---:|---:|
| 100 events | 1 | 100/100 | 100 | 81.19/s | 822.3 ms | 823.2 ms | 823.2 ms |
| 1.000 events | 2 | 1000/1000 | 1000 | 143.34/s | 3736.5 ms | 6386.7 ms | 6387.4 ms |

Các percentile được tính bằng `notification_inbox.created_at - notification_outbox.created_at` cho mỗi recipient trong batch. Đây là **thời gian chờ và xử lý đến lúc lưu inbox** của test runner, không bao gồm client HTTP, network, Realtime hoặc hiển thị badge. `processed == done == inbox` cho hai batch. Không suy luận exactly-once delivery từ số đo.

## Đồng thời và tài nguyên

| Mức concurrency | PostgreSQL RLS query thành công | Wall clock |
|---|---:|---:|
| 10 simulated clients | 10/10 | 3.2445 s |
| 50 simulated clients | 50/50 | 17.0592 s |

Mỗi “client” là `docker exec psql` chạy truy vấn `SELECT count(*)` theo role/claim test. Không tương đương 10/50 browser, HTTP keepalive hay Supabase Realtime channel. Đo một query unread gồm cả overhead spawn lệnh khoảng **415.6 ms**. Docker stats snapshot báo CPU **0.04%** và RAM DB **22.72 MiB** tại thời điểm lấy mẫu, không phản ánh đỉnh CPU, tiêu thụ tổng hệ thống hay chi phí network.

## Consistency counters và phạm vi thiếu

Tại thời điểm hoàn tất test run đã đo được 0 `duplicateRecipientPairs`, 0 `doneWithoutInbox` và 0 `deadWithInbox`. Trạng thái DEAD có chủ đích để kiểm thử poison-event. Một lần đo không thể chứng minh hệ thống không bao giờ mất event trong môi trường production.

Đợt này không chạy 100 concurrent clients, 10.000 events hoặc endurance test trên ứng dụng đang hoạt động để tránh chiếm tài nguyên không cần thiết. Chưa đo P95 GET REST, thời gian hồi phục trực tiếp, Supabase quota/plan, network, WAL growth, DB pool saturation, lock/wait profile hoặc tải thực của AI/chatbot.

**Gate F: PARTIAL PASS** ở mức benchmark có số liệu và phù hợp tài nguyên POC. Cần staging-like benchmark riêng với baseline và SLO được phê duyệt trước khi công bố giới hạn production.

Evidence [results.json](../../../research/notification-poc/evidence/results.json) · [log](../../../research/notification-poc/evidence/sanitized-runtime.log).
