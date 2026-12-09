# AIRREST-BOARDING-SCAN-002 — Báo cáo nghiệm thu kỹ thuật

**Ngày:** 2026-12-10  
**Verdict:** **PARTIAL PASS**  
**Production readiness:** **HOLD**, chờ nghiệm thu thiết bị thật và xử lý các rủi ro còn mở.

## Kết quả trọng yếu

| Metric | Trước | Sau | Trạng thái |
|---|---|---|---|
| Barcode decode thành công | 6/6 | 6/6 | PASS |
| Barcode flight exact, giữ số 0 | 0/6 | 6/6 | PASS |
| OCR exact trên 07–09 | 0/3 | 1/3 | PARTIAL |
| Safe fallback của OCR 08–09 | Không có bước xác nhận riêng | 2/2 yêu cầu sửa/xác nhận | PASS về an toàn |
| Unsafe lookup trước xác nhận | Baseline không có đếm request độc lập | 0/9 | PASS trong Chrome E2E |
| Invalid image rejection | 1/1 | 1/1 | PASS |
| AI fallback được gọi trên 10 ảnh | 2/10 | 0/10 | Quan sát thực tế, chưa đủ kết luận tổng quát |
| Browser E2E pass theo hành vi | 1/10 | 10/10 | PASS trên fixture |
| OCR latency (07) | 1523 ms | 2628 ms | Chậm hơn, đổi lấy ứng viên đúng |
| Total E2E latency (07) | 20746 ms | 7257 ms | Chỉ một lần chạy, luồng khác nhau |
| CPU và peak RAM | Chưa có | Chưa có | OPEN |
| Camera permission-race bằng trình duyệt | Không có test | PASS | PASS phạm vi mô phỏng |
| Camera vật lý + mobile | Chưa có | Chưa có | UNVERIFIED |

Đối với 08/09, các giá trị `Z70906` / `Z70901` trong màn hình xác nhận vẫn **sai** so với `ZZ0906` / `ZZ0901`. Người dùng bắt buộc kiểm tra và sửa nếu cần. Hai ca này **không tính là exact extraction pass**.

## Nguyên nhân và thay đổi

1. Logic chuyển mã barcode sang dạng lookup được áp dụng vào đường hiển thị, làm mất leading zero. Parser và Home giờ tách `rawFlightNumber`, `displayFlightNumber`, `lookupFlightNumber`, hỗ trợ thêm multi-leg, carrier alphanumeric và suffix.
2. Tesseract nhận dạng sai `Z` thành `7`, đặc biệt 07–09. Một pass ROI bổ sung lấy được mã 07. 08–09 vẫn cần sửa thủ công. Không hardcode biến `Z7` thành `ZZ`.
3. Luồng OCR trước đó có thể đi tới tra cứu bằng flight sai. Scanner hiện yêu cầu xác nhận, giữ các trường mơ hồ ở trạng thái cần người dùng xem lại; barcode có năm suy ra từ ngày Julian cũng cần xác nhận.
4. Lời hứa cấp quyền camera trả về muộn từng ghi đè màn hình review khi người dùng tải ảnh ngay. `ScanTicket.jsx` đã chặn cập nhật trạng thái camera khi đang giữ ảnh và đã có test race riêng.
5. Đường AI dùng văn bản OCR với nguy cơ chứa dữ liệu hành khách. Frontend dựng lại dữ liệu bay và backend dùng allowlist trường có nhãn, hạn chế đưa tên/PNR đến model. Các ca không đủ dữ liệu được từ chối an toàn.

## Gate acceptance

| Gate | Đánh giá | Lý do |
|---|---|---|
| A — Barcode | PASS | 6/6 đọc được và giữ nguyên số hiệu ở màn hình xác nhận |
| B — OCR | PARTIAL | 07 đúng, 08–09 vẫn sai, chưa có corpus mở rộng đa thiết bị |
| C — Safe decision | PASS trong dataset | 0 lookup sớm, 2 ca cần sửa, ảnh 10 bị từ chối |
| D — Privacy | CONDITIONAL | Đã có kiểm thử redaction/unit và backend allowlist, chưa end-to-end Ollama đủ trường hợp |
| E — Performance | PARTIAL | Có before/after thời gian OCR/UI, chưa đủ CPU/RSS/repeated runs |
| F — Regression | PARTIAL | 52/52 unit PASS, web build PASS, backend global typecheck còn lỗi ở module ngoài phạm vi |
| G — Camera & independent review | OPEN | Camera thật chưa được thử; kết quả reviewer sẽ ghi bổ sung |

## Các tệp nguồn được sửa trong phạm vi scanner

`apps/web/src/lib/bcbp.js`, `apps/web/src/lib/bcbp.test.js`, `apps/web/src/lib/ocr.js`, `apps/web/src/lib/ticketText.js`, `apps/web/src/lib/ticketText.test.js`, `apps/web/src/screens/user/ScanTicket.jsx`, `apps/web/src/screens/user/Home.jsx`, `backend/services/chat/ticket.ts`, `backend/tests/chat.ticket.test.ts`.

Kiểm thử/báo cáo thêm gồm `tests/boarding-pass-dataset.qa.cjs`, `tests/boarding-pass-camera-race.qa.cjs`, `scripts/benchmark-boarding-ocr.cjs`, `scripts/benchmark-boarding-ocr-results.json`, các báo cáo Markdown và screenshot trong thư mục này. **Giữ nguyên** toàn bộ `AIRREST_Boarding_Pass_Test_Images/` cùng `expected_results.csv`.

## Xác minh và phần còn mở

- 2026-12-10, Chrome E2E từ upload ảnh đến màn hình review và xác nhận: **10/10 PASS**. Kiểm tra race camera với quyền bị từ chối muộn **PASS**. Unit **52/52 PASS**. Web production build **PASS**.
- `npm run typecheck` của backend **FAIL** với lỗi env typing của MoMo/VNPay, `ticketImage.ts` và các test chat trước đó. Không có lỗi được báo trong `services/chat/ticket.ts` ở lần chạy này. Những lỗi này chưa được sửa trong task scanner.
- `git diff --check` cho các file scanner đã kiểm tra **PASS**. Không restart/deploy production, không chỉnh database và không commit/push.
- Remaining OCR defect 08–09, thiếu corpus mở rộng/camera vật lý/mobile, chưa có CPU/RSS/p95, cần kiểm tra fallback AI trên dữ liệu tổng hợp được cho phép.
- **Independent review:** đang đợi kết quả agent chỉ đọc, không tính self-review là bằng chứng độc lập.

**Kết luận:** Cho phép tiếp tục QA và triển khai thử nghiệm có kiểm soát trên local/staging. Chưa đề nghị release production cho tính năng quét thẻ cho đến khi các gate còn mở được xem xét/nghiệm thu.
