# 08 — Supabase Realtime Feasibility

**Verdict: BLOCKED.** `RT-001` chưa chạy với Supabase Realtime/Private Broadcast. Container POC chỉ có PostgreSQL 16 cô lập mạng, không có Auth, Realtime service hoặc SDK.

## Giới hạn đã xác định

AIRREST hiện phát `notify:new` bằng application Socket.IO. Backend xử lý JWT riêng, trong khi Supabase Private Broadcast cần token được provider chấp nhận và policy tại `realtime.messages`. Chưa có evidence issuer/audience/signature interoperability. Không có quyền giả định browser có thể dùng custom JWT hiện hành để join private channel.

Ứng dụng hiện có source-of-truth cho một số notification dữ liệu trong PostgreSQL. Kiến trúc Notification Center yêu cầu inbox/read receipt durable, realtime chỉ phát tín hiệu invalidation đã tối giản nội dung. Không phát booking code, phone, thông tin thanh toán hoặc token qua topic/payload.

## Kịch bản còn BLOCKED

| Tình huống | Điều kiện chấp nhận |
|---|---|
| Join private topic với guest/token hợp lệ | SUBSCRIBED đúng recipient và scope |
| Đoán topic của Guest B / tenant B | Bị từ chối join và không thấy message |
| Browser phát trực tiếp topic không được phép | Bị từ chối quyền publish |
| Token refresh, hết hạn, revoke | Reauthorize, có thời hạn thu hồi quyền được định nghĩa |
| Multi-tab, offline/reconnect | UI đồng bộ từ REST cursor, đúng unread/read sau reconnect |
| Server restart / nhiều API node | Không mất notification bền vững, duplicate invalidation vô hại |
| Supabase quotas / channels | Có số đo trên đúng plan, phù hợp resource budget |

## Quyết định tạm thời

Giữ kiến trúc **database là nguồn dữ liệu**, Express REST làm authorization/sync, dùng Socket.IO đã có nếu phù hợp triển khai ban đầu. Hướng Supabase Private Broadcast chỉ nhận trạng thái CONDITIONALLY FEASIBLE sau khi có staging provider, RLS và JWT bridging. Chưa bật publication, trigger, policies hoặc extension.

**Gate D: BLOCKED.** Xem [ADR-003](../25_ADR-003_REALTIME.md), [ADR-005](../27_ADR-005_RLS_ISOLATION.md), [results.json](../../../research/notification-poc/evidence/results.json).
