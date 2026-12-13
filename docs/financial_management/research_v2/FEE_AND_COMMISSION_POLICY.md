# Fee & Commission Policy

## Các loại phí cần tách

- Hotel commission trả cho AIRREST.
- Customer service fee nếu có.
- PSP collection fee.
- Bank transfer/payout fee.
- Refund fee nếu provider áp dụng.
- Adjustment/penalty nếu contract có.

## Quy tắc

Commission phải snapshot theo từng booking line hoặc room type. Không dùng rate của room type đầu tiên cho toàn booking khi contract có rate khác nhau.

Mỗi fee có các thuộc tính `charged_to`, `calculation_basis`, `rate_or_amount`, `tax_treatment_ref`, `recognition_rule`, `refundability`, `contract_version_id`.

## Ví dụ commission

Booking gồm room A 300.000đ commission 10% và room B 200.000đ commission 5%.

Commission đúng là `30.000 + 10.000 = 40.000đ`. Không được lấy 10% của cả 500.000 thành 50.000đ.

## Phí ngân hàng

Không tự động xem toàn bộ chênh lệch bank là fee. Chênh lệch phải match fee evidence. Phần chưa giải thích vào reconciliation exception.

## Refund

Fee refundable hay không phụ thuộc provider contract, hotel contract và consumer policy đã được phê duyệt. Hệ thống phải lưu rule snapshot, không hard-code chung.

