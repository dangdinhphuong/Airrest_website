# AIRREST Financial Business Plan V3

## 1. Mục đích và phạm vi

Tài liệu này là kế hoạch nghiệp vụ Finance V3 cho mô hình AIRREST. Phạm vi giữ nguyên chuỗi trách nhiệm tài chính cốt lõi.

```text
SÂN BAY / PAYER  <->  AIRREST  <->  KHÁCH SẠN
                           ^
                           |
                     KHÁCH HÀNG
```

Khách hàng là bên sử dụng dịch vụ và có thể thanh toán phần tiền còn lại sau subsidy cho AIRREST hoặc thanh toán trực tiếp tại khách sạn theo phương thức booking.

V3 không thay đổi bản chất subsidy. Subsidy làm giảm phần tiền phòng khách phải trả. Khách sạn vẫn được hưởng giá trị phòng hợp lệ theo booking, hợp đồng và các adjustment hợp lệ. Phần subsidy hợp lệ do Payer chịu.

Tài liệu này chỉ xác định nghiệp vụ, dependency, control và acceptance. Nó không phê duyệt bất kỳ Open Question nào trong `OPEN_QUESTIONS.md`.

---

## 2. Nguyên tắc kiến trúc tài chính theo dependency

Thứ tự V3 bắt buộc đi từ nền tảng tài chính đến nghiệp vụ booking.

1. Governance, legal entity, contract version và master-data effective dating.
2. Financial Core.
3. Double-entry Subledger.
4. Accounting Event Matrix.
5. Financial Invariants.
6. Money custody, Customer Funds Held, Payment Allocation và Treasury Liquidity.
7. Entitlement Reservation, subsidy budget và passenger verification.
8. Booking Finance.
9. Accounts Receivable và Accounts Payable.
10. Settlement, cut-off, due date và dispute.
11. Payout request, policy engine và bank execution.
12. Refund, recovery và concurrency.
13. Reconciliation, period close và reporting.

Booking Finance không được trở thành nguồn sự thật kế toán độc lập. Mọi nghiệp vụ có tác động tài chính phải đi qua Financial Event, posting rule hoặc NO-POST rule, idempotency, audit và các invariant tương ứng.

---

## 3. Financial Core

### 3.1. Financial Event

Mỗi sự kiện tài chính cần tối thiểu các thuộc tính sau.

- `event_id`
- `event_type`
- `event_key`
- `occurred_at`
- `effective_at`
- `legal_entity_id`
- `contract_version_id`
- `currency`
- `source_type`
- `source_id`
- `source_version`
- `idempotency_key`
- `correlation_id`
- `causation_id`
- `payload_hash`
- `created_by`
- `created_at`

`event_key` và `idempotency_key` phải ngăn duplicate posting. Event đến sai thứ tự phải được giữ và xử lý theo rule phiên bản hoặc exception queue, không được làm sai số dư.

### 3.2. Double-entry Subledger

Subledger là nguồn kế toán nội bộ cho các báo cáo tài chính của AIRREST. Mỗi journal đã post phải cân bằng debit và credit theo currency.

Các nhóm tài khoản tối thiểu tiếp tục dùng theo `CHART_OF_ACCOUNTS.md`.

- Bank Cash
- PSP Clearing
- Payout In Transit
- Payer Subsidy Receivable
- Partner Recovery Receivable
- Customer Funds Held
- Hotel Payable
- Partner Credit Balance
- Customer Refund Payable
- Service Settlement Clearing
- Direct Collection Clearing
- Commission
- Service Fee
- PSP/Bank Fee
- Credit Loss
- Subsidy budget memo accounts
- AIRREST advance exposure memo

Journal đã post là immutable. Mọi sửa sai dùng adjustment hoặc reversal có reference đến giao dịch gốc.

### 3.3. Accounting Event Matrix

V3 giữ AE-01 đến AE-24 làm baseline. Mỗi implementation phase phải chỉ rõ event nào được tạo, trigger nào kích hoạt, posting nào được dùng và acceptance test nào chứng minh event chỉ được ghi một lần.

Không được thêm posting ngầm trong Booking, Settlement hoặc Payout mà không có mapping vào Accounting Event Matrix.

