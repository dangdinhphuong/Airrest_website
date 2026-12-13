# Financial Use Cases

Mỗi use case dưới đây có actor, precondition, trigger, main/alternative/exception, business rule, postcondition và ảnh hưởng tiền. Các định khoản minh họa tham chiếu `ACCOUNTING_EVENT_MATRIX.md`.

## UC-01 Quản lý pháp nhân và hợp đồng

- Actor: AIRREST Admin/Finance Checker.
- Precondition: actor có quyền quản lý master data.
- Trigger: tạo hoặc kích hoạt partner contract.
- Main: tạo legal entity → operating unit → contract version → effective date → checker approve.
- Alternative: sửa draft trước approve.
- Exception: overlap effective date hoặc contract terminated.
- Rules: BR-001, BR-002.
- Postcondition: contract version sẵn sàng snapshot.
- Cash/obligation: không phát sinh.
- Posting: NO-POST, master data only.

## UC-02 Cấu hình subsidy policy và budget

- Actor: Payer Finance Maker + Checker.
- Precondition: contract active.
- Trigger: cấu hình mức hỗ trợ theo điều kiện flight/delay/distance.
- Main: policy draft → budget → approval → effective.
- Exception: budget âm/period overlap.
- Rules: BR-004, BR-005, BR-037.
- Postcondition: version immutable khi đã được booking snapshot.
- Posting: NO-POST cho budget reservation, dùng budget ledger quản trị.

## UC-03 Xác minh entitlement

- Actor: Customer/System.
- Precondition: flight/passenger data tồn tại.
- Trigger: customer nhập flight + danh sách hành khách.
- Main: normalize identity → match toàn bộ → lock entitlement → tính award.
- Exception: một passenger sai → không apply subsidy và trả field/person mismatch an toàn.
- Rules: BR-006.
- Posting: NO-POST.

## UC-04 Booking online có subsidy

- Actor: Customer.
- Precondition: entitlement valid, room available.
- Main: price snapshot → subsidy cap → customer payable → payment → booking lifecycle.
- Exception: under/late/duplicate payment vào exception/refund path.
- Rules: BR-007, BR-009, BR-037..040.
- Postcondition: funding customer confirmed, obligation còn projected tới recognition milestone.
- Posting: AE-01 khi tiền customer confirmed.
- Ví dụ: room 500k, subsidy 299k, customer 201k.

## UC-05 Booking cash/direct tại hotel có subsidy

- Actor: Customer/Hotel.
- Main: booking subsidy snapshot → hotel xác nhận direct collection theo event được phép → recognition tính hotel gross và net payable.
- Rules: BR-008, BR-041.
- Posting: AE-05/AE-06 theo event matrix.

## UC-06 Booking không subsidy

- Actor: Customer.
- Main: subsidy_used=0, payment xử lý như booking thường.
- Rules: BR-037..039.
- Posting: payment/service events bình thường.

## UC-07 Recognize hotel obligation

- Actor: System.
- Trigger: recognition milestone được product/accounting approve.
- Main: lock obligation key → validate booking snapshot → create recognized obligation once → post journal.
- Exception: event duplicate → idempotent no-op.
- Rules: BR-010, BR-011, BR-013.

## UC-08 Recognize payer receivable

- Actor: System.
- Main: cùng service event tạo receivable đúng subsidy_used, không dùng policy hiện hành để tính lại.
- Rules: BR-002, BR-004, BR-040.

## UC-09 Nhận funding từ payer

- Actor: Treasury/System.
- Main: import/capture bank transaction → match → confirm funding → allocate receivable.
- Alternative: partial payment.
- Exception: over/under/unmatched.
- Rules: BR-009, BR-025, BR-026.
- Posting: AE-07.

## UC-10 Hotel request payout

- Actor: Hotel Finance.
- Precondition: recognized payable > 0.
- Main: compute eligible → create request → reserve eligible amount.
- Exception: concurrent request sees reserved amount and cannot duplicate.
- Rules: BR-020, BR-045.

## UC-11 Scheduled settlement/reminder

- Actor: Worker.
- Trigger: configured monthly day, default proposal day 5.
- Main: find due balance → create settlement/reminder idempotently.
- Alternative: existing open request → no duplicate.
- Posting: NO-POST.

## UC-12 Approve payout

- Actor: Finance Checker/Treasury.
- Main: validate beneficiary snapshot, hold, funding, limit, maker-checker → approve instruction.
- Rules: BR-003, BR-020, BR-046.

## UC-13 Execute payout

- Actor: Treasury Worker.
- Main: send idempotency key → PROCESSING → query provider → SUCCEEDED/FAILED/UNKNOWN.
- Exception: timeout → UNKNOWN, query before retry.
- Rules: BR-017, BR-027, BR-045.

## UC-14 PARTIAL_PAYOUT

- Main: eligible = min(outstanding, valid funding), reserve amount, payout, outstanding remains.
- Rules: BR-043.

## UC-15 FULL_PAYOUT dùng advance

- Main: funding + approved advance đủ full outstanding → allocate advance → full payout → create exposure.
- Exception: limit insufficient → eligible 0.
- Rules: BR-018, BR-044.

## UC-16 Customer refund

- Actor: Customer/Admin/System.
- Main: determine refundable amount → financial hold → waterfall source → external refund → reconcile → adjust obligation.
- Rules: BR-022, BR-024.

## UC-17 Dispute

- Actor: Payer/Hotel/AIRREST Finance.
- Main: open case → evidence → hold disputed amount → resolution → adjustment/release.
- Rules: BR-023.

## UC-18 Reconcile incoming cash

- Actor: Reconciliation Worker/Treasury.
- Main: import bank line → deterministic matching → matched/exception → journal link.
- Rules: BR-025.

## UC-19 Reconcile outgoing payout

- Main: match bank debit to payout instruction → success only with evidence → exception on mismatch.
- Rules: BR-027.

## UC-20 Accounting period close

- Actor: Accountant + Checker.
- Main: clear critical exceptions → reconcile → control totals → close.
- Rules: BR-032.

## UC-21 Controlled reopen

- Actor: Accountant Maker + Checker.
- Main: reason/evidence → approval → temporary reopen scope → correction → reclose.
- Rules: BR-014, BR-032.

## UC-22 Adjustment/Reversal

- Actor: Finance Maker/Checker.
- Main: create adjustment referencing original event/journal, never overwrite history.
- Rules: BR-014, BR-019.

## UC-23 Partner offboarding

- Main: freeze new business → enumerate balance/in-transit/dispute → settle/recover → terminate contract → retain audit.
- Rules: BR-029.

## UC-24 Reporting/Audit

- Actor: Partner Finance/AIRREST Finance/Auditor.
- Main: choose report basis → scope by legal entity → drill down to booking/obligation/journal/bank line.
- Rules: BR-034, BR-035.

