# AIRREST-BOARDING-SCAN-002 — Executive summary

**Ngày kiểm chứng:** 2026-12-10  
**Verdict:** **PARTIAL PASS — HOLD triển khai production**

Quét thẻ lên tàu đã được sửa và kiểm thử bằng Chrome/Playwright trên 10 ảnh tổng hợp, không chứa dữ liệu hành khách thật. Cả 10 trường hợp đều xử lý **an toàn theo hành vi kỳ vọng** sau sửa, so với 1/10 ở baseline. Trong 9 ảnh có thông tin chuyến bay, **7/9 trích xuất đúng số hiệu**, **2/9 (ảnh 08–09) vẫn OCR sai `ZZ` thành `Z7`** và được chuyển qua màn hình xác nhận. Ảnh thứ 10 bị từ chối đúng. Không có lần tra cứu chuyến bay nào trước khi xác nhận trong 9 ca có dữ liệu.

| Hạng mục | Trước | Sau | Nhận định |
|---|---|---|---|
| Barcode BCBP đọc được | 6/6 | 6/6 | PASS |
| Barcode giữ nguyên `ZZ090x` khi hiển thị | 0/6 | 6/6 | PASS |
| OCR 07–09 trích xuất **chính xác** | 0/3 | 1/3 | PARTIAL |
| OCR 08–09 yêu cầu kiểm tra, sửa tay | Không có cổng xác nhận an toàn | 2/2 | SAFE FALLBACK |
| Tra cứu trước khi xác nhận ở luồng mới | Chưa ghi nhận số đo request baseline | 0/9 | PASS trên bộ ảnh mới |
| Ảnh không phải boarding pass | 1/1 từ chối | 1/1 từ chối | PASS |
| Chrome E2E theo tiêu chí an toàn | 1/10 | 10/10 | PASS trên dataset |

Các thay đổi chính nằm ở `apps/web/src/lib/bcbp.js`, `ocr.js`, `ticketText.js`, màn hình `ScanTicket.jsx`, `Home.jsx` và `backend/services/chat/ticket.ts`. Barcode giữ số 0 trong số hiệu gốc, lookup có giá trị riêng, OCR thận trọng với ký tự dễ nhầm, người dùng chọn chặng/sửa thông tin trước tra cứu, AI fallback nhận dữ liệu cấu trúc đã tối thiểu hóa. Lỗi phản hồi camera đến muộn ghi đè màn hình xác nhận đã được tái hiện, sửa và kiểm tra riêng.

**Chứng cứ:** `reports/boarding_pass_scan_qa_2026-12-09.json`, `reports/boarding_pass_scan_after_2026-12-09.json`, `scripts/benchmark-boarding-ocr-results.json`, `tests/boarding-pass-camera-race.qa.cjs`, ảnh màn hình trong `docs/boarding-pass-scanner/screenshots/`.

**Giới hạn:** OCR 08/09 vẫn sai; số đo OCR mới chạy ít mẫu; CPU và toàn bộ RSS chưa được đo; camera vật lý và trình duyệt di động thật chưa được nghiệm thu. Frontend build và 52 unit test đạt, nhưng typecheck backend toàn cục còn lỗi tại các phần thanh toán, vision và test khác. Đánh giá independent review được ghi ở `10_FINAL_REPORT.md` sau khi hoàn tất. Không thay đổi database/production và không commit/push.

Chi tiết nguồn gốc lỗi, hợp đồng dữ liệu, benchmark, quyền riêng tư và kết quả theo ca lần lượt có trong các báo cáo `01`–`10` cùng thư mục.