### 3.4. Financial Invariants

20 invariant trong `FINANCIAL_INVARIANTS.md` là acceptance rule bắt buộc. V3 bổ sung cách áp dụng chúng vào từng phase, không thay số thứ tự và không tạo invariant cạnh tranh với baseline.

Các invariant đặc biệt quan trọng cho V3 gồm cân bằng journal, giới hạn subsidy, budget không âm, unique entitlement consumption, funding allocation không vượt funding confirmed, payout reservation không vượt payable, giữ reservation khi PROCESSING hoặc UNKNOWN, refund hold trước payout, immutable journal và beneficiary snapshot, query trước retry UNKNOWN, cash-at-hotel không làm tăng Bank Cash của AIRREST, payer receivable chỉ giảm sau cash confirmation và RLS theo legal entity.

---

## 4. Customer Funds Held và Payment Allocation

### 4.1. Bản chất Customer Funds Held

Tiền khách chuyển online cho AIRREST trước khi được apply vào service được theo dõi ở `Customer Funds Held`.

Ví dụ booking phòng 500.000 đồng, subsidy 299.000 đồng và khách thanh toán online 201.000 đồng.

```text
Bank Cash                  +201.000
Customer Funds Held        +201.000 liability
```

Khi service đạt recognition milestone đã được Accounting phê duyệt, phần 201.000 đồng mới được apply vào Service Settlement Clearing theo AE-05.

### 4.2. Payment Allocation

Một khoản tiền vào không được tự động coi là thanh toán cho một booking chỉ vì amount trùng nhau. Allocation phải có evidence và reference.

Payment Allocation cần hỗ trợ.

- exact match theo payment intent hoặc provider reference
- partial payment
- overpayment
- late success sau booking expiry
- một bank transaction phân bổ cho nhiều obligation nếu business rule cho phép
- nhiều bank transaction cùng thanh toán một obligation
- reversal hoặc reallocation có audit
- unmatched cash queue

State machine đề xuất.

```text
UNMATCHED
  -> PARTIALLY_ALLOCATED
  -> ALLOCATED
  -> REVERSED

UNMATCHED -> ALLOCATED
PARTIALLY_ALLOCATED -> ALLOCATED
```

Allocation không thay thế accounting posting. Nó là bằng chứng liên kết cash transaction với obligation và event.

### 4.3. Customer funds state

Customer cash lifecycle phải độc lập với booking status.

```text
PENDING
  -> CONFIRMED
  -> HELD
  -> APPLIED
  -> REFUND_RESERVED
  -> REFUNDED

PENDING -> FAILED
CONFIRMED -> UNMATCHED nếu chưa xác định booking
```

Không được dùng tiền đang refund reserve hoặc outbound UNKNOWN như liquidity tự do.

---

## 5. Treasury Liquidity Control

Treasury phải phân biệt cash thật và quyền được chi.

Các bucket tối thiểu.

- bank confirmed cash
- PSP clearing
- customer funds held
- payer confirmed funding
- funding allocated cho obligation
- payout reserved
- refund reserved
- payout in transit
- outbound UNKNOWN reserved
- approved AIRREST advance capacity
- available AIRREST liquidity

`recognized payable` không đồng nghĩa `cash available`.

`confirmed funding` không đồng nghĩa `free cash` nếu khoản đó đã được reserve cho obligation hoặc refund khác.

Khái niệm `AIRREST advance exposure` chỉ là chiều quản trị rủi ro và hạn mức. Nếu Payer Subsidy Receivable đã ghi nhận asset thì không được tạo thêm một accounting asset thứ hai cho cùng exposure.

Một công thức kiểm soát payout ở mức nghiệp vụ.

```text
eligible_obligation
  = max(0,
      recognized_payable
      - successful_payout
      - valid_offsets
      - active_refund_or_dispute_holds
      - amount_reserved_by_other_open_payouts)

valid_funding
  = confirmed_allocated_funding
      - funding_reserved_for_other_payouts
      - refund_reserve

approved_advance_available
  = min(
      payer_limit_remaining,
      hotel_limit_remaining_if_used,
      portfolio_limit_remaining,
      available_airrest_cash_approved_for_advance)
```

