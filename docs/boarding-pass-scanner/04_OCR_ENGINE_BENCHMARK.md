# AIRREST-BOARDING-SCAN-002 — Worker B — OCR Engine Benchmark

**Ngày thử nghiệm:** 2026-12-09  
**Kết quả:** PARTIAL PASS, 1/3 ảnh OCR khó nhận đúng số hiệu chuyến bay sau thay đổi (trước đó 0/3).  
**Phạm vi:** `apps/web/src/lib/ocr.js`, benchmark độc lập, dữ liệu fixture tổng hợp. Không kiểm thử toàn bộ UI, barcode decoder, API tra cứu hay giao dịch thật.

## 1. Hiện trạng và nguyên nhân có bằng chứng

- AIRREST dùng `tesseract.js` 7.0.0, model `eng` (Tesseract LSTM/OEM 1), PSM 6. Worker, WASM và `eng.traineddata.gz` được phục vụ cùng origin tại `/ocr`; model tiếng Anh nén hiện có dung lượng 2,952,873 byte. Không gọi OCR cloud.
- Mỗi ảnh được resize tối đa 3 lần, cạnh dài tối đa 3.000 pixel, grayscale và kéo giãn tương phản toàn cục. Tesseract trả về văn bản. `ocrImage()` có hợp đồng trả về `string`; trước thay đổi không trả confidence cho consumer.
- Ở ảnh 07, OCR toàn ảnh trả `770905` thay vì `ZZ0905`. Ảnh 08/09 trả `Z70906`/`Z70901` thay vì `ZZ0906`/`ZZ0901`. Chữ `Z` bị phân biệt không ổn định với `7`/`2`. Đây là lỗi nhận dạng OCR trực tiếp, tách biệt với lỗi mất số 0 của đường barcode.
- Thử PSM 3/6/11, ảnh nguyên màu so với kéo giãn tương phản, vùng trái 60%, vùng trên 65%, vùng một dòng và PSM 7/8/13 với whitelist và threshold. Không có tổ hợp nào nhận đúng số hiệu 08/09. Global confidence 81–89 của một vài lượt vẫn đi kèm flight sai, vì vậy confidence toàn trang chưa đủ để xác nhận mã.

## 2. Môi trường và quy trình đo

Chạy Chromium (Chrome `159.0.8154.58`) headless bằng Playwright hiện có, trang benchmark trống cùng origin `http://127.0.0.1:5174/__ocr_benchmark__` để tránh Vite HMR. Nhập các ảnh trong `AIRREST_Boarding_Pass_Test_Images` vào input file thật, gọi `ocrImage(file)`/Tesseract trong browser, đo `performance.now()` bao gồm xử lý ảnh và nhận dạng. Ảnh được xử lý nội bộ. Benchmark chặn các request ngoài localhost (có request font ngoài localhost được ghi nhận và chặn); không gửi ảnh ra máy chủ ngoài.

Chạy lại bằng các lệnh dưới đây sau khi khởi động Vite local trên cổng 5174.

```powershell
node scripts/benchmark-boarding-ocr.cjs --phase=baseline
node scripts/benchmark-boarding-ocr.cjs --phase=explore
node scripts/benchmark-boarding-ocr.cjs --phase=field
node scripts/benchmark-boarding-ocr.cjs --phase=after
node scripts/benchmark-boarding-ocr.cjs --phase=regression '--cases=01,02,03,04,05,06'
```

**Lưu ý:** `baseline` được ghi lại trước khi sửa mã. Script hiện bảo vệ baseline đã ghi, muốn chủ đích ghi đè phải thêm `--overwrite-baseline`. Kết quả đã lưu tại `scripts/benchmark-boarding-ocr-results.json`. Các ảnh là fixture tổng hợp, không phải ảnh hành khách thật.

## 3. Before/after — thời gian đo thực tế

| Ảnh | Flight kỳ vọng | Baseline OCR flight | Baseline ms | Sau sửa OCR flight | Sau sửa ms | Đánh giá |
|---|---|---|---:|---|---:|---|
| 07 OCR-only | `ZZ0905` | `770905` | 1.523 | `770905` + `ZZ0905` | 2.628 | **PASS** trên chữ, `assessTicketText` vẫn yêu cầu xác nhận |
| 08 QR không phải BCBP | `ZZ0906` | `Z70906` | 1.042 | `Z70906` | 0.992 | **FAIL**, mơ hồ |
| 09 QR bị che | `ZZ0901` | `Z70901` | 1.003 | `Z70901` | 1.028 | **FAIL**, mơ hồ |
| 10 không phải boarding pass | Reject | Không tìm flight | 0.566 | Không tìm flight | 0.527 | **PASS**, `assessTicketText` trả null |

