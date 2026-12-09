# AIRREST-BOARDING-SCAN-002 — Kiểm toán pipeline hiện tại

**Ngày kiểm tra** 2026-12-10  
**Phạm vi** Frontend scanner, BCBP parser, OCR, AI fallback, dữ liệu chuyến bay và quyền riêng tư.

## 1. Pipeline thực tế

```text
Camera hoặc tải ảnh
        │
        ├── Camera trực tiếp
        │     └── ZXing WASM → kiểm tra cấu trúc BCBP → review nếu năm Julian được suy ra hoặc có nhiều chặng
        │
        └── Ảnh tải lên / ảnh vừa chụp
              └── ZXing WASM trên ảnh gốc
                    ├── Thử phóng to, grayscale, tăng tương phản và threshold
                    ├── BCBP hợp lệ → review
                    └── Không có BCBP hợp lệ
                           └── Tesseract.js chạy trong browser
                                 ├── Trích xuất đủ flight + date → review
                                 ├── Chưa đủ dữ liệu → dựng lại văn bản có nhãn đã tối thiểu hóa
                                 │     └── POST /api/v1/chat/ticket → backend allowlist → Ollama
                                 │           ├── Kết quả có căn cứ → review
                                 │           └── Không đủ căn cứ → reject / nhập tay
                                 └── Không có ứng viên → reject / nhập tay

Review → người dùng sửa/chọn chặng/xác nhận → Home → flight lookup
```

## 2. Camera và upload

- `ScanTicket.jsx` dùng `navigator.mediaDevices.getUserMedia` với `facingMode: environment`, không yêu cầu audio.
- Camera frame được thu nhỏ tối đa còn 1280 pixel chiều rộng và đọc barcode định kỳ. Camera trực tiếp chỉ chấp nhận mã phân tích được thành BCBP.
- Ảnh tải lên chỉ nhận JPEG, PNG và WebP, dung lượng tối đa 15 MiB.
- Ảnh tải lên được giữ bằng object URL trong bộ nhớ trình duyệt. `runId` loại bỏ kết quả cũ khi người dùng quét lại. `frozen` ngăn camera ghi đè kết quả ảnh đang xử lý.
- Khi đóng scanner, media tracks được dừng, OCR worker được terminate và object URL được revoke.

## 3. Barcode và BCBP

- Decoder là `zxing-wasm` 3.1.6, WASM tải cùng origin khi mở scanner.
- Các format được yêu cầu gồm `PDF417`, `QRCode`, `Aztec` và `DataMatrix`. Cấu hình bật `tryHarder` và giới hạn bốn symbol.
- Với ảnh upload, decoder thử ảnh gốc trước. Nếu chưa tìm thấy BCBP, pipeline thử các profile phóng 3x, 4x, 2x, 5x, sau đó grayscale và threshold đen trắng. Kích thước cạnh dài được giới hạn ở 4000 pixel.
- Kết quả barcode chỉ được chấp nhận khi hit hợp lệ và `parseBcbp()` đọc được cấu trúc. Một QR chứa URL hoặc văn bản bất kỳ không được coi là boarding pass.
- Parser kiểm tra header `M`, số chặng từ 1 đến 4, các trường bắt buộc của từng chặng, mã sân bay, carrier, flight number, Julian day và độ dài phần mở rộng.
- Parser giữ `rawFlightNumber` và `displayFlightNumber`, đồng thời tạo `lookupFlightNumber` riêng. Dữ liệu nhiều chặng được giữ trong `legs`.
- BCBP lưu ngày dạng Julian nhưng không có năm. Parser chọn năm gần nhất trong năm hiện tại và hai năm lân cận, đánh dấu `dateYearInferred: true`. UI yêu cầu người dùng xác nhận ngày và chọn chặng trước lookup.

## 4. OCR

- OCR chạy trong browser bằng `tesseract.js` 7.0.0, model `eng`, OEM LSTM 1 và PSM 6.
- Worker, WASM và `eng.traineddata.gz` được phục vụ từ cùng origin. Không có yêu cầu gửi ảnh tới OCR cloud trong pipeline này.
- Ảnh được phóng tối đa 3 lần, chuyển grayscale và kéo giãn tương phản toàn cục. Bitmap và canvas trung gian được giải phóng sau khi dùng.
- Nếu có nhãn `FLIGHT` nhưng lần đầu chỉ nhận được chuỗi số, OCR thử thêm vùng 60% bên trái. Kết quả bổ sung chỉ được ghép khi có ứng viên flight với bốn chữ số cuối trùng nhau.
- `ocrImage()` hiện trả về văn bản OCR. Consumer không nhận được confidence theo từng ký tự hoặc từng field.
- `assessTicketText()` yêu cầu flight và date. Kết quả OCR luôn có `validationStatus: AMBIGUOUS`, `confidence: null` và phải qua màn hình xác nhận.

## 5. AI fallback

- AI chỉ được gọi sau khi barcode không tạo được BCBP và `assessTicketText()` không rút ra đủ flight cùng date.
- Frontend dùng `redactTicketText()` để dựng lại văn bản có nhãn `Flight`, `Date`, `From`, `To` và `Departure`. Request chỉ chứa text, không chứa ảnh.
- Backend `services/chat/ticket.ts` kiểm tra nhãn và định dạng flight/date, chỉ giữ airport code có trong catalog, sau đó dựng lại allowlist text gửi Ollama.
- Backend từ chối nhãn tên/PNR rõ ràng, nội dung không đủ flight/date, kết quả AI không có bằng chứng trong văn bản hoặc kết quả sai schema.
- Model mặc định trong source là `qwen2.5:3b-instruct`, timeout mặc định 15 giây. Chưa xác minh model nào đang chạy thực tế trên máy triển khai.

## 6. Tra cứu chuyến bay

- `confirmReview()` kiểm tra định dạng flight, ngày, airport code và giờ trước khi gọi `onResult`.
- `Home.jsx` giữ flight hiển thị và truyền `lookupFlightNumber` riêng cho hàm tra cứu khi có giá trị này.
- E2E ghi nhận không có request lookup trước xác nhận trong chín ảnh có dữ liệu. Sau khi người thử xác nhận, dữ liệu được chuyển sang Home đúng trong 9/9 ca.

## 7. Các điểm chưa được chứng minh

- Chưa có confidence score đáng tin cậy theo từng field.
- Chưa có benchmark CPU, process RSS, peak RAM hoặc p50/p95/p99 đủ mẫu.
- Chưa kiểm chứng camera vật lý, iOS/Android và corpus độc lập ngoài mười ảnh tổng hợp.
- Chưa chạy Ollama inference thật với các tình huống privacy tổng hợp. Unit tests hiện dùng fetch mock.
- Chưa kiểm chứng firewall, reverse proxy, log và phạm vi truy cập Ollama trên môi trường triển khai.

## 8. Source chính

- `apps/web/src/screens/user/ScanTicket.jsx`
- `apps/web/src/lib/bcbp.js`
- `apps/web/src/lib/ocr.js`
- `apps/web/src/lib/ticketText.js`
- `apps/web/src/screens/user/Home.jsx`
- `backend/services/chat/ticket.ts`
- `backend/api/modules/chat/chat.router.ts`