Nguồn cash nào được phép tài trợ payout phải tuân theo OQ-01, OQ-02, contract và quyết định kế toán. V3 không tự giả định Customer Funds Held có thể được dùng như vốn tự do.

---

## 6. Entitlement Reservation Lifecycle

### 6.1. Mục tiêu

Entitlement phải được giữ trước khi consume để chống hai booking đồng thời dùng cùng quyền lợi hoặc làm budget âm.

State machine độc lập.

```text
AVAILABLE
  -> RESERVED
  -> COMMITTED
  -> CONSUMED

RESERVED -> RELEASED
RESERVED -> EXPIRED
COMMITTED -> RELEASED theo approved cancellation rule
CONSUMED -> ADJUSTED theo refund/correction
```

Mốc chính xác cho `RESERVED` và `COMMITTED` vẫn phụ thuộc OQ-06.

### 6.2. Reservation key

Reservation phải khóa theo một consume key ổn định. Key tối thiểu phải gắn được với Payer, policy version, flight reference, passenger identity reference và benefit period.

Không dùng CCCD raw làm public key hoặc log key. Dùng token hoặc hash có quản trị khóa phù hợp.

### 6.3. Expiry và release

Reservation chưa thành booking phải có TTL. Hết TTL sẽ release budget và entitlement trong cùng transaction hoặc workflow có idempotency.

Cancellation trước recognition xử lý release theo policy snapshot. Cancellation sau recognition đi qua refund hoặc adjustment lifecycle.

---

## 7. Passenger data provenance và xác minh nguồn dữ liệu

Việc verify entitlement không chỉ kiểm tra giá trị trường. Hệ thống phải chứng minh nguồn dữ liệu nào đã xác nhận hành khách.

Mỗi verification record cần lưu metadata tối thiểu.

- `source_system`
- `source_dataset_or_feed`
- `source_record_reference`
- `source_received_at`
- `source_effective_at`
- `source_version`
- `verification_rule_version`
- `verification_result`
- `matched_field_mask`
- `evidence_hash`
- `verified_at`
- `verified_by_system_or_actor`

Không lưu bản sao raw của toàn bộ manifest nếu không cần thiết. Không hiển thị dữ liệu gốc nhạy cảm để giúp khách đoán CCCD hoặc thông tin của người khác.

Nguồn production phải được xác minh về authority, schema, freshness, transport authenticity và quyền sử dụng dữ liệu. Sandbox có thể dùng synthetic passenger source nhưng phải đánh dấu rõ `SYNTHETIC` để không bị nhầm với production evidence.

OQ-18 tiếp tục là gate cho retention, encryption và tokenization cụ thể.

---

## 8. Subsidy granularity và nhiều hành khách, phòng, đêm

### 8.1. Các lớp cần tách

Subsidy phải tách ít nhất bốn lớp.

1. Passenger eligibility.
2. Entitlement award.
3. Booking-level subsidy cap.
4. Allocation xuống room line và room-night line.

Không được chỉ lưu một `discount_total` mà mất dấu người nào tạo entitlement và phòng nào đã hấp thụ subsidy.

### 8.2. Adult, child và infant

Mỗi passenger có `passenger_type` theo policy snapshot. Tuổi được tính tại thời điểm chuyến bay hoặc mốc policy quy định, không dùng tuổi hiện tại tại thời điểm xem báo cáo.

Policy phải cấu hình được.

- adult eligible hoặc không
- child eligible hoặc không
- infant eligible hoặc không
- award riêng theo nhóm tuổi
- giấy tờ bắt buộc theo nhóm
- rule xác minh danh tính theo nguồn dữ liệu thực tế

V3 không tự quyết child nhận cùng award với adult.

### 8.3. All-or-nothing validation

Theo yêu cầu nghiệp vụ hiện tại, nếu danh sách đăng ký subsidy có một người không khớp thì yêu cầu apply chưa được chấp nhận. UI phải trả về người và trường bị sai theo cách masked, không trả raw source value.

Rule này áp dụng ở bước apply request. Hệ thống vẫn phải giữ result riêng cho từng passenger để audit.

