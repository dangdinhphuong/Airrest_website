# AIRREST-BOARDING-SCAN-002 — Hiệu năng trước/sau

**Nguồn số đo thực:** `scripts/benchmark-boarding-ocr-results.json` (ngày 2026-12-09) và hai JSON Chrome E2E ngày 2026-12-09/10. Các lượt đo được chạy cục bộ bằng Chrome headless trên Windows. **Mỗi ca chỉ được đo một lần trong từng phase**, có cold/warm worker không đồng nhất. Không báo cáo p95/p99 hay suy luận hiệu năng sản phẩm trên các máy khác từ mẫu này.

## Thời gian riêng của OCR engine

| Ảnh | Baseline (ms) | Sau sửa (ms) | OCR flight sau sửa | Nhận xét |
|---|---:|---:|---|---|
| 07 OCR-only | 1523 | 2628 | Có `ZZ0905` trong kết quả crop bổ sung | Chính xác hơn, chậm hơn do lần OCR phụ |
| 08 barcode không phải BCBP | 1042 | 992 | `Z70906` | OCR vẫn sai |
| 09 barcode bị che | 1003 | 1028 | `Z70901` | OCR vẫn sai |
| 10 ảnh không phải vé | 566 | 527 | Không có flight | Từ chối |

Ở ảnh 07, xử lý thêm crop trái 60% khi lần OCR đầu chỉ nhận `770905` đã bổ sung ứng viên `ZZ0905`. Chênh lệch 1.105 ms trong một lần chạy không chứng minh xu hướng trên tập ảnh khác. Các phép thử PSM 3, 6, 7, 8, 11, 13 và một số ROI được ghi ở `04_OCR_ENGINE_BENCHMARK.md`. Engine vẫn là Tesseract.js 7, tiếng Anh, OEM LSTM và PSM 6.

## Thời gian luồng Chrome E2E, gồm cả tương tác xác nhận

| Ảnh | Baseline (ms) | Sau sửa (ms) |
|---|---:|---:|
| 01 | 1642 | 1844 |
| 02 | 1602 | 1587 |
| 03 | 2093 | 1709 |
| 04 | 1535 | 1677 |
| 05 | 1610 | 1665 |
| 06 | 1571 | 1671 |
| 07 | 20746 | 7257 |
| 08 | 6704 | 5684 |
| 09 | 6375 | 5900 |
| 10 | 7687 | 5341 |

Các số liệu này **không đồng nhất về nghiệp vụ**: baseline cho phép tự điền/tra cứu ngay, phiên bản mới hiển thị màn hình xác nhận và trong test tự động sửa thông tin ảnh 08–09. Chúng phản ánh thời gian script trên máy kiểm thử, không phải SLA hay độ trễ khi hành khách thật tự đọc và chỉnh sửa vé.

## AI fallback và tài nguyên

- Baseline có request AI ở 07 và 10, tổng **2/10** ca. Phiên bản mới **0/10** ca trong dataset, vì 07 đã lấy được OCR candidate còn 10 không đủ dữ liệu an toàn để gửi tới AI. Điều này không xác minh hoạt động của AI trên tập trường hợp khác.
- Theo worker benchmark, `performance.memory.usedJSHeapSize` tại các điểm lấy mẫu after cho 07–10 lần lượt khoảng **27/46/21/24 MiB**. Đây chỉ là JavaScript heap của renderer tại một thời điểm, **không phải** peak RAM hay tổng bộ nhớ của WASM/worker/Chrome.
- **Chưa đo đáng tin cậy** CPU, process RSS, memory peak, latency riêng decoder barcode, AI inference trên dữ liệu hợp lệ, p50/p95/p99. Không có kết luận về mobile compatibility từ các số liệu desktop này.
- JS production bundle hiện được Vite cảnh báo có chunk gần 990 kB trước gzip. Build PASS, chưa có phân tích tác động riêng của thay đổi scanner tới bundle tổng.

CSV từng ca nằm tại `benchmark_comparison.csv`. Các số đo này là bằng chứng khảo sát ban đầu, chưa đủ đóng Gate E hiệu năng ở production.
