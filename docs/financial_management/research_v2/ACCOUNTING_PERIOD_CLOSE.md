# Accounting Period Close

## Mục tiêu

Khóa sổ Finance V2 phải tách khỏi `payer_statement LOCKED`. Statement lock là chốt đối tác. Finance period close là control kế toán/subledger.

## Close checklist

1. Xác nhận tất cả journal trong kỳ cân bằng.
2. Xác nhận không còn financial event chưa post hoặc failed outbox trọng yếu.
3. Reconcile bank/PSP incoming và outgoing theo ngưỡng được phê duyệt.
4. Reconcile payer receivable và hotel payable với settlement.
5. Review `UNKNOWN` payout/refund.
6. Review aging, advance exposure và bad-debt exception.
7. Xác nhận subsidy budget consumed và entitlement duplicate check.
8. Sinh control totals và close report.
9. Maker gửi close request.
10. Checker approve và chuyển period sang `CLOSED`.

## Closed period rule

Closed period không cho update/delete journal đã post. Sai sót được correction ở kỳ mở hoặc controlled reopen theo policy kế toán đã phê duyệt.

## Controlled reopen

Reopen cần reason, impacted journals, materiality, maker, checker, approval timestamp và audit trail. Sau correction phải chạy lại toàn bộ close checklist liên quan.

## Cross-period booking

V2 không mặc định phân toàn bộ booking vào tháng `stay.to`. Recognition allocation cần rule được phê duyệt. Các phương án hỗ trợ gồm recognize tại service completion hoặc allocate theo ngày lưu trú. Quyết định chính thức nằm trong `OPEN_QUESTIONS.md`.