### 8.4. Công thức booking subsidy

Mô hình tổng quát.

```text
passenger_award_total
  = aggregate(policy_award_for_each_verified_passenger)

booking_award_cap
  = policy_limit_after_passenger_and_booking_rules

eligible_room_amount
  = sum(eligible_room_night_amount)

subsidy_used
  = min(passenger_award_total,
        booking_award_cap,
        eligible_room_amount,
        remaining_budget_if_budgeted)
```

Nếu policy dùng award theo booking hoặc theo room thay vì theo passenger thì `passenger_award_total` được thay bằng kết quả award engine tương ứng. Policy snapshot phải lưu `award_basis` và rule version để giải thích kết quả về sau.

### 8.5. Nhiều phòng và nhiều đêm

Booking cần có room line và room-night line. Mỗi line lưu gross room amount, eligible amount, subsidy allocated, customer portion và commission snapshot nếu có.

Tổng các allocation phải bằng `subsidy_used` sau xử lý rounding.

```text
sum(room_night_subsidy_allocated) = subsidy_used
```

Phương pháp allocation cụ thể phải deterministic và snapshot. Nếu contract chưa quy định phương pháp, implementation có thể dùng một rule cấu hình được. Không được silently đổi rule sau khi booking đã confirm.

Phần subsidy dư không đổi thành tiền mặt và không tự chuyển sang dịch vụ khác. OQ-16 tiếp tục kiểm soát phạm vi shuttle hoặc service fee.

### 8.6. Ví dụ booking nhiều phòng

```text
Phòng A, đêm 1               300.000
Phòng A, đêm 2               300.000
Phòng B, đêm 1               400.000
Eligible room amount       1.000.000
Award hợp lệ                 700.000
Subsidy used                 700.000
Customer room payable        300.000
```

Allocation chi tiết phải cộng lại đúng 700.000 đồng và giữ snapshot để refund hoặc adjustment có thể đảo đúng line.

---

## 9. Booking Finance

Booking Finance sử dụng các foundation phía trước và không tự tạo logic accounting riêng.

Booking finance snapshot cần tối thiểu.

```text
room_gross
eligible_room_amount
subsidy_award
subsidy_used
customer_room_payable
customer_total_payable
hotel_gross_receivable
customer_direct_collection
payer_receivable
hotel_payable
commission
service_fee
tax
refund_reserved
payout_in_process
payout_eligible
policy_version_id
contract_version_id
pricing_version
```

Snapshot phải lưu line-level details cho multi-room và multi-night.

### 9.1. Online payment example

```text
Room gross                   500.000
Subsidy used                 299.000
Customer pays AIRREST        201.000
Hotel gross payable          500.000
Payer receivable             299.000
```

Posting sequence theo baseline.

1. AE-01 nhận 201.000 đồng vào Bank Cash và Customer Funds Held.
2. AE-04 ghi gross Hotel Payable 500.000 đồng.
3. AE-05 apply Customer Funds Held 201.000 đồng vào Service Settlement Clearing.
4. AE-06 ghi Payer Subsidy Receivable 299.000 đồng.

### 9.2. Direct collection example

```text
Room gross                   500.000
Subsidy used                 299.000
Hotel collected direct       201.000
Hotel payable after offset   299.000
Payer receivable             299.000
AIRREST Bank Cash increase         0
```

Direct collection chỉ offset Hotel Payable sau khi verification đạt trạng thái VERIFIED theo approved evidence rule.

---

## 10. Direct Collection Verification

Direct collection có state machine riêng.

```text
REPORTED
  -> PENDING_VERIFICATION
  -> VERIFIED
  -> APPLIED

PENDING_VERIFICATION -> REJECTED
PENDING_VERIFICATION -> DISPUTED
DISPUTED -> VERIFIED
DISPUTED -> REJECTED
```

Evidence có thể đến từ hotel POS, receipt, booking confirmation, customer confirmation hoặc nguồn khác được contract chấp nhận. V3 không tự chọn một nguồn là đủ cho production.

Chỉ `VERIFIED` mới được tạo direct-collection offset. `REPORTED` không làm giảm Hotel Payable.