Thời gian có đơn vị giây trong bảng. Mỗi ô là **một lần chạy**, đầu mỗi phase có cold start nạp worker/model còn các ảnh sau dùng warm worker. Chưa đủ mẫu cho p50/p95/p99 hoặc suy luận cải thiện tốc độ trên thiết bị khác. Trường hợp 07 thêm một lần OCR vùng trái nên tăng thời gian khoảng 1,105 ms.

## 4. Thay đổi trong `ocr.js`

Giữ nguyên PSM 6, model, OCR local và hợp đồng `ocrImage(file)` trả chuỗi. Tái sử dụng `ImageBitmap` để chuẩn bị ảnh đầu tiên và ảnh crop dự phòng, giải phóng bitmap/canvas sau khi dùng. Nếu OCR toàn ảnh tìm nhãn `FLIGHT` nhưng chỉ nhìn thấy cụm 5–6 chữ số và không có flight dạng chữ/số hợp lệ, chạy thêm PSM 6 trên **60% phía trái ảnh**. Chỉ bổ sung OCR dự phòng nếu một flight có tiền tố chữ/số hợp lệ trong lượt sau **trùng bốn chữ số cuối** với lượt đầu. Không thay `Z7` thành `ZZ`, không tự chọn carrier theo fixture hoặc sửa chuỗi flight gốc.

Cách xử lý này cải thiện ảnh 07 và giữ nguyên kết quả 08/09. Vùng trái là heuristic cho bố cục boarding pass, vì vậy không bảo đảm trên vé có nhãn/chuyến bay bên phải, vé dọc hoặc ảnh xoay. Cần kiểm thử mở rộng trước khi xem là cải thiện có tính tổng quát.

## 5. Kiểm thử bổ sung và giới hạn

- OCR fallback độc lập trên ảnh 01–06: **0/6** số hiệu nhận đúng tuyệt đối. Các lượt 01/02/04 kích hoạt retry nhưng vẫn sai, lần lượt 2.747/2.085/2.022 giây. Ảnh 03/05/06 không cải thiện. Kết quả này **không phải** regression của barcode decoder vì đường barcode không được gọi trong benchmark Worker B; không có baseline OCR tương ứng 01–06 để so sánh.
- OCR ảnh 05 bị xoay vẫn thiếu flight. OCR ảnh 06 mờ còn thiếu nhãn FLIGHT. Không có phép suy diễn ký tự tự động nào được đưa vào ứng dụng.
- Worker A đang xử lý logic đánh giá/tra cứu. Ở bản `assessTicketText()` được đọc trong phiên chạy, cả 07/08/09 được đánh dấu `AMBIGUOUS`; 10 trả `null`. Đường xác nhận trên UI và việc chặn tra cứu tự động chưa được Worker B xác minh E2E.
- `performance.memory.usedJSHeapSize` từ Chrome có giá trị sau chạy 07–10 lần lượt **27/46/21/24 MiB** ở phase after. Đây chỉ là **renderer JavaScript heap tại thời điểm lấy mẫu**. Không phản ánh tổng RAM WASM/worker hoặc RAM của Chromium, không thể dùng làm chỉ số peak memory. **CPU usage và process RSS chưa đo được** trong benchmark này. Không suy diễn từ heap sang RAM hoặc CPU.
- Các phương án PaddleOCR/RapidOCR chưa chạy và chưa cài model/dependency. Cần đánh giá trước tổng kích thước model, CPU/WASM trên máy người dùng, khả năng chạy offline và độ chính xác trên bộ dữ liệu mở rộng.

## 6. Kiểm chứng và còn tồn đọng

- `node --check scripts/benchmark-boarding-ocr.cjs` và `node --check apps/web/src/lib/ocr.js` hoàn thành không lỗi. Browser benchmark before/after và regression trên 01–10 đã chạy. Không cài thêm dependency, không commit/push, không restart production.
- Gate B **PARTIAL PASS**. Ảnh 08/09 vẫn có flight OCR sai; field-level confidence và kiểm thử trên dữ liệu thật được phép sử dụng (đã khử thông tin cá nhân) chưa thực hiện. Không được tự động tra cứu/chốt vé với các ứng viên OCR còn mơ hồ.
