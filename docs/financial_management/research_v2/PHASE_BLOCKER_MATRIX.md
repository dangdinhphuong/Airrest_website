# AIRREST-FINANCE-DESIGN-FREEZE-001 — Phase Blocker Matrix

## 1. Kết luận chính

Sau khi đối chiếu P0–P10 với 20 Open Question, **không có phase P0–P10 nào ở trạng thái toàn phần có thể implementation-complete và production-freeze mà hoàn toàn không phụ thuộc quyết định còn mở**.

Tuy nhiên có các **implementation slice trung lập** có thể làm trước mà không quyết định thay Owner. Slice đầu tiên được chốt trong `FIRST_IMPLEMENTATION_SCOPE.md` là `FIS-01 — Financial Core Neutral Kernel`, nằm trong Phase 1.

P0 là governance/decision foundation. Công việc tài liệu và generic master/versioning design có thể tiếp tục, nhưng P0 exit không thể PASS khi OQ legal/contract liên quan chưa được xử lý.

## 2. Blocker matrix P0–P10

| Phase | Scope | Open decisions chính | Primary blocker | Có thể implement độc lập? | Phần có thể làm trước | Điều kiện để phase full PASS |
|---|---|---|---|:---:|---|---|
| P0 | Governance, Legal Entity, Contract | OQ-01,02,05,10,16,18 | `BLOCK_PRODUCTION` + decision gate | PARTIAL | generic legal entity ID, contract version/effective dating framework, decision register | legal/tax/security decisions phù hợp enabled scope có evidence |
| P1 | Financial Core | OQ-03,04,13,20 | `BLOCK_IMPLEMENTATION` cho business posting policy | PARTIAL | finance event, idempotency, journal engine, balance check, reversal, audit, outbox, generic period state | posting/recognition/revenue/correction rules được phê duyệt cho enabled events |
| P2 | Money Custody, Allocation, Treasury | OQ-02,09,11,19 | `BLOCK_PRODUCTION` cho custody/fee; FULL optional | PARTIAL | cash transaction abstraction, Payment Allocation engine, unmatched queue, reservation buckets | legal custody, fee policy và enabled liquidity rules được phê duyệt |
| P3 | Entitlement, Subsidy, Passenger | OQ-06,16,18 | `BLOCK_IMPLEMENTATION` cho reserve/commit semantics | PARTIAL | policy versioning, consume-key uniqueness, generic state machine, synthetic provenance | reserve milestone, service scope và production PII policy được phê duyệt |
| P4 | Booking Finance | OQ-03,16 + Direct Collection correction DF-DC-01 | `BLOCK_IMPLEMENTATION` | NO cho full phase | immutable booking finance snapshot và allocation interfaces có thể thiết kế/test synthetic | recognition/service scope chốt, DF-DC-01 được phản ánh vào posting/data model |
| P5 | AR/AP Obligations | OQ-03,10,13,14 | `BLOCK_IMPLEMENTATION` | NO cho full phase | generic obligation aggregate và separate payable/receivable structure | recognition/cross-period rule chốt; netting disabled hoặc approved rule |
| P6 | Settlement, Cut-off, Due Date | OQ-07,13,14,20 | `BLOCK_IMPLEMENTATION` do cross-period/correction | PARTIAL | deterministic cycle snapshot, cut-off engine, configurable due fields | recognition period rule, dispute/correction policy và production config được quyết định |
| P7 | Payout Engine | OQ-08,09,10,11,12,17 | `BLOCK_SANDBOX` cho external execution | PARTIAL | eligibility calculator, FUNDED policy math, reservation, beneficiary snapshot, state machine | provider semantics verified; enabled FULL/PARTIAL/netting/fee/threshold policies approved |
| P8 | Refund, Recovery | OQ-11,12,15,20 | `BLOCK_IMPLEMENTATION` cho post-payout recourse | NO cho full phase | generic refund hold, idempotency, source trace, pre-payout refund branch | provider semantics, recourse matrix và correction policy chốt |
| P9 | Reconciliation, Close, Reporting | OQ-04,05,11,13,19,20 | `BLOCK_IMPLEMENTATION` cho accounting close/report policy | PARTIAL | exact-match reconciliation, exception queue, operational/accounting label separation | tax/revenue/period/tolerance/correction policies approved |
| P10 | Migration, Sandbox, Production | tất cả OQ ảnh hưởng enabled scope | `BLOCK_PRODUCTION` | NO | migration tooling design và synthetic dry-run plan | all production blockers for enabled scope closed, UAT/audit PASS |

## 3. Các slice có thể implementation mà không quyết định thay Owner

### FIS-01 — P1 Financial Core Neutral Kernel

**Có thể bắt đầu ngay sau khi Owner cho phép implementation**, vì behavior không cần chọn principal/agent, recognition milestone, revenue timing, payout policy hay tax treatment.

Bao gồm.

- immutable `finance_event` identity và idempotency contract
- double-entry journal header/line engine
- debit = credit validation theo currency
- immutable posted journal
- exact reversal link
- financial audit event
- transactional outbox pattern
- generic finance period state shell, chưa encode materiality/reopen policy cuối
- synthetic legal entity references để test isolation

