# AIRREST — Kiểm thử người dùng quét thẻ lên tàu

Ngày kiểm thử: 09/12/2026. Môi trường: ứng dụng web Vite tại `http://127.0.0.1:5174`, Chromium (Google Chrome, chế độ headless).

## Phương pháp

Mỗi trường hợp chạy trong một phiên trình duyệt mới. Kịch bản thao tác trực tiếp như hành khách: truy cập trang chủ → chọn **Quét mã thẻ lên tàu** → **Tải ảnh thẻ lên tàu** → chọn ảnh trong thư mục `AIRREST_Boarding_Pass_Test_Images`. Đợi hộp thoại tự đóng khi nhận dạng thành công hoặc hiển thị **Chưa tìm thấy chuyến bay**. Đối chiếu số chuyến và ngày trên form với `expected_results.csv`. Các bản quét là dữ liệu tổng hợp phục vụ QA.

## Kết quả chi tiết

| Ảnh | Luồng quan sát | Kỳ vọng | Thực tế | Đánh giá |
| --- | --- | --- | --- | --- |
| 01_qr_clean.png | QR, không dùng OCR | ZZ0901 · 10/12/2026 | ZZ901 · 10/12/2026 | Đọc được, bỏ số 0 |
| 02_qr_mobile.png | QR, không dùng OCR | ZZ0902 · 11/12/2026 | ZZ902 · 11/12/2026 | Đọc được, bỏ số 0 |
| 03_pdf417_clean.png | PDF417, không dùng OCR | ZZ0903 · 12/12/2026 | ZZ903 · 12/12/2026 | Đọc được, bỏ số 0 |
| 04_pdf417_mobile.png | PDF417, không dùng OCR | ZZ0904 · 13/12/2026 | ZZ904 · 13/12/2026 | Đọc được, bỏ số 0 |
| 05_qr_rotated.png | QR xoay, không dùng OCR | ZZ0901 · 10/12/2026 | ZZ901 · 10/12/2026 | Đọc được, bỏ số 0 |
| 06_qr_blur_lowlight.jpg | QR mờ, không dùng OCR | ZZ0902 · 11/12/2026 | ZZ902 · 11/12/2026 | Đọc được, bỏ số 0 |
| 07_ocr_only.png | OCR → AI fallback | ZZ0905 · 14/12/2026 | Không tìm thấy, form vẫn VN218 · 09/12/2026 | Không nhận dạng thành công |
| 08_qr_invalid_payload.png | Từ chối QR sai định dạng → OCR | ZZ0906 · 15/12/2026 | Z7906 · 15/12/2026 | OCR nhận sai mã hãng, tự điền |
| 09_qr_occluded.png | QR che khuất → OCR | ZZ0901 · 10/12/2026 | Z7901 · 10/12/2026 | OCR nhận sai mã hãng, tự điền |
| 10_not_boarding_pass.png | OCR → AI fallback | Từ chối ảnh không hợp lệ | Hộp thoại vẫn mở, hiển thị không đọc được | Đúng kỳ vọng |

**Tổng hợp:** 10/10 ảnh đã được tải vào giao diện và xử lý đến trạng thái cuối. 6/6 ảnh mang mã QR/PDF417 hợp lệ được giải mã và điền ngày chính xác. 2/2 ảnh phải dùng OCR có điền form nhưng sai mã hãng; 1/1 vé chỉ có chữ không nhận dạng thành công; 1/1 ảnh âm tính bị từ chối. Chỉ **1/10** trường hợp khớp hoàn toàn với chuỗi số chuyến và ngày trong CSV (trường hợp âm tính). Sáu sai khác đầu tiên liên quan đến chính sách chuẩn hóa số chuyến.

## Chẩn đoán

1. **P1 — Chấp nhận mã chuyến sai từ OCR.** Trên ảnh 08 và 09, Tesseract đọc `ZZ0906` thành `Z70906`, và `ZZ0901` thành `Z70901`. Bộ phân tích tiếp tục biến các chuỗi này thành `Z7906` và `Z7901`. Ứng dụng tự đóng hộp thoại rồi tìm chuyến bay với mã nhận sai. Cần yêu cầu người dùng xác nhận trước khi dùng kết quả OCR, nhất là khi mã hãng có độ tin cậy thấp.

2. **P2 — Vé chỉ có chữ chưa đọc được.** Trên ảnh 07, Tesseract đọc `ZZ0905` thành `770905`, làm bộ phân tích không tìm thấy số hiệu chuyến bay. Hệ thống thử AI fallback nhưng vẫn hiển thị thông báo không đọc được. Khuyến nghị thử OCR phân vùng quanh nhãn FLIGHT, tiền xử lý ảnh và/hoặc bước hiệu chỉnh ký tự có kiểm soát dựa trên dữ liệu hãng bay.

3. **Cần thống nhất hợp đồng chuẩn hóa số chuyến.** Cả `apps/web/src/lib/bcbp.js` và `apps/web/src/lib/ticketText.js` đều chủ động bỏ số 0 đứng đầu phần số. Vì thế `ZZ0901` trở thành `ZZ901`. Bộ dữ liệu yêu cầu giữ nguyên mã `ZZ0901`; một số test cũ lại mong chờ mã đã chuẩn hóa (ví dụ `AC0834` → `AC834`). Nên quyết định cách hiển thị chuỗi gốc và cách chuẩn hóa khóa dùng để tra cứu trước khi đổi logic chung.

4. **Bảo vệ luồng âm tính hoạt động.** Ảnh không phải boarding pass không làm cập nhật form. Mã QR chứa payload không hợp lệ được chuyển sang OCR theo đúng khả năng fallback cho phép.

## Bằng chứng và khả năng chạy lại

Kịch bản tự động được lưu tại `tests/boarding-pass-dataset.qa.cjs`. Chạy `node tests/boarding-pass-dataset.qa.cjs` khi web app đang phục vụ ở cổng 5174. Kết quả từng ca (gồm thời gian, form trước/sau và tuyến OCR/AI) được ghi tại `reports/boarding_pass_scan_qa_2026-12-09.json`.

Phạm vi kiểm thử là **tải ảnh từ thiết bị lên ứng dụng**. Chưa kiểm thử camera vật lý hay dữ liệu chuyến bay thực từ nhà cung cấp.
