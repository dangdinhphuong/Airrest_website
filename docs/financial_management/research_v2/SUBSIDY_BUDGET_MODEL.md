# Subsidy & Budget Model

## Policy snapshot

Mỗi áp dụng subsidy lưu policy version, contract version, criteria, award rule, matched passengers, flight reference, delay/distance input, calculated award và effective timestamp.

## Budget states

```mermaid
stateDiagram-v2
  [*] --> AVAILABLE
  AVAILABLE --> RESERVED: entitlement/booking hold
  RESERVED --> COMMITTED: booking accepted per approved policy
  RESERVED --> AVAILABLE: expiry/cancel
  COMMITTED --> CONSUMED: recognition milestone
  COMMITTED --> AVAILABLE: approved cancellation before recognition
  CONSUMED --> ADJUSTED: refund/correction
```

Mốc `RESERVED` và `COMMITTED` chính xác cần product/accounting approval. Thiết kế bắt buộc hỗ trợ cả hai để chống overspend trong mọi phương án được chọn.

## Invariants

```text
limit_amount >= reserved_amount + committed_amount + consumed_net_amount
used_subsidy <= eligible_room_amount
used_subsidy <= award_amount
one consume_key <= one active consumed entitlement
```

## Budget concurrency

Reserve phải chạy trong transaction với lock trên budget row hoặc atomic conditional update. Hai booking đồng thời không được làm available budget âm.

## Ví dụ

Budget 1.000.000đ. Hai booking đồng thời yêu cầu 600.000đ. Booking đầu reserve 600.000. Booking sau chỉ còn 400.000 và phải từ chối hoặc tính lại theo policy. Không được để cả hai cùng reserve 600.000.

## Policy change

Booking đã snapshot award 299.000đ không đổi khi admin sửa policy mới còn 200.000đ. Policy mới chỉ áp dụng transaction có effective time sau phiên bản mới.

