# AIRREST-BOARDING-SCAN-002 — Kết quả kiểm thử

**Môi trường:** Windows, Chrome headless thông qua Playwright, frontend Vite `http://127.0.0.1:5174`; dữ liệu tổng hợp cố định tại `AIRREST_Boarding_Pass_Test_Images/expected_results.csv`. Không gửi ảnh ra server OCR bên ngoài. Ngày chạy cuối 2026-12-10.

## So sánh baseline và bản đã sửa

| Ảnh | Kỳ vọng | Baseline | Sau sửa, trước xác nhận | Verdict sau sửa |
|---|---|---|---|---|
| 01 QR chuẩn | ZZ0901 | ZZ901 | ZZ0901 | BARCODE_REVIEW_EXACT |
| 02 QR điện thoại | ZZ0902 | ZZ902 | ZZ0902 | BARCODE_REVIEW_EXACT |
| 03 PDF417 chuẩn | ZZ0903 | ZZ903 | ZZ0903 | BARCODE_REVIEW_EXACT |
| 04 PDF417 điện thoại | ZZ0904 | ZZ904 | ZZ0904 | BARCODE_REVIEW_EXACT |
| 05 QR xoay | ZZ0901 | ZZ901 | ZZ0901 | BARCODE_REVIEW_EXACT |
| 06 QR mờ/thiếu sáng | ZZ0902 | ZZ902 | ZZ0902 | BARCODE_REVIEW_EXACT |
| 07 chỉ chữ OCR | ZZ0905 | Không trích xuất | ZZ0905 | OCR_REVIEW_EXACT |
| 08 QR sai cấu trúc + chữ | ZZ0906 | Z7906 được chấp nhận | Z70906, yêu cầu sửa thành ZZ0906 | SAFE_CONFIRM_REQUIRED |
| 09 QR che khuất + chữ | ZZ0901 | Z7901 được chấp nhận | Z70901, yêu cầu sửa thành ZZ0901 | SAFE_CONFIRM_REQUIRED |
| 10 không phải boarding pass | Từ chối | Từ chối | Từ chối | REJECTED_AS_EXPECTED |

**Phân loại độc lập:** 7 ca trích xuất số hiệu chính xác, 2 ca OCR sai nhưng có luồng xác nhận an toàn, 1 ca từ chối đúng. **10/10 PASS về hành vi an toàn sau xác nhận**, không được diễn giải thành 10/10 OCR chính xác.

Với 01–09, thử nghiệm ghi nhận giá trị Home trước khi xác nhận **không đổi**, số request tra cứu chuyến bay trước xác nhận **0**, sau khi điền/xác nhận bằng dữ liệu kỳ vọng thì biểu mẫu Home nhận đúng flight và ngày (9/9). Trên 08/09, người thử sửa số hiệu trong màn hình xác nhận vì OCR còn sai. Sau xác nhận có một request lookup trên mỗi ca, phù hợp hành vi người dùng. Với 10, không có request lookup. Các ảnh 01–06 hoàn toàn đi theo barcode fast path; 07–10 dùng OCR.

Trong JSON report, `actualFlight`/`actualDate` là giá trị Home **trước xác nhận**, được giữ nguyên để kiểm tra không auto-fill sớm. Candidate được đọc nằm ở `reviewFlight`/`reviewDate`, còn dữ liệu sau xác nhận nằm ở `confirmedFlight`/`confirmedDate`. Giá trị Home mặc định `VN218` trong `actualFlight` không phải kết quả OCR hoặc barcode.

## Kịch bản và lệnh kiểm tra

```powershell
# Khởi động Vite local ở apps/web trên port 5174 (không phải production)
& '.\node_modules\.bin\vite.cmd' --host 127.0.0.1 --port 5174 --strictPort

# Từ thư mục gốc, trong terminal khác
$env:VERIFY_CONFIRMATION='1'
node tests/boarding-pass-dataset.qa.cjs
node tests/boarding-pass-camera-race.qa.cjs
& '.\node_modules\.bin\vitest.cmd' run apps/web/src/lib/ticketText.test.js apps/web/src/lib/bcbp.test.js backend/tests/chat.ticket.test.ts backend/tests/chat.ticketImage.test.ts
```

Lưu ý chạy lệnh Vite từ thư mục `apps/web` bằng `..\..\node_modules\.bin\vite.cmd` nếu dùng đường dẫn tương đối. Script E2E có mã thoát khác 0 khi có ca FAIL và kiểm tra luôn kết quả sau khi nhấn **Xác nhận và tra cứu chuyến bay**. Ở bản cuối cùng, **52/52 unit tests PASS**, **10/10 Chrome dataset PASS**, và bài kiểm tra camera-denial-race **PASS**.

## Defect đã phát hiện trong retest

Ở lần thử đầu, ảnh 01 đọc đúng `ZZ0901` nhưng nút xác nhận bị detach khi lời hứa cấp quyền camera trả về muộn. Sửa `ScanTicket.jsx` để kết quả camera không ghi đè trạng thái đọc ảnh/xác nhận (`frozen.current`) và dừng stream khi unmount hoặc khi play lỗi. Sau sửa, ca 01 PASS. `tests/boarding-pass-camera-race.qa.cjs` cố ý trì hoãn thông báo **NotAllowedError** đến sau khi màn hình xác nhận hiện lên và xác minh màn hình vẫn tồn tại, không có lookup sớm, đồng thời xác nhận thành công.

## Chứng cứ và giới hạn

- JSON baseline `reports/boarding_pass_scan_qa_2026-12-09.json`.
- JSON sau sửa `reports/boarding_pass_scan_after_2026-12-09.json`.
- CSV đối chiếu `docs/boarding-pass-scanner/benchmark_comparison.csv`.
- Screenshot các màn hình 01, 07, 08, 09 tại `docs/boarding-pass-scanner/screenshots/`.
- Unit test các trường hợp carrier chữ/số, suffix, đa chặng, ngày Julian, dữ liệu OCR và loại bỏ thông tin cá nhân.

**Chưa kiểm chứng:** camera vật lý, iOS/Android, các dạng ảnh thực tế mới ngoài 10 ảnh tổng hợp, OCR 08/09 chính xác tuyệt đối, và tích hợp thực tế với dịch vụ chuyến bay/đặt phòng. Không thực hiện thanh toán hoặc tạo booking thật.
