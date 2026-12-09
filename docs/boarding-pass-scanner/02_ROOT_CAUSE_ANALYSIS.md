# AIRREST-BOARDING-SCAN-002 — Phân tích nguyên nhân gốc

**Ngày** 2026-12-10  
**Kết quả** Các lỗi hiển thị flight, OCR mơ hồ, quyền riêng tư ở AI boundary và race camera đã được xử lý một phần. OCR 08–09 vẫn là defect mở.

## 1. Mất số 0 đầu của flight number

**Triệu chứng** Barcode đọc được `ZZ0901` nhưng UI hoặc luồng tra cứu cũ hiển thị `ZZ901`.

**Nguyên nhân** Giá trị chuẩn hóa phục vụ lookup bị dùng chung với giá trị gốc/hiển thị. Khi bỏ số 0 ở đầu phần số, thông tin gốc không thể khôi phục chắc chắn.

**Thay đổi** `bcbp.js` lưu riêng `rawFlightNumber`, `displayFlightNumber` và `lookupFlightNumber`. Home hiển thị giá trị giữ nguyên, chỉ truyền giá trị lookup đã chuẩn hóa tới nguồn tra cứu.

**Bằng chứng** Sáu ảnh barcode 01–06 giữ đúng `ZZ0901`–`ZZ0904` ở review, đạt 6/6 so với 0/6 baseline. Unit tests kiểm tra leading zero, suffix, carrier chữ/số và nhiều chặng.

## 2. OCR nhầm ký tự Z thành 7

**Triệu chứng** Ảnh 08 và 09 trả về `Z70906` và `Z70901` thay cho `ZZ0906` và `ZZ0901`. Baseline từng ghi nhận `Z7906` và `Z7901`.

**Nguyên nhân có bằng chứng** Tesseract đọc nhầm hình dạng ký tự trong ảnh. Các thử nghiệm PSM, threshold, crop và whitelist không tìm được cấu hình nhận đúng hai trường hợp này. Confidence toàn trang quan sát được không đủ để kết luận flight đúng.

**Thay đổi** Ảnh 07 có thêm OCR crop vùng trái 60% khi vùng có nhãn `FLIGHT` chỉ nhận ra chuỗi số. Ứng viên bổ sung phải trùng bốn chữ số cuối với lượt đầu. Không có quy tắc tự đổi `Z7` thành `ZZ`.

**Kết quả** Ảnh 07 nhận được `ZZ0905`. Ảnh 08–09 vẫn sai và được đánh dấu cần xác nhận. Tổng exact extraction là 7/9 ảnh có thông tin chuyến bay, không phải 9/9.

## 3. Nguy cơ tra cứu bằng dữ liệu OCR sai

**Triệu chứng** OCR có thể tạo chuỗi đúng regex nhưng sai ký tự, ví dụ `Z70906`. Regex hợp lệ không chứng minh nội dung đúng.

**Nguyên nhân** Định dạng flight number và tính đúng đắn của ký tự là hai vấn đề khác nhau. Không có confidence field-level đủ tin cậy để tự động chấp nhận kết quả OCR.

**Thay đổi** OCR được gắn `validationStatus: AMBIGUOUS`, `confidence: null` và yêu cầu người dùng kiểm tra. Chỉ sau `confirmReview()` hợp lệ mới gọi `onResult` và lookup. Ảnh không đủ flight/date bị từ chối.

**Bằng chứng** Chrome E2E ghi nhận 0 request lookup trước xác nhận trong 9/9 ca có dữ liệu. Ảnh 08–09 được người thử sửa trước khi xác nhận. Ảnh 10 bị từ chối và không phát sinh lookup.

## 4. AI fallback và dữ liệu hành khách

**Rủi ro được phát hiện** OCR text tự do có thể chứa tên, PNR, số điện thoại hoặc nội dung không liên quan. Một lớp lọc dựa trên regex tên không đủ để chứng minh toàn bộ văn bản an toàn.

**Thay đổi** Frontend chỉ dựng lại các trường có nhãn. Backend tiếp tục kiểm tra nhãn và shape, chỉ cho phép Flight, Date, From, To và Departure. Airport code phải có trong catalog. Thiếu Flight hoặc Date thì không gọi Ollama. Output AI phải có bằng chứng trong văn bản đã lọc.

**Contract mismatch đã sửa** Frontend trước đó tạo một dòng `Route HAN/SGN`, trong khi backend chỉ nhận `From` và `To`. Frontend hiện gửi hai trường riêng `From HAN` và `To SGN`. Unit test xác minh chính xác payload cuối cùng gửi tới mock Ollama.

**Giới hạn** Chưa chạy Ollama thật hoặc kiểm tra toàn bộ logging/network trên staging. Gate privacy vẫn CONDITIONAL.

## 5. Camera permission race

**Triệu chứng** Người dùng tải ảnh trong khi `getUserMedia()` còn pending. Promise camera trả về muộn có thể đổi state và làm mất màn hình review.

**Nguyên nhân** Kết quả bất đồng bộ của camera và xử lý ảnh cùng cập nhật state scanner mà không có trạng thái khóa chung.

**Thay đổi** `frozen.current` khóa vòng quét camera khi giữ ảnh. Kết quả cấp quyền muộn không đổi state khi scanner đã chuyển sang xử lý ảnh. `runId` bỏ qua kết quả của lần xử lý cũ.

**Bằng chứng** `boarding-pass-camera-race.qa.cjs` trì hoãn `NotAllowedError` tới sau khi review xuất hiện, sau đó xác minh review còn tồn tại, không lookup sớm và vẫn xác nhận được.

## 6. Lưu ý về kết quả E2E

Trong JSON report, `actualFlight` và `actualDate` là giá trị Home trước xác nhận. Chúng được kỳ vọng giữ nguyên để chứng minh scanner không tự ghi đè form. Ứng viên được trích xuất nằm ở `reviewFlight` và `reviewDate`, còn giá trị sau xác nhận nằm ở `confirmedFlight` và `confirmedDate`. Vì vậy giá trị Home mặc định `VN218` trong trường `actualFlight` không phải kết quả OCR hoặc barcode.

## 7. Defect còn mở

- OCR 08–09 vẫn nhận nhầm `Z` thành `7`.
- Chưa có confidence theo từng field.
- Crop trái 60% là heuristic theo bố cục, chưa được xác nhận trên vé đa dạng.
- Chưa có corpus độc lập đủ lớn và camera vật lý/mobile.
- CPU, RSS, peak memory và latency percentile chưa được đo.
