# AIRREST-BOARDING-SCAN-002 — Validation và decision design

## 1. Ba quyết định

| Decision | Điều kiện | Hành vi |
|---|---|---|
| ACCEPT | Parser có dữ liệu hợp lệ, không có trường cần suy ra hoặc chọn thêm | Có thể chuyển dữ liệu sang luồng tra cứu |
| CONFIRM | Có flight/date candidate nhưng còn năm suy ra, nhiều chặng hoặc OCR/AI | Hiển thị review, cho sửa từng field, chưa lookup |
| REJECT | Không có BCBP hợp lệ và không trích xuất đủ flight/date an toàn | Báo không đọc được, mời chụp lại hoặc nhập tay |

## 2. Hành vi hiện tại

### Barcode

- Decoder chỉ chuyển kết quả sang parser khi barcode hit hợp lệ.
- `parseBcbp()` từ chối header, số chặng, field boundary, airport, carrier, flight, Julian day hoặc extension length không hợp lệ.
- BCBP Julian date hiện được đánh dấu `dateYearInferred: true`, nên UI yêu cầu xác nhận năm.
- BCBP nhiều chặng mở review để người dùng chọn chặng.
- QR/PDF417 không đúng cấu trúc BCBP chuyển sang OCR khi xử lý ảnh upload.

### OCR và AI

- OCR chỉ được chuyển thành candidate khi có flight và date.
- OCR candidate luôn `AMBIGUOUS`, `confidence: null` và phải review.
- AI chỉ được gọi nếu OCR không có đủ flight/date và frontend tạo được safe text. Backend allowlist kiểm tra thêm trước khi gọi Ollama.
- AI candidate cũng phải review. Model không tự xác nhận chuyến bay tồn tại.

### Reject

- Ảnh 10 không có flight/date được nhận dạng và bị từ chối.
- Không có request flight lookup cho ảnh 10.

## 3. Field validation

| Field | Validation hiện có | Giới hạn |
|---|---|---|
| Flight number | Pattern carrier + 1–4 digits + optional suffix | Regex không chứng minh OCR đọc đúng ký tự |
| Flight date | ISO date hợp lệ | Năm Julian/thiếu năm có thể được suy ra và cần xác nhận |
| From / To | Ba chữ cái, hai sân bay phải khác nhau; backend AI còn đối chiếu catalog | Chưa có độ tin cậy OCR theo field |
| Departure time | `HH:MM`, giờ 00–23, phút 00–59 | Chỉ lấy giờ sau nhãn Departure/Dep |
| Multiple legs | Giữ mảng `legs`, cho chọn chặng | Chưa có bộ fixture độc lập đa chặng ngoài unit tests |

Không sử dụng một confidence tổng để che giấu field mơ hồ. Engine hiện chưa cung cấp confidence field-level đủ tin cậy, vì vậy `confidence` để `null` và OCR yêu cầu xác nhận.

## 4. Bằng chứng E2E

| Case | Kết quả candidate | Decision | Lookup trước xác nhận |
|---|---|---|---:|
| 01–06 | Barcode flight chính xác, giữ leading zero | CONFIRM do năm Julian suy ra | 0 |
| 07 | OCR `ZZ0905` | CONFIRM | 0 |
| 08 | OCR `Z70906` | CONFIRM, người dùng sửa thành `ZZ0906` | 0 |
| 09 | OCR `Z70901` | CONFIRM, người dùng sửa thành `ZZ0901` | 0 |
| 10 | Không có candidate đủ điều kiện | REJECT | 0 |

Kết quả là **7/9 exact extraction**, **2/9 safe fallback yêu cầu sửa**, và **1/1 negative image bị reject**. E2E an toàn 10/10 không đồng nghĩa OCR chính xác 10/10.

## 5. Lookup gate

`confirmReview()` kiểm tra flight, date, route và time trước khi gọi `onResult`. Home chỉ nhận dữ liệu scanner sau xác nhận. Chrome E2E ghi nhận 0 request lookup trước xác nhận trong 9/9 ca có thông tin. Sau khi xác nhận, form Home nhận đúng dữ liệu đã chỉnh sửa trong 9/9 ca.

## 6. Giới hạn

- Chưa có threshold confidence được hiệu chuẩn trên corpus độc lập.
- Chưa có OCR confidence theo từng field.
- Ảnh 08–09 vẫn sai ký tự và phụ thuộc người dùng sửa.
- Camera vật lý, mobile và ảnh chụp mới chưa được kiểm chứng.
