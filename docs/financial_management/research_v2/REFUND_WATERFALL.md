# Refund Waterfall

## Mục tiêu

Refund phải trả đúng bên đã thực sự chịu tiền, đồng thời điều chỉnh obligation, funding, subsidy budget và payout exposure.

## Waterfall quyết định

```mermaid
flowchart TD
  A[Refund request] --> B{Booking/amount refundable?}
  B -- No --> X[Reject with reason]
  B -- Yes --> C[Place financial hold]
  C --> D{Hotel already paid?}
  D -- No --> E[Reduce/hold hotel payable]
  D -- Yes --> F[Create hotel recovery receivable if contract requires]
  E --> G{Customer paid AIRREST?}
  F --> G
  G -- Yes --> H[Create customer refund payable]
  G -- No --> I{Customer paid hotel directly?}
  I -- Yes --> J[Hotel refund responsibility or offset per approved contract]
  I -- No --> K[No customer cash refund]
  H --> L[External refund and reconciliation]
  J --> M[Evidence and settlement adjustment]
  K --> N[Adjust subsidy/obligation]
  L --> N
  M --> N
```

## Quy tắc theo nguồn tiền

| Tình huống | Customer | Payer subsidy | Hotel obligation |
|---|---|---|---|
| Cancel trước recognition | hoàn customer amount đã thu | release budget reservation | projected obligation cancel |
| Refund sau recognition, chưa payout hotel | refund customer theo policy | reduce/reverse payer receivable nếu contract cho phép | reduce/hold payable |
| Refund sau payout hotel | refund customer | subsidy adjustment/recovery | create hotel recovery hoặc AIRREST loss theo approved policy |
| Cash at hotel | hotel hoàn direct portion theo contract | AIRREST xử lý subsidy portion | offset/recovery trong settlement |
| Payer đã funding thừa sau adjustment | không tự trả customer | partner credit/refund/offset theo contract | separate from customer refund |

## Concurrency

Refund approval phải đặt hold trước khi payout request reserve cùng obligation. Payout worker revalidate hold ngay trước external send. Nếu payout đã ở `PROCESSING` hoặc `UNKNOWN`, refund đi vào pending resolution thay vì giả định tiền chưa chuyển.

## Provider unknown state

Timeout không được coi là failure. Hệ thống query provider/bank bằng idempotency key và external reference trước retry. Nếu provider không có khả năng xác minh chắc chắn, chuyển manual reconciliation.

