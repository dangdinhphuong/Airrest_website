# Settlement & Payout Policy V2

## Settlement khác payout

Settlement xác nhận số liệu. Payout là chuyển tiền. `LOCKED settlement` không đồng nghĩa `PAID`.

## Payout amount model

```text
outstanding = recognized_payable
            - settled_success_amount
            - valid_offsets

eligible_obligation = max(0,
            outstanding
            - active_refund_or_dispute_holds
            - amount_reserved_by_other_open_payouts)

valid_funding = confirmed_allocated_funding
              - funding_reserved_for_other_payouts
              - refund_reserve

FULL_PAYOUT    = eligible_obligation if valid_funding + approved_advance_available >= eligible_obligation else 0
FUNDED_PAYOUT  = eligible_obligation if valid_funding >= eligible_obligation else 0
PARTIAL_PAYOUT = min(eligible_obligation, valid_funding)
```

Hold và payout reservation không làm giảm bản chất recognized obligation. Chúng chỉ làm giảm amount được phép đưa vào payout mới. `payout_in_process` được reserve khỏi eligible cho request khác.

## Request anytime

Hotel Finance có thể gửi request khi có eligible amount. Request không được tự chọn amount lớn hơn eligible. Hệ thống có thể cho request nhỏ hơn eligible nếu contract cho phép partial manual request.

## Scheduled fallback

Cấu hình đề xuất gồm `cycle_day`, `due_days`, `reminder_days`, timezone và holiday rule. Giá trị default business proposal là ngày 5 hàng tháng. Giá trị production phải được chủ dự án phê duyệt.

Đến cycle day, nếu payer có receivable due hoặc hotel có payable eligible mà chưa có open request, hệ thống tạo settlement/reminder theo contract. Scheduler phải idempotent theo partner + cycle + obligation set.

## Maker-checker

Người tạo payout không được tự approve payout vượt ngưỡng cấu hình. Bank beneficiary thay đổi gần thời điểm payout có thể trigger cooling period hoặc additional checker theo risk policy được phê duyệt.

## Bank execution

`CREATED → APPROVED → PROCESSING → SUCCEEDED | FAILED | UNKNOWN`.

UNKNOWN reserve amount. Không retry bằng instruction mới cho tới khi query bank/provider xác nhận instruction cũ không thành công.

## Negative balance

Nếu hotel net balance âm, không tạo payout. Tạo partner receivable/recovery case. Netting chỉ khi contract cho phép và có instruction được approve.

## Current-system migration rule

`hotel_payouts` hiện tại có thể được dùng làm nguồn migration/reference, nhưng không được coi là payout execution truth nếu chỉ có manual `payment_ref` mà chưa đối soát bank.

