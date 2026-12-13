# Independent Financial Audit

## 1. Mục tiêu audit

Lượt kiểm tra này cố tình không mặc định chấp nhận thiết kế ở các phase trước. Audit tập trung vào công thức tiền, double-entry, double payout/refund, race condition, budget, advance, reconciliation, security isolation và traceability.

## 2. Kết quả kiểm tra công thức

### Online subsidy example

Room gross là 500.000đ. Customer funding là 201.000đ. Payer subsidy là 299.000đ.

`500.000 - 201.000 - 299.000 = 0`.

Event matrix giữ clearing bằng 0, Hotel Payable là 500.000đ, Payer Receivable là 299.000đ và Bank Cash customer đã nhận là 201.000đ.

Kết quả là **PASS**.

### Cash at hotel example

Room gross là 500.000đ. Hotel trực tiếp thu 201.000đ. Subsidy là 299.000đ.

Net amount AIRREST còn phải trả hotel trước commission/recovery là `500.000 - 201.000 = 299.000đ`.

AIRREST bank cash không tăng 201.000đ.

Kết quả là **PASS**.

### Payout policy example

Outstanding hợp lệ để xét payout là 500.000đ. Confirmed funding là 201.000đ. Approved advance available là 299.000đ.

- FULL_PAYOUT cho 500.000đ.
- FUNDED_PAYOUT cho 0đ.
- PARTIAL_PAYOUT cho 201.000đ.

Kết quả là **PASS**.

## 3. Phát hiện trong audit và correction đã thực hiện

### AUD-01 Hold bị trộn với outstanding obligation

Phiên bản thiết kế đầu tiên trừ refund/dispute hold trực tiếp khỏi `outstanding`. Cách này làm mất phân biệt giữa công nợ đã phát sinh và số được phép payout.

Correction đã áp dụng. `outstanding` chỉ giảm bởi amount đã thanh toán và valid offset. Hold chỉ giảm `eligible_obligation`.

Trạng thái là **RESOLVED IN DESIGN**.

### AUD-02 Advance exposure có nguy cơ double-count asset

Phiên bản đầu tiên có account asset riêng cho AIRREST advance trong khi payer receivable đã phản ánh khoản phải thu. Nếu đồng thời post cả hai, balance sheet nội bộ sẽ double-count exposure.

Correction đã áp dụng. Advance exposure chuyển thành management memo/risk dimension. Cash payout vẫn post theo hotel payable và bank cash. Payer receivable vẫn là asset phải thu chính.

Trạng thái là **RESOLVED IN DESIGN**.

### AUD-03 Legacy settlement không đủ bao phủ V2

Source hiện tại chỉ settlement booking `PAYER` và phân kỳ theo `stay.to`. Cash-at-hotel, customer+subsidy split và obligation/funding độc lập chưa được bao phủ.

Thiết kế V2 đã chuyển settlement sang obligation-based model.

Trạng thái là **RESOLVED IN DESIGN, NOT IMPLEMENTED**.

### AUD-04 Refund retry khi provider response không chắc chắn

Source hiện tại giữ nguyên request id khi retry nhưng hợp đồng idempotency/query của provider chưa được audit độc lập.

Thiết kế yêu cầu `UNKNOWN` và query-before-retry.

Trạng thái là **OPEN EXTERNAL VERIFICATION**.

### AUD-05 RLS và partner isolation

API permission hiện có giá trị nhưng RLS finance chưa tồn tại đầy đủ. Nếu Supabase direct path được expose, nguy cơ cross-partner read tăng.

Thiết kế đã bổ sung auth-derived scope, RLS và RLS tests.

Trạng thái là **RESOLVED IN DESIGN, NOT IMPLEMENTED**.

### AUD-06 Closed period và reopen

Current payer statement có thể reopen từ `LOCKED` về `DRAFT` với reason. Đây chưa phải accounting reopen control.

Thiết kế tách settlement lock khỏi finance period close và yêu cầu maker-checker cho reopen.

Trạng thái là **RESOLVED IN DESIGN, NOT IMPLEMENTED**.

### AUD-07 Commission multi-room

Source hiện tại có comment xác nhận dùng commission của room type đầu tiên cho cả booking nếu nhiều loại phòng.

Thiết kế yêu cầu snapshot và tính commission theo từng line.

Trạng thái là **VERIFIED GAP, RESOLVED IN DESIGN**.

### AUD-08 Reporting basis

Current revenue report dùng booking operational status và `stay_from`, settlement dùng tháng `stay.to`. Nếu gọi chung là doanh thu có thể gây hiểu sai.

Thiết kế yêu cầu tách operational, settlement, accounting và treasury report.

Trạng thái là **RESOLVED IN DESIGN, NOT IMPLEMENTED**.

## 4. Double payout và double refund

Thiết kế yêu cầu đủ bốn lớp control.

1. Unique/idempotency key ở command và external instruction.
2. Obligation/funding reservation trong transaction.
3. `PROCESSING/UNKNOWN` giữ reservation.
4. Bank/provider query trước retry.

Kết quả thiết kế là **PASS**.

## 5. Race condition

Refund và payout cùng booking phải cùng nhìn thấy obligation hold/reservation. Payout worker revalidate ngay trước external send. Đây là requirement bắt buộc trong BR-024 và TC-024/TC-G030.

Kết quả thiết kế là **PASS**.

## 6. Subsidy budget

Budget reserve phải atomic và budget available không được âm. Double entitlement bị chặn bởi unique consume key.

Kết quả thiết kế là **PASS**.

## 7. Reconciliation

Thiết kế có incoming customer, payer funding, refund, payout, bank-to-subledger, subledger-to-settlement và subledger-to-GL layers. UNKNOWN và unmatched cash không tự suy diễn thành fee hoặc success.

Kết quả thiết kế là **PASS**.

## 8. Accounting event coverage

Có 24 financial event. Event tạo tiền hoặc obligation có posting rule. Các event management-only như subsidy reserve, payout approval và advance risk allocation có explicit NO-POST rationale.

Kết quả là **PASS**.

## 9. Requirement coverage

- 36/36 Functional Requirement có Business Rule và Test Case.
- 60/60 gap có regression test.
- 24 use case bao phủ 12 finance subsystem.
- 20 financial invariant được định nghĩa.

Kết quả là **PASS**.

## 10. Các điều kiện audit chưa thể đóng

- Legal role của AIRREST và quyền nhận/giữ/phân phối tiền.
- Principal/agent và statutory revenue recognition.
- Invoice/tax matrix.
- Provider idempotency/status-query contract.
- Recognition milestone và cross-period accounting policy.
- Advance limit, maker-checker threshold và netting policy.

Các mục này nằm trong `OPEN_QUESTIONS.md` và không được suy đoán thành quyết định production.

## 11. Kết luận độc lập

**CONDITIONAL READY**.

Thiết kế đủ nhất quán để đưa vào implementation review. Việc bắt đầu implementation Finance Core có tác động tiền thật vẫn phải chờ chủ dự án phê duyệt các quyết định nghiệp vụ và có xác nhận legal/accounting/provider cho các gate P0 còn mở.