Nếu amount direct collection khác customer expected amount, tạo exception và không tự ghi nhận phần chênh lệch.

---

## 11. Accounts Receivable và Accounts Payable

### 11.1. Payer receivable

`payer_receivable` được ghi nhận theo recognition milestone chính thức sau khi OQ-03 được phê duyệt.

Cash receipt từ Payer chỉ giảm receivable sau khi bank hoặc approved provider xác nhận tiền thực tế.

Partial funding phải giữ được cả số phải thu, số đã thu và số còn lại.

### 11.2. Hotel payable

Hotel payable giữ gross obligation sau valid offsets. Hold chỉ giảm payout eligibility.

```text
outstanding
  = recognized_payable
    - successful_payout
    - valid_offsets
```

Refund hold, dispute hold và open payout reservation không xóa recognized obligation.

### 11.3. Two-way balances

Hotel hoặc Payer có thể đồng thời có payable và receivable với AIRREST. Netting chỉ thực hiện khi OQ-10 và contract cho phép, có instruction, approval, reference và audit.

---

## 12. Settlement, cut-off, due date và scheduled payout

### 12.1. Settlement cut-off

Mỗi settlement cycle phải snapshot.

- legal entity
- contract version
- timezone
- cut-off timestamp
- obligation set
- adjustment set
- dispute set
- opening balance
- period movement
- closing balance

Obligation phát sinh sau cut-off đi vào cycle tiếp theo trừ khi approved adjustment rule cho phép backdated correction.

### 12.2. Settlement state

Settlement có state machine độc lập.

```text
DRAFT
  -> GENERATED
  -> SENT
  -> DISPUTED
  -> LOCKED

SENT -> LOCKED
DISPUTED -> GENERATED sau adjustment
LOCKED -> ADJUSTED_BY_NEXT_PERIOD
```

Reopen liên quan accounting period phải theo control của GAP-46 và OQ-20. `LOCKED` không đồng nghĩa `PAID`.

### 12.3. Due date

Due date là nghĩa vụ theo contract, tách khỏi ngày scheduler chạy.

Mô hình đề xuất.

```text
statement_due_at
  = approved contract rule based on lock date or service period

payout_due_at
  = approved contract rule based on eligible payable or approved request
```

Giá trị `cycle_day`, `due_days`, timezone và holiday rule vẫn cần OQ-07.

### 12.4. Scheduled payout fallback

Nếu hotel không request payout, scheduler chạy theo cấu hình. Đến cycle day, nếu có `payout_eligible > 0` và không có open request trùng obligation set thì hệ thống tạo notification hoặc payout candidate theo configuration.

Scheduler không tự đánh dấu PAID. Việc gửi thông báo cũng không phải bằng chứng chuyển tiền.

---

## 13. Payout policy applicability

Ba policy được giữ nguyên với phạm vi rõ ràng.

### 13.1. FUNDED_PAYOUT

```text
FUNDED_PAYOUT
  = eligible_obligation
    if valid_funding >= eligible_obligation
    else 0
```

Phù hợp làm baseline MVP an toàn khi AIRREST không ứng vốn. Production vẫn phải có contract mapping nguồn funding và bank execution controls.

### 13.2. FULL_PAYOUT

```text
FULL_PAYOUT
  = eligible_obligation
    if valid_funding + approved_advance_available >= eligible_obligation
    else 0
```

Chỉ được bật khi OQ-09 về advance limit và approver đã được phê duyệt, Treasury xác nhận liquidity, risk stop rules hoạt động và contract xử lý recourse đã rõ.

### 13.3. PARTIAL_PAYOUT

```text
PARTIAL_PAYOUT
  = min(eligible_obligation, valid_funding)
```

Chỉ được bật khi business owner quyết định partial request và partial payout behavior, statement allocation và remaining balance UX đã được chấp thuận. OQ-08 vẫn mở.

### 13.4. Numeric example

```text
Eligible obligation          500.000
Confirmed valid funding      201.000
Approved advance             299.000

FULL_PAYOUT                  500.000
FUNDED_PAYOUT                      0
PARTIAL_PAYOUT               201.000
```

---

## 14. Payout execution và UNKNOWN

