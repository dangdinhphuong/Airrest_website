# Notification Center API Contract — PROPOSED

## Supabase-first authentication and sync contract

The table below specifies **PROPOSED compatibility behaviors** for the existing Express REST surface. Current account JWT remains accepted under current auth. A guest receives only a binding-scoped session issued after booking/ticket ownership proof. Future Supabase Auth tokens, if selected, must pass a documented issuer/audience/signature/key-rotation check and map `auth.users.id` to an AIRREST principal. Never silently accept a Supabase JWT as an existing app JWT. [ADR-001](23_ADR-001_GUEST_IDENTITY.md).

| Operation / transition | Required server behavior | Failure / recovery |
|---|---|---|
| Guest enrollment after existing verified booking lookup | Bind stable guest principal to canonical booking UUID, limit TTL and scope; no raw secret returned in inbox | 401/404 on failed proof, throttle guesses, generic messages |
| Guest session recovery on second device | Independent approved step-up identity proof; new binding/session with audit | Lost anonymous local session alone cannot authorize recovery |
| Guest identity conversion/link to account | Verify both identities and control of existing account, dedupe read state and rotate/refresh token | Conflict must rollback, never silently merge by phone/email |
| GET list/detail/unread/sync/read | Current principal, live entity access and revocation at every call; tenant isolation | 404 for IDOR, 401 expired, 403 disallowed action |
| Realtime invalidate, including future private Broadcast | Safe opaque `id/version` only; private channel join authorized by provider-compatible JWT and RLS | Missed/reordered/duplicate event triggers REST refetch |
| Server administrative queue/worker operations | No client-facing queue/RPC admin interface; least-privilege DB role | No public `pgmq_public` grants or service credentials |

Use server-canonical opaque notification IDs, signed or validated sync cursor, consistent `serverTime` and unread count from DB. On login/logout, revoked role, token refresh or guest conversion, clear local recipient-specific caches, close stale channels, and authorize subscriptions again. Reconnect/refocus always calls REST sync. The earlier Socket.IO endpoint contract remains the current compatibility baseline; Supabase Broadcast is conditional on [ADR-003](25_ADR-003_REALTIME.md). No new API has been deployed.
*Dấu chứng cứ* — VERIFIED là hành vi có đường code trực tiếp. PROPOSED là thiết kế cần phê duyệt. UNKNOWN chưa đủ bằng chứng runtime. Các đường dẫn dưới đây tương đối từ repository root `E:/Airrest_website`. Báo cáo khảo sát tĩnh tại 2026-12-09. Không có truy vấn dữ liệu production hoặc benchmark.

Existing endpoints listed in [01](01_CURRENT_SYSTEM_AUDIT.md). New namespace is proposal `/api/v1/notifications`, avoid silent breaking change of hotel or passenger endpoints. Responses wrap `data` and `meta` consistently after checking API coding conventions.

| Method | Path | Authentication & Authorization | Query / Body | Response | Failure |
|---|---|---|---|---|---|
| GET | /notifications | JWT; guest binding TBD | cursor,limit<=100,category,unread,actionRequired | 200 {items,nextCursor,unread} | 401,403 |
| GET | /notifications/unread-count | JWT + scope | none | 200 {unread} | 401 |
| GET | /notifications/:id | JWT + recipient + entity scope | id UUID | 200 notification (safe fields) | 401,404 |
| POST | /notifications/:id/read | JWT recipient; idempotent | none | 204 | 401,404 |
| POST | /notifications/read-all | JWT current visible recipients | {beforeCursor?: string} | 204 | 401 |
| GET | /notifications/preferences | JWT own account | none | 200 {categories,channels,mandatory} | 401 |
| PUT | /notifications/preferences | JWT own account | {category,channel,enabled} | 200 saved pref | 401,422 |
| GET | /notifications/sync | JWT own account/scope | cursor optional | 200 {items,nextCursor,unread,serverTime} | 401,409 |


## Representation
```json
{
  "items": [{
    "id": "b15b8ac7-89c7-428e-b6e4-4b0f890f37d4",
    "type": "booking.cancelled",
    "category": "Booking",
    "priority": "HIGH",
    "title": "Đơn đặt phòng đã hủy",
    "summary": "Đơn #AB123 đã được cập nhật",
    "action": {"label": "Xem chi tiết", "routeRef": "booking-detail", "entityId": "<uuid>"},
    "readAt": null,
    "available": true,
    "createdAt": "<ISO-8601>"
  }],
  "nextCursor": null,
  "unread": 1
}
```
Các ID và nội dung trên minh họa contract, không phải dữ liệu thật.

## API invariants
- **Pagination:** base64url cursor (created_at,id) signed or validated, stable sort DESC; limit 1–100, default 30. 404 cho notification ngoài scope để tránh existence leakage.
- **Mutations:** `POST read` và `POST read-all` idempotent; read-all chỉ các recipient hiện đang hiển thị và trước snapshot cursor để tránh nuốt item đến sau.
- **Preferences:** server chặn disable alert bắt buộc với `422 NOTIFICATION_MANDATORY`.
- **Authorization:** mọi GET/filter/count sử dụng recipient+account status+domain scope. RouteRef → resolve qua registry, không open redirect.
- **Realtime:** namespace existing Socket.IO authenticated, event đề xuất `notify:changed {id,version}`. Reconnect luôn GET sync, không tin socket làm history.
- **Errors:** API `{error:{code,message,requestId}}` cần đối chiếu middleware lỗi hiện hành trước implementation.
- **Compatibility:** giữ `/hotel/notifications` và `/me/notifications` cho frontend cũ đến khi cutover theo roadmap; không ép client hiện có đổi đột ngột.
