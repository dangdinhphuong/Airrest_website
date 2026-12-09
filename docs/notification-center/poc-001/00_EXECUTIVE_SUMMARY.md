# AIRREST Notification Center — POC-001 Executive Summary

**Ngày thực hiện:** 2026-12-09. **Verdict: PARTIAL PASS. Implementation readiness: NOT READY.** Phạm vi là thử nghiệm kỹ thuật độc lập, với dữ liệu giả lập và PostgreSQL 16 cách ly.

## Kết quả kiểm thử

| Thành phần | PASS | FAIL | BLOCKED | Kết luận |
|---|---:|---:|---:|---|
| Guest Identity / API/Auth | 3 | 0 | 4 | PARTIAL |
| Guest RLS theo claim mô phỏng | 10 | 0 | 0 | PASS trong PostgreSQL POC |
| Guest Session | 0 | 0 | 4 | BLOCKED |
| Transactional Outbox | 10 | 0 | 0 | PASS trong PostgreSQL POC |
| Worker Recovery | 8 | 0 | 0 | PASS trong PostgreSQL POC |
| Supabase Realtime | 0 | 0 | 1 | BLOCKED |
| End-to-End | 1 | 0 | 1 | PARTIAL |
| Performance | 4 | 0 | 0 | PASS ở mức thử nghiệm |
| **Tổng** | **36** | **0** | **10** | **PARTIAL PASS** |

**P0-01 Guest Identity: OPEN.** Thử nghiệm sở hữu hàng dữ liệu và các hạn chế quyền trên role POC đã đạt 13 kịch bản GI; chưa có Supabase Anonymous Sign-In thật, JWT thật, quản lý phiên, migration/link account, kiểm tra role production hay realtime authorization. PostgreSQL session GUC do test driver đặt có thể bị giả mạo bởi client có quyền SQL, vì vậy không chứng minh bảo mật Supabase Auth.

**P0-02 Transactional Outbox: OPEN, phương án PostgreSQL khả thi có điều kiện.** Có bằng chứng atomic commit/rollback, durable pending, SKIP LOCKED, lease recovery, retry/DEAD và recipient idempotency trên DB POC. Chưa có tích hợp AIRREST notification worker thật, kiểm thử quy trình cho mọi event, quyền production, SLO vận hành và independent audit.

**Hiệu năng đo tại POC:** 100 event/1 worker đạt 81.19 event/s, 1.000 event/2 worker đạt 143.34 event/s; không có mất/trùng inbox trong hai batch đó. Số liệu bao gồm chi phí khởi tạo nhiều lệnh `docker exec`, không dùng để dự đoán tải Supabase Cloud hoặc thời gian đáp ứng API.

Môi trường là container `airrest_notification_poc001_db`, network `none`, không publish port, chỉ dùng image `postgres:16-alpine` có sẵn. Không triển khai tính năng Notification Center vào ứng dụng đang chạy.

## Evidence và báo cáo

- [Kết quả máy đọc được](../../../research/notification-poc/evidence/results.json), [log đã lọc](../../../research/notification-poc/evidence/sanitized-runtime.log), [môi trường](../../../research/notification-poc/evidence/environment-manifest.json), [trạng thái DB trước/sau](../../../research/notification-poc/evidence/database-evidence.json).
- [Báo cáo tổng kết & acceptance gates](14_FINAL_REPORT.md), [biện pháp an ninh](04_RLS_SECURITY_TEST_REPORT.md), [outbox](06_TRANSACTIONAL_OUTBOX_POC_REPORT.md), [benchmark](10_PERFORMANCE_BENCHMARK.md), [rủi ro tồn dư](13_REMAINING_RISKS.md).

**Gate A an toàn môi trường:** đủ bằng chứng cấu hình cách ly POC. **Gate B, D, E:** chưa đạt. **Gate C:** đạt về nguyên lý PostgreSQL POC, chờ kiểm chứng tích hợp. **Gate F:** đã có số đo giới hạn. **Gate G:** chưa có thay đổi có chủ đích tới production; cần rà soát độc lập trước khi triển khai.
