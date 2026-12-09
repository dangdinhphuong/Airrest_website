# AIRREST-BOARDING-SCAN-002 — Flight data contract

## 1. Mục đích

Giữ nguyên giá trị chuyến bay lấy từ nguồn đọc, tách biệt dữ liệu hiển thị và dữ liệu dùng cho lookup. Contract này là logical contract trong frontend, không yêu cầu migration database hoặc thay đổi API lưu booking.

## 2. Các trường

| Field | Ý nghĩa | Quy tắc |
|---|---|---|
| `rawFlightNumber` | Chuỗi flight gốc từ barcode/OCR | Giữ nguyên leading zero và suffix đọc được |
| `displayFlightNumber` | Chuỗi hiển thị cho người dùng | Mặc định giữ nguyên raw value |
| `lookupFlightNumber` | Chuỗi đưa vào flight lookup | Chỉ chuẩn hóa theo yêu cầu nguồn lookup |
| `carrierCode` | Mã hãng | Cho phép chữ và số theo pattern được hỗ trợ |
| `flightNumberDigits` | Phần số chuyến bay | Lưu dạng string, không ép integer |
| `flightNumberSuffix` | Hậu tố flight | Giữ chữ cái cuối nếu parser xác nhận |
| `extractionSource` | Nguồn dữ liệu | `BARCODE`, `OCR`, `AI` hoặc `MANUAL` |
| `validationStatus` | Trạng thái kiểm chứng | `VALID`, `AMBIGUOUS`, `USER_CONFIRMED` hoặc `INVALID` |
| `confidence` | Độ tin cậy | `null` khi engine không cung cấp score đủ tin cậy |
| `dateYearInferred` | Năm của ngày bay có được suy ra không | BCBP Julian date hiện đặt `true` |
| `legs` | Danh sách chặng | Có mặt khi BCBP chứa nhiều chặng |

## 3. Ví dụ

```json
{
  "rawFlightNumber": "ZZ0901",
  "displayFlightNumber": "ZZ0901",
  "lookupFlightNumber": "ZZ901",
  "carrierCode": "ZZ",
  "flightNumberDigits": "0901",
  "flightNumberSuffix": "",
  "extractionSource": "BARCODE",
  "validationStatus": "VALID",
  "confidence": null,
  "date": "2026-12-10",
  "dateYearInferred": true
}
```

Ví dụ trên mô tả dữ liệu parser. Vì năm trong BCBP được suy ra từ Julian day, UI vẫn yêu cầu người dùng xác nhận trước lookup.

## 4. Quy tắc chuẩn hóa

- Không chuyển phần số flight thành integer.
- Không xóa leading zero khỏi `rawFlightNumber` hoặc `displayFlightNumber`.
- Chỉ `lookupFlightNumber` được phép bỏ leading zero nếu nguồn tra cứu yêu cầu.
- Carrier có thể gồm hai ký tự chữ/số hoặc ba ký tự theo pattern hiện được hỗ trợ.
- Suffix chỉ được giữ khi parser nhận dạng được trong trường flight number.
- Không suy luận hãng hoặc sửa ký tự OCR chỉ vì một candidate trùng fixture.
- Mã đúng định dạng không đồng nghĩa với flight tồn tại trong nguồn dữ liệu.

## 5. Quy tắc theo nguồn

### BARCODE

`parseBcbp()` trả về `rawFlightNumber`, `displayFlightNumber`, `lookupFlightNumber`, carrier, digits, suffix, date, route và danh sách legs. BCBP date là Julian day và năm được suy ra. `validationStatus` của parser là `VALID`, nhưng `dateYearInferred` hoặc nhiều legs khiến UI yêu cầu xác nhận.

### OCR

`assessTicketText()` trả về candidate, giữ raw/display/lookup riêng, đặt `extractionSource: OCR`, `validationStatus: AMBIGUOUS` và `confidence: null`. Mọi candidate OCR đều phải được người dùng kiểm tra.

### AI

AI nhận text đã tối thiểu hóa. Backend chỉ nhận kết quả có flight/date được chứng minh trong allowlist text. AI không được phép tự tạo flight hoặc date. Kết quả AI vẫn đi qua màn hình xác nhận.

### MANUAL

Người dùng có thể nhập trực tiếp trên form Home theo luồng hiện tại. Manual search không phải kết quả extraction của scanner.

## 6. Consumer contract

- Scanner gọi `onResult` sau khi dữ liệu vượt qua xác nhận cần thiết.
- Home hiển thị `flight` nhận được từ scanner.
- Home dùng `lookupFlightNumber` khi field này có mặt, nếu không dùng mã nhập tay.
- Ngày lưu dưới dạng ISO `YYYY-MM-DD`.
- Route và departure time là optional. Không tự gán giờ boarding hoặc giờ gate thành giờ khởi hành.