Không bao gồm AE-04/AE-06 recognition posting activation, revenue posting, Customer Funds custody production behavior, subsidy, payout, refund hoặc Direct Collection.

### FIS-02 — P2 Payment Allocation Infrastructure

Có thể làm **sau FIS-01** nếu implementation team giữ source-of-funds trung lập.

- cash transaction abstraction
- exact/partial/over/unmatched allocation
- unique allocation constraints
- no silent auto-fee
- synthetic incoming transaction test

Chưa cho phép kết luận AIRREST có quyền custody tiền thật. OQ-02 vẫn `BLOCK_PRODUCTION`.

### FIS-03 — P7 Internal Payout Calculator

Có thể làm sau P5 obligation interface ổn định dưới dạng pure calculation library/test fixture.

- `eligible_obligation`
- `valid_funding`
- FUNDED/FULL/PARTIAL formula tests
- no bank send

FULL không production-enable trước OQ-09. PARTIAL manual request không production-enable trước OQ-08. External payout không sandbox-verified trước OQ-12.

## 4. Direct Collection freeze rule — DF-DC-01

Yêu cầu mới đã được xác nhận trong task này.

> Phần tiền khách **chưa trả trực tiếp khách sạn** không mặc nhiên trở thành nghĩa vụ AIRREST.

Mô hình freeze.

```text
hotel_gross_entitlement
  = giá trị dịch vụ hotel hợp lệ theo booking/contract

customer_direct_expected
  = phần customer chịu và được cấu hình trả trực tiếp hotel

customer_direct_verified
  = phần hotel thực tế đã thu và có evidence hợp lệ

customer_direct_unpaid
  = max(0, customer_direct_expected - customer_direct_verified)

airrest_platform_payable_to_hotel
  = payer_subsidy_component
    + customer_cash_collected_by_airrest_and_due_to_hotel
    + approved_airrest_guarantee_component
    - approved_commission_or_valid_platform_offsets
```

Đối với `AT_HOTEL` thuần túy, nếu AIRREST không có guarantee cho customer portion.

```text
Room gross entitlement        500.000
Payer subsidy                 299.000
Customer direct expected      201.000
Customer direct verified      100.000
Customer direct unpaid        101.000

AIRREST platform payable      299.000
Customer -> Hotel còn phải thu 101.000
```

Không được tính `500.000 - 100.000 = 400.000` thành AIRREST payable.

### Tác động lên baseline hiện tại

Các mô tả cũ kiểu “gross Hotel Payable 500.000 rồi chỉ offset amount direct collection đã VERIFIED” không đủ an toàn khi customer trả thiếu. Trước P4 implementation phải sửa/diễn giải Accounting Event Matrix theo **payment responsibility split**, không theo giả định “unverified direct amount = AIRREST liability”.

DF-DC-01 không tạo Open Question mới vì đây là yêu cầu explicit của Owner trong task Design Freeze. Nó cũng không tự quyết recognition milestone của OQ-03.

## 5. Gate theo blocker type

### BLOCK_IMPLEMENTATION

Không được hard-code business behavior cuối. Kernel/abstraction không phụ thuộc quyết định vẫn được phép làm.

Các OQ chính gồm OQ-03, OQ-04, OQ-06, OQ-13, OQ-15, OQ-16, OQ-20.

### BLOCK_SANDBOX

Mock/synthetic test vẫn chạy. Không được gọi là provider E2E verified nếu external contract chưa có.

OQ-12 là blocker chính. Real passenger feed cũng cần source/provenance/security evidence trước external-like test với dữ liệu thật.

### BLOCK_PRODUCTION

Capability có thể được code và test nhưng không bật tiền/dữ liệu thật.

OQ-01, OQ-02, OQ-05, OQ-11, OQ-18 là global/major production gates. OQ-09 là production gate nếu FULL_PAYOUT bật.

### NON_BLOCKING

Decision có thể trì hoãn nếu MVP dùng safe default hoặc disable feature.

- OQ-07 — fields configurable, chưa chốt value production.
- OQ-08 — disable manual partial request.
- OQ-09 — dùng FUNDED_PAYOUT, disable advance.
- OQ-10 — disable netting.
- OQ-14 — generic dispute state, chưa auto-expire theo SLA production.
- OQ-17 — dùng dual-control bảo thủ cho sensitive action.
- OQ-19 — exact amount/reference, ambiguous match vào exception.

## 6. Thứ tự khả thi sau Owner approval cho implementation

```text
FIS-01 P1 Neutral Financial Core
   -> FIS-02 Payment Allocation Infrastructure
   -> owner decisions / phase-specific gates
   -> P3/P4/P5 business finance
   -> P6/P7 settlement and payout
   -> P8 refund/recovery
   -> P9 close/reporting
   -> P10 production readiness
```

Không bắt đầu P4 Direct Collection posting hoặc P5 recognition bằng assumption để “đi trước” Owner decision.

