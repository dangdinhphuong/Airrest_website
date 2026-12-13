# Financial Business Model V2.0

## 1. Mô hình trách nhiệm

```mermaid
flowchart LR
  AP[Airport/Payer Legal Entity] -->|Subsidy receivable/funding| AR[AIRREST Legal Entity]
  C[Customer] -->|Customer portion online| AR
  C -->|Customer portion cash/direct| H[Hotel Legal Entity]
  AR -->|Settlement/Payout| H
  H -->|Refund/Recovery when applicable| AR
  AR -->|Customer refund when applicable| C
```

Admin là actor vận hành của AIRREST, không phải chủ thể công nợ.

## 2. Các đại lượng tiền bắt buộc tách riêng

Mỗi booking phải có tối thiểu các dimension:

`room_gross`, `eligible_room_amount`, `subsidy_award`, `subsidy_used`, `customer_room_payable`, `customer_non_room_payable`, `customer_total_payable`, `hotel_gross_receivable`, `customer_direct_collection`, `airport_receivable`, `hotel_payable`, `commission`, `fee`, `tax`, `refund_reserved`, `payout_in_process`, `payout_eligible`.

### Công thức subsidy

```text
subsidy_used = MIN(eligible_subsidy_award, eligible_room_amount)
customer_room_payable = eligible_room_amount - subsidy_used
unused_subsidy = eligible_subsidy_award - subsidy_used
```

`unused_subsidy` không chuyển thành tiền mặt và không tự động áp sang dịch vụ khác trừ khi policy được phê duyệt cho phép.

Ví dụ phòng 200.000đ, policy tối đa 299.000đ. `subsidy_used=200.000`, khách trả tiền phòng `0`, sân bay chịu `200.000`, phần 99.000 không sử dụng.

## 3. All-or-nothing traveler verification

Ưu đãi chỉ áp dụng khi toàn bộ hành khách khai trong yêu cầu subsidy khớp tập dữ liệu đủ điều kiện của payer theo rule đã phê duyệt. Một người sai làm yêu cầu subsidy không được áp dụng. Hệ thống phải trả về danh sách trường/người không khớp đủ để sửa, nhưng không được lộ dữ liệu cá nhân của hành khách khác.

## 4. Online payment

Ví dụ room 500.000đ, subsidy 299.000đ, customer portion 201.000đ.

1. Booking lock giá và subsidy snapshot.
2. Customer thanh toán online 201.000đ.
3. Khi đạt recognition milestone, hotel gross obligation = 500.000đ.
4. Payer receivable = 299.000đ.
5. Nguồn customer đã funded = 201.000đ.
6. Hotel payout eligibility phụ thuộc payout policy, holds, funding và advance limit.

## 5. Cash/direct at hotel

Với cùng ví dụ, hotel trực tiếp thu 201.000đ từ customer.

- hotel gross receivable vẫn là 500.000đ ở tầng nghiệp vụ.
- direct collection offset = 201.000đ.
- AIRREST net payable cho hotel trước commission/recovery = 299.000đ.
- payer receivable = 299.000đ.

AIRREST không được báo cáo 201.000đ này là cash đã nhận vào ngân hàng của mình.

## 6. Lifecycle nghĩa vụ

```mermaid
stateDiagram-v2
  [*] --> PROJECTED
  PROJECTED --> RECOGNIZED: recognition milestone
  PROJECTED --> CANCELLED: booking cancelled before recognition
  RECOGNIZED --> ADJUSTED: approved correction
  RECOGNIZED --> PARTIALLY_SETTLED
  PARTIALLY_SETTLED --> SETTLED
  RECOGNIZED --> SETTLED
  ADJUSTED --> PARTIALLY_SETTLED
  ADJUSTED --> SETTLED
```

Paid history không sửa. Sai sót được reversal/adjustment bằng event mới.

## 7. Funding lifecycle

Nguồn tiền được quản lý độc lập theo nguồn `CUSTOMER`, `PAYER`, `AIRREST_ADVANCE`, `HOTEL_RECOVERY`, `OTHER_APPROVED`.

Một khoản funding phải có external reference, amount, confirmed status, account/cash location và allocation records. Tiền `PENDING` hoặc `UNKNOWN` không được coi là available funding.

## 8. Ba chính sách payout

Gọi `O` là outstanding recognized payable sau amount đã trả và valid offset. Gọi `H` là active refund/dispute/risk hold, `E = MAX(0, O - H)` là obligation hiện đủ điều kiện xét chi trả, `F` là valid available funding và `A` là approved advance capacity.

| Policy | Payout eligible |
|---|---|
| FULL_PAYOUT | `E` nếu `F + A >= E`, ngược lại `0` |
| FUNDED_PAYOUT | `E` nếu `F >= E`, ngược lại `0` |
| PARTIAL_PAYOUT | `MIN(E, F)` |

`Owed to hotel` không đổi chỉ vì payer chưa chuyển tiền. Chỉ `payout_eligible` thay đổi.

## 9. Request payout và lịch định kỳ

- Payee được yêu cầu chi trả bất cứ lúc nào khi có amount đủ điều kiện theo contract/policy.
- Nếu không có yêu cầu, scheduler theo cấu hình sẽ tạo reminder/settlement cycle. Default business proposal là ngày 5 hàng tháng, nhưng ngày chạy và `due_days` phải cấu hình được.
- Việc gửi thông báo không tự động đồng nghĩa approve hoặc chuyển tiền.
- Yêu cầu trùng phải idempotent và không reserve cùng amount hai lần.

## 10. Refund và payout concurrency

Khi refund/dispute có khả năng làm giảm hotel payable, hệ thống đặt financial hold trên obligation/funding liên quan trước khi tạo payout instruction. Payout worker phải revalidate hold và outstanding ngay trước external send.

## 11. Công nợ hai chiều

Mỗi partner có thể đồng thời có payable và receivable. Không net tự động chỉ vì cùng partner. Netting cần contract cho phép, cùng legal entity/currency, approved instruction, audit trail và reference tới các obligations bị bù trừ.

## 12. AIRREST advance

Advance là nguồn vốn riêng, có limit theo payer/hotel/contract/portfolio. Chi advance tạo exposure cần theo dõi aging, recovery, stop condition và escalation. Payer từ chối subsidy sau khi AIRREST ứng vốn không được xóa hotel obligation đã hợp lệ. Nó chuyển thành receivable/risk exposure theo contract.