Payout Request và Payout Instruction là hai state machine riêng.

Payout Request.

```text
REQUESTED
  -> IN_RECONCILIATION
  -> APPROVED
  -> PAYMENT_PENDING
  -> COMPLETED

IN_RECONCILIATION -> DISPUTED
IN_RECONCILIATION -> REJECTED
DISPUTED -> IN_RECONCILIATION
```

Payout Instruction.

```text
CREATED
  -> APPROVED
  -> PROCESSING
  -> SUCCEEDED

PROCESSING -> FAILED
PROCESSING -> UNKNOWN
UNKNOWN -> SUCCEEDED
UNKNOWN -> FAILED
```

`PROCESSING` và `UNKNOWN` giữ reservation. Không tạo instruction thứ hai cho cùng reserved amount cho tới khi query bank hoặc provider xác nhận instruction cũ thất bại.

Beneficiary bank data phải được snapshot khi tạo instruction. Thay đổi bank account sau đó không tự sửa instruction đã tạo.

---

## 15. Refund Waterfall

Refund bắt đầu bằng financial hold để chặn phần payable có thể bị ảnh hưởng.

Thứ tự xử lý nghiệp vụ.

1. Xác định booking và amount refundable.
2. Đặt refund hold trên obligation liên quan.
3. Xác định customer payment source.
4. Xác định hotel payout state.
5. Xác định payer subsidy funding state.
6. Tạo customer refund payable nếu AIRREST đã thu customer cash.
7. Điều chỉnh payer receivable hoặc partner credit theo contract.
8. Giảm hoặc hold Hotel Payable nếu chưa payout.
9. Tạo Partner Recovery Receivable nếu hotel đã được payout và contract cho recourse.
10. Release hoặc adjust subsidy budget theo entitlement state.
11. Execute external refund.
12. Nếu timeout thì vào UNKNOWN và query before retry.
13. Reconcile bank movement và post adjustment hoặc reversal.

Customer trả trực tiếp hotel không tạo Bank Cash của AIRREST. Phần refund direct collection thuộc trách nhiệm đã được contract xác định và cần evidence trước khi offset.

Refund và payout concurrency phải dùng shared reservation hoặc lock trên cùng obligation scope.

---

## 16. Các Financial State Machine độc lập

V3 yêu cầu tối thiểu các state machine sau không được gộp thành một booking status.

| State machine | Mục đích |
|---|---|
| Finance Event | nhận, validate, deduplicate, post hoặc exception |
| Accounting Journal | draft, posted, reversed |
| Finance Period | open, closing, closed, reopen flow |
| Customer Funds | pending, confirmed, held, applied, refund flow |
| Payment Allocation | unmatched, partial, allocated, reversed |
| Entitlement Reservation | available, reserved, committed, consumed, release/adjust |
| Subsidy Budget | available, reserved, committed, consumed, adjusted |
| Passenger Verification | pending, verified, rejected, expired |
| Direct Collection Verification | reported, pending, verified, rejected, disputed, applied |
| Obligation | projected, recognized, adjusted, partially settled, settled |
| Funding Allocation | pending, confirmed, available, reserved, consumed, reversed |
| Settlement | draft, generated, sent, disputed, locked |
| Payout Request | requested, reconciliation, approved, disputed, rejected, payment pending, completed |
| Payout Instruction | created, approved, processing, succeeded, failed, unknown |
| Refund | requested, approved, reserved, processing, succeeded, failed, unknown |
| Recovery | open, partially recovered, recovered, written off |
| Reconciliation | open, matched, exception, resolved, closed |
| Treasury Advance | requested, approved, allocated, released, expired |

Các transition phải có actor hoặc system trigger, authorization, idempotency rule, side effect và audit event.

---

## 17. Reconciliation

Reconciliation tối thiểu bốn tầng.

1. Customer payment intent, provider transaction và bank statement.
2. Subsidy obligation, payer statement, payer payment và bank statement.
3. Hotel payable, payout request, payout instruction và outgoing bank transaction.
4. Business event, financial journal, bank or PSP movement và settlement report.

