# 07 — Failure Injection & Recovery

**Verdict:** 8/8 recovery tests PASS trên DB POC, cộng với 3 bài idempotency/ordering (`OB-010/017/018`) và tình huống pending (`OB-005/006`). Thử nghiệm dùng lỗi giả lập có điều khiển.

| ID | Failure injection | Kết quả trong DB POC |
|---|---|---|
| OB-008 | Giả lập worker crash trước INSERT và hết lease | Worker kế tiếp claim lại, inbox 1 row |
| OB-009 | Đã ghi inbox nhưng chưa ACK | Reclaim không duplicate row và ACK thành DONE |
| OB-010 | Reprocess cùng event | Unique event+recipient giữ một row |
| OB-011 | Hai worker đồng thời claim | Một worker nhận event trong lease, không duplicate claim |
| OB-012 | Stop rồi start **chỉ DB container POC** | Event pending được xử lý khi DB khôi phục |
| OB-013 | Giả lập template processor thất bại | RETRY rồi xử lý thành công |
| OB-014 | Giả lập resolver thất bại | Event RETRY, không có inbox sai người nhận |
| OB-015 | Ép lease quá hạn | Worker khác reclaim, event DONE |
| OB-016 | Retry vượt maxAttempts=3 | Trạng thái DEAD, inbox 0 |
| OB-017 | Payment callback lặp | Stable idempotency key chỉ sinh 1 outbox row |
| OB-018 | Event version cũ đến sau version mới | Business revision mới không bị ghi đè |

## Cách đánh giá

Các test đo state bằng SQL ngay sau injection và sau recovery, được ghi PASS/FAIL trong [results.json](../../../research/notification-poc/evidence/results.json). `OB-012` dùng `docker stop/start` riêng `airrest_notification_poc001_db` có guard, không restart AIRREST. `OB-011` giới hạn hai worker vào cùng nhóm sự kiện để kiểm tra claim competition.

**Phân biệt:** `OB-008/009` mô phỏng worker crash bằng bỏ ACK, timeout lease và claim lại. `OB-013/014` giả lập lỗi bằng thao tác trạng thái RETRY. Chưa kill process consumer độc lập, chưa mô phỏng mất kết nối Supabase, network fault, người nhận đa cấp hoặc replay dưới tải sustained.

## Chỉ số và hạn chế

Benchmarks riêng đạt 100/100 và 1.000/1.000 event DONE có đúng số inbox tương ứng. Điều này kiểm chứng không mất/trùng trong hai tập thử. Trạng thái cuối POC còn có thể chứa PENDING/PROCESSING/RETRY cố ý từ các failure cases, nên chỉ số backlog toàn DB không đồng nghĩa lỗi benchmark. Cần xem [final DB state](../../../research/notification-poc/evidence/results.json) theo từng status.

Chưa thu thập thời gian khôi phục end-to-end theo SLO, dead-letter alert route, safe replay history và tài liệu vận hành on-call. Mọi kết luận chỉ áp dụng cho logical PostgreSQL pattern.

Tham chiếu [Outbox report](06_TRANSACTIONAL_OUTBOX_POC_REPORT.md) · [worker ADR](../26_ADR-004_BACKGROUND.md).
