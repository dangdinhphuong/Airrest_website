# AIRREST-BOARDING-SCAN-002 — Báo cáo triển khai

**Ngày** 2026-12-10  
**Kết quả** Đã triển khai thay đổi frontend/backend trong phạm vi scanner và chạy regression local. Verdict tổng thể vẫn PARTIAL PASS.

## 1. Thay đổi nguồn

| File | Thay đổi |
|---|---|
| `apps/web/src/lib/bcbp.js` | Giữ raw/display/lookup flight riêng, carrier chữ/số, suffix, nhiều chặng và Julian date |
| `apps/web/src/lib/bcbp.test.js` | Unit tests cho parser và flight data contract |
| `apps/web/src/lib/ocr.js` | Giữ Tesseract local, bổ sung OCR crop dự phòng có điều kiện cho vùng flight |
| `apps/web/src/lib/ticketText.js` | Candidate OCR cần xác nhận, giữ leading zero, trích route và departure có nhãn, dựng safe text |
| `apps/web/src/lib/ticketText.test.js` | Kiểm tra OCR ambiguity, redaction và dữ liệu flight/date |
| `apps/web/src/screens/user/ScanTicket.jsx` | Review/edit/confirm, chọn chặng, kiểm tra file, quản lý camera và loại kết quả stale |
| `apps/web/src/screens/user/Home.jsx` | Hiển thị flight gốc và dùng lookup value riêng |
| `backend/services/chat/ticket.ts` | Allowlist text có nhãn, kiểm tra bằng chứng cho output AI và fail closed |
| `backend/tests/chat.ticket.test.ts` | Kiểm tra dữ liệu gửi Ollama không chứa tên/PNR và output có căn cứ |

Các test bổ sung gồm `tests/boarding-pass-dataset.qa.cjs` và `tests/boarding-pass-camera-race.qa.cjs`. Dataset gốc và `expected_results.csv` được giữ nguyên.

## 2. Kết quả kiểm thử

| Kiểm thử | Kết quả |
|---|---|
| Unit tests cho BCBP, ticket text và backend ticket services | 52/52 PASS |
| Chrome E2E trên 10 ảnh | 10/10 PASS về hành vi an toàn |
| Exact extraction trên 9 ảnh có flight/date | 7/9 |
| OCR 08–09 | 2/2 cần người dùng sửa |
| Ảnh không phải boarding pass | 1/1 REJECT đúng |
| Lookup trước xác nhận | 0/9 |
| Camera permission-race simulation | PASS |
| `npm.cmd run build:web` sau bản vá mới nhất | PASS |

Chrome E2E 10/10 là kết quả hành vi theo test. Nó không có nghĩa 10/10 flight number được OCR chính xác. Trường `actualFlight` trong JSON là giá trị Home trước xác nhận, candidate nằm trong `reviewFlight`.

## 3. Build và typecheck

- Web production build thành công với 1785 modules.
- Vite cảnh báo main JS chunk khoảng 990 kB trước gzip. Build vẫn thành công.
- Backend global typecheck đã được ghi nhận FAIL bởi các lỗi typing ở MoMo/VNPay, `ticketImage.ts` và một số chat tests ngoài phạm vi file scanner. Không có lỗi được báo trong `services/chat/ticket.ts` ở lần chạy được ghi nhận.
- Không sửa các lỗi typecheck ngoài phạm vi scanner.

## 4. Hiệu năng

- OCR 07 tăng từ 1523 ms lên 2628 ms trong một lần đo, đồng thời lấy được candidate `ZZ0905` từ crop bổ sung.
- OCR 08 từ 1042 ms xuống 992 ms nhưng vẫn sai. OCR 09 từ 1003 ms lên 1028 ms và vẫn sai.
- Chưa có số đo CPU, process RSS, peak RAM, barcode decoder latency độc lập hoặc p50/p95/p99 đủ mẫu.
- AI fallback giảm từ 2/10 xuống 0/10 trong fixture hiện tại. Chưa thể suy rộng thành tỷ lệ vận hành thực tế.

## 5. Quyền riêng tư

- Ảnh được giải mã barcode và OCR trong browser. Không gửi ảnh tới AI fallback.
- Frontend dựng lại text có nhãn trước khi gửi request. Backend dựng allowlist Flight/Date/From/To/Departure trước khi gọi Ollama.
- Unit tests xác minh payload gửi mock Ollama không chứa tên hoặc PNR, và không gọi model khi thiếu dữ liệu bắt buộc.
- Chưa kiểm tra Ollama thật, network/logging toàn hệ thống và môi trường triển khai. Gate privacy vẫn CONDITIONAL.

## 6. Phụ thuộc

- `zxing-wasm` 3.1.6 cho barcode.
- `tesseract.js` 7.0.0 và model `eng` đã được lưu trong assets cùng origin.
- Ollama là fallback text hiện có. Default model trong source là `qwen2.5:3b-instruct`, chưa xác minh model runtime.
- Không thêm dịch vụ AI trả phí hoặc gửi ảnh ra bên ngoài trong task này.

## 7. Còn tồn đọng

- Cải thiện OCR 08–09 bằng corpus độc lập, không hardcode ký tự theo fixture.
- Đánh giá field-level confidence và hiệu chuẩn threshold.
- Mở rộng dữ liệu synthetic/được phép sử dụng với carrier chữ/số, suffix, đa chặng, nhiều ngôn ngữ, góc chụp và điều kiện ánh sáng.
- Kiểm thử camera vật lý và trình duyệt mobile.
- Đo CPU, RSS, peak memory và percentile latency.
- Hoàn tất independent review và kiểm tra privacy end-to-end trên môi trường được phép.

Không deploy production, không sửa database, không commit hoặc push.