Exception queue phải phân loại amount mismatch, missing reference, duplicate, timing mismatch, UNKNOWN external transaction, direct collection mismatch và manual evidence.

Tolerance vẫn phụ thuộc OQ-19.

---

## 18. Period close và reporting

Settlement lock và accounting close là hai lifecycle riêng.

Close checklist tối thiểu.

- journal balance check
- unposted event check
- bank reconciliation
- PSP clearing check
- payout UNKNOWN check
- refund UNKNOWN check
- payer receivable aging
- hotel payable aging
- subsidy budget integrity
- direct collection exception
- unmatched cash
- material exception
- prior-period adjustment review

Accounting reports chỉ lấy từ subledger hoặc approved accounting view. Operational dashboard có thể lấy booking state nhưng phải ghi rõ là operational.

Các lớp báo cáo tối thiểu.

- GMV hoặc Booking Sales
- Hotel Gross Receivable
- AIRREST Revenue
- Payer Subsidy Receivable và Funding
- Customer Payment
- Customer Funds Held
- Cash Received
- Accounts Receivable
- Accounts Payable
- Payout
- Refund
- Recovery
- Commission và Service Fee
- PSP và Bank Fee
- Treasury liquidity
- Advance exposure

Revenue recognition vẫn phụ thuộc OQ-01, OQ-03 và OQ-04.

---

## 19. Security và audit

Các control bắt buộc.

- RLS hoặc server-side legal-entity scope cho finance rows
- maker-checker cho action nhạy cảm
- immutable audit event
- encryption hoặc tokenization cho CCCD và bank data theo OQ-18
- masked display
- không log full CCCD, bank account, API key, webhook secret
- idempotency và replay protection
- source provenance cho passenger feed
- beneficiary snapshot
- role separation giữa Finance Maker, Checker, Treasury, Accountant và Auditor

Production passenger feed chỉ được dùng khi provenance và authorization của nguồn đã được xác minh.

---

## 20. Blocker taxonomy

V3 phân biệt ba loại blocker.

### Implementation blocker

Một quyết định chưa rõ làm thay đổi data model, posting, state transition hoặc contract behavior và nếu code trước sẽ tạo rework hoặc sai accounting.

Các OQ ảnh hưởng mạnh gồm OQ-03, OQ-04, OQ-06, OQ-13 và OQ-16.

### Sandbox testing blocker

Một integration không thể test end-to-end nếu thiếu sandbox contract, source schema hoặc query semantics. Có thể dùng mock cho unit và deterministic integration test, nhưng không được gọi đó là external verification.

Ví dụ OQ-12 và passenger data source production contract.

### Production go-live blocker

Một vấn đề có thể cho phép xây dựng và sandbox nhưng không được bật tiền thật hoặc dữ liệu thật trước khi được phê duyệt.

Các OQ production-critical gồm OQ-01, OQ-02, OQ-03, OQ-04, OQ-05, OQ-06, OQ-09, OQ-10, OQ-11, OQ-12, OQ-13, OQ-15, OQ-16, OQ-17, OQ-18 và OQ-20.

Các OQ còn lại vẫn phải được quyết định trước khi bật feature tương ứng.

---

## 21. V3 business acceptance summary

V3 được xem là đạt business-plan review khi thỏa tất cả điều kiện sau.

- mô hình Payer, AIRREST và Hotel không thay đổi
- finance foundation đứng trước Booking Finance và AR/AP
- 20 invariant và AE-01 đến AE-24 được giữ làm baseline
- có lifecycle độc lập cho entitlement, customer funds, direct collection, payout, refund và reconciliation
- subsidy multi-person, multi-room, multi-night có data model và conservation rule rõ
- FULL, FUNDED và PARTIAL có điều kiện áp dụng rõ
- settlement cut-off, due date và scheduled payout được tách
- refund waterfall xử lý đúng nguồn tiền và payout state
- passenger data có provenance và security control
- unresolved OQ không bị biến thành quyết định production
- mọi phase có test, seed, seed report, acceptance và independent audit

Trạng thái của kế hoạch V3 là **READY FOR PLAN REVIEW**. Trạng thái implementation và production được đánh giá riêng trong `PLAN_REVIEW_REPORT.md`.

