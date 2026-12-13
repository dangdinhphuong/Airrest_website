# AS-IS Financial Audit

## 1. Phạm vi bằng chứng

Audit dựa trên source, migration, API và tài liệu hiện có trong repository tại HEAD `db18b8b`. Repository đã có nhiều thay đổi chưa commit trước khi nghiên cứu bắt đầu. Các thay đổi đó không được coi là kết quả của phase này.

## 2. Bản đồ hiện trạng 12 phân hệ

| Phân hệ | Hiện trạng | Bằng chứng chính | Đánh giá |
|---|---|---|---|
| Legal Entity & Contract | Có `payers`, `hotels`, `businesses`, `payer_hotel_rates`, chưa có mô hình pháp nhân tài chính và contract version chung | `017_airport_delay.sql`, `030_businesses.sql` | PARTIAL |
| Subsidy & Budget | Chưa có airport subsidy, entitlement, policy snapshot, budget reserve/consume | search source không có subsidy domain; `pricing.discountVnd` luôn 0 khi tạo booking | MISSING |
| Payment Management | Có SePay, AT_HOTEL, PAYER, trạng thái payment, late payment và anomaly | `bookings.service.ts`, `payments.service.ts` | PARTIAL |
| Financial Obligations | Có số tiền trong booking/payout nhưng chưa có obligation entity độc lập | `bookings`, `hotel_payouts` | MISSING CORE |
| Financial Subledger | Có append-only `ledger_entries` với 4 account vận hành | `001_init.sql` | PARTIAL |
| Treasury | Chưa có cash position, bank account ledger, funds-in-transit, advance capacity | không có schema/service tương ứng | MISSING |
| Settlement & Payout | Có payer statement tháng và hotel payout `DRAFT→LOCKED→PAID` | `024_settlements.sql`, `settlement/*` | PARTIAL |
| Refund & Dispute | Có refund lifecycle, retry, manual completion, payer statement dispute | `payments.service.ts`, `statements.ts` | PARTIAL |
| Reconciliation | Có reconcile SePay thủ công, chưa có bank statement/payout/payer multi-layer reconciliation | `reconcilePayments()` | PARTIAL |
| Credit & Risk | Có anomaly rời rạc, chưa có aging, credit limit, bad debt, advance risk | source hiện tại | MISSING |
| Accounting Integration | Có settlement adjustment, chưa có COA, journal batch, period close, GL export | source hiện tại | MISSING |
| Reporting & Audit | Có audit log và báo cáo doanh thu vận hành | `business/revenue.ts`, audit service | PARTIAL |

## 3. Payment và booking hiện tại

`bookings.service.ts` tính giá lại ở server, tạo booking `PENDING_PAYMENT` cho online, `PENDING`/`CONFIRMED` cho offline và tạo booking nội bộ `PAYER` cho luồng delay. Trường `pricing` hiện có `roomVnd`, `shuttleVnd`, `serviceFeeVnd`, `discountVnd`, `totalVnd`. `discountVnd` được gán bằng 0 trong luồng tạo booking hiện tại.

Vì vậy trường discount hiện có chỉ là khả năng lưu giá, chưa phải bằng chứng có subsidy engine.

## 4. Kiểm soát payment/refund đã có

Các điểm tích cực đã xác minh:

- `settleSuccess()` dùng transaction và khóa booking bằng `FOR UPDATE`.
- callback thành công lặp lại không ghi nhận payment lần hai.
- giao dịch đến muộn hoặc giao dịch trùng có anomaly và tạo refund.
- refund có unique key chống tạo trùng ở schema.
- `completeRefund()` chỉ ghi ledger lần đầu khi chuyển sang `REFUNDED`.
- SePay live hiện có nhánh `MANUAL_REQUIRED` cho refund khi không có API hoàn phù hợp.

Hạn chế quan trọng:

- reset refund `PROCESSING` quá 15 phút về `PENDING` phụ thuộc tính idempotent thực tế của provider. Cần xác minh provider contract trước khi áp dụng cho tiền thật.
- reconcile hiện tập trung vào payment SePay và refund, chưa phải reconciliation engine nhiều tầng.

## 5. Ledger hiện tại

`ledger_entries` dùng các account `CUSTOMER_PAID`, `HOTEL_PAYABLE`, `AIRREST_REVENUE`, `CUSTOMER_REFUNDABLE`, với signed amount và reference payment/refund. Đây là ledger vận hành hữu ích nhưng chưa có:

- journal header và journal line double-entry bắt buộc cân bằng
- account dimension theo legal entity/contract/currency/fund source
- reversal link
- period và close status
- posting rule theo financial event
- debit/credit semantics rõ ràng

Kết luận: **không thể dùng ledger hiện tại như General Ledger hoặc Finance Subledger V2 mà không thiết kế lại**.

## 6. Settlement hiện tại

`collectRoomRows()` chỉ lấy booking `payment_method='PAYER'`, status billable và phân kỳ theo tháng của `stay.to` tại giờ Việt Nam. Payer statement có `DRAFT→SENT→DISPUTED/LOCKED`. Hotel payout có `DRAFT→LOCKED→PAID`.

Các giới hạn đã xác minh:

- booking nhiều loại phòng dùng commission của loại phòng đầu tiên cho cả booking nếu contract có commission khác nhau
- hotel payout không có `REQUESTED`, `PROCESSING`, `UNKNOWN`, `FAILED`
- `markPaid()` chỉ ghi nhận đã trả và `payment_ref`, không gọi ngân hàng
- hotel chỉ xem payout `LOCKED/PAID`, không có API yêu cầu chi trả
- chưa có FULL_PAYOUT, FUNDED_PAYOUT, PARTIAL_PAYOUT
- chưa có amount funded/held/in-transit/eligible
- settlement hiện tại không bao phủ cash-at-hotel và customer+airport subsidy split

## 7. RLS và quyền

Backend có permission model rõ ở tầng API. Có `ADMIN_CONFIG_FINANCE`, `ADMIN_PAYMENT_READ/MANAGE`, `HOTEL_FINANCE_READ` và four-eyes cho thay đổi nhạy cảm của khách sạn.

Tuy nhiên migration chỉ thấy RLS được bật rõ cho `passenger_oauth_identities`. `backend/README.md` còn ghi chưa bật RLS tổng quát và API là cửa vào DB. Finance V2 cần policy DB rõ nếu Supabase REST/direct access được mở.

## 8. Notification/outbox

Email có transactional outbox với dedupe key, lease, retry và dead status. Đây là thành phần nên tái sử dụng về pattern. Chưa có generic financial event outbox để đảm bảo journal, settlement, notification và integration event cùng một transaction.

## 9. Báo cáo hiện tại

`business/revenue.ts` định nghĩa operational revenue của hotel theo booking status và `stay_from`, trong khi settlement theo tháng `stay.to`. Báo cáo này phù hợp dashboard vận hành nhưng không được coi là statutory accounting revenue.

## 10. Dependency map

```mermaid
flowchart LR
  F[Flights/Delay] --> B[Booking]
  H[Hotel inventory/rates] --> B
  B --> P[Payments]
  B --> R[Refunds/Change requests]
  B --> S[Current settlement]
  P --> L[Current ledger]
  R --> L
  S --> RP[Revenue reports]
  A[Auth/Permissions] --> P
  A --> S
  E[Email outbox] --> N[Notifications]
  B --> F2[Finance V2 obligations]
  P --> F2
  R --> F2
  S --> F2
```

## 11. Kết luận As-Is

Hệ thống có nền tảng tốt để tái sử dụng transaction, idempotency, audit, outbox pattern và settlement UI. Finance V2 vẫn cần domain model mới cho legal entity, subsidy budget, obligation, funding allocation, double-entry, treasury, payout execution, reconciliation, period close và accounting integration.

