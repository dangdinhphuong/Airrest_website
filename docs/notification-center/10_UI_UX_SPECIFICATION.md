# Notification Center — UI/UX Specification

## Supabase-first client synchronization

The existing bell/page/push-free UI concept remains. Invalidate badge/list from current Socket.IO or a **future** authorized Supabase private Broadcast channel and always reconcile via `GET /notifications/sync` on initial view, reconnect, focus, network restoration, login, logout and identity conversion. A Realtime event is a hint and never a read receipt. The database is the source of truth for unread state across tabs and devices. For a guest, show enrolled booking notifications only after verification. On expired/revoked guest proof, clear sensitive local cache, close channel and show re-verification UX; do not silently restore anonymous sessions on another device. Never expose service-role tokens or tenant data in topic names. [Guest design](22_GUEST_IDENTITY_DESIGN.md) · [ADR-003](25_ADR-003_REALTIME.md).
*Dấu chứng cứ* — VERIFIED là hành vi có đường code trực tiếp. PROPOSED là thiết kế cần phê duyệt. UNKNOWN chưa đủ bằng chứng runtime. Các đường dẫn dưới đây tương đối từ repository root `E:/Airrest_website`. Báo cáo khảo sát tĩnh tại 2026-12-09. Không có truy vấn dữ liệu production hoặc benchmark.

## Entry & navigation
**PROPOSED** tất cả portal có entry chuông trên header tương thích current AIRREST design system. Với A00 không có session account, chỉ render trong booking guest view hợp lệ. Tại mobile/PWA dùng full-screen route /notifications hoặc drawer có focus trap; desktop dropdown neo vào bell. Read/unread và công việc cần xử lý phân biệt.

| Surface | Layout / components | Action | A11y / responsive |
|---|---|---|---|
| Bell | Bell, unread badge 1–99 và 99+; 0 ẩn | Open center; update từ REST | button aria-label có số unread, Enter/Space |
| Desktop dropdown | Heading, unread, 30 mới nhất, time, type icon, dot | Read item, Read all, View all, close outside/Escape | max-height + own scroll, focus restore |
| Full center | Tabs All/Unread/Read/Action required; type/date/priority; search; 30/page | Cursor pagination, mark-read | semantic list, SR live region |
| Mobile/PWA | Full screen/drawer; bottom safe-area; tap ≥44px | Back/close, retry | screen reader, focus trap, reduced motion |
| Multi-device | Unread state từ DB, invalidate bằng socket | Reload on reconnect | no optimistic permanent count |
| Settings | Category/channel per account, mandatory categories locked | Save preference | explicit consent for push |


## UI states
| State | Visible behavior | Resolution |
|---|---|---|
| Loading/Skeleton | Three placeholder rows, stable width | hide on result |
| Empty | Bạn chưa có thông báo | hide filters if no items |
| No matching filter | Không có thông báo phù hợp | reset filter |
| Error / 401 | Friendly error, login button | refetch after auth |
| Offline | Offline banner, show cached **non-sensitive** metadata if permitted | retry on online |
| New | Unread dot, badge increment from reconciliation | fetch by id or list |
| Read | No dot, persisted per recipient | sync across tabs |
| Expired / deleted entity | Disabled action, archived status | view event history if authorized |
| Revoked access | Hide sensitive detail, link disabled | 403/404 no entity leak |
| Connection lost | Subtle reconnecting label | REST sync cursor after reconnect |


## User journeys
- **A01:** click bell → preview → open booking → mark only that notification read; refresh second tab reads same result.
- **A05:** see `delay.offer_created` HIGH → open scoped hotel offer → accept/reject via original module → prior action becomes resolved.
- **A07:** receives trip assignment only for personal driver account → after reassignment old link 404.
- **A08:** alerts show only payer/station assigned, shared station event never exposes other payer.
- **A11:** `refund.manual_required` must remain Action Required after reading until refund status changes.

## Current UI differences
`NotificationBell.jsx` supports hotel bell/dropdown, 99+, latest 30 and read-all. Current `App.jsx` only renders it for hotel; `AccountExtras.jsx` marks passenger notifications read when panel opens. New spec requires explicit read and full center.

## UX copy rules
Use localized `vi-VN` copy from [templates](08_NOTIFICATION_TEMPLATES.md). Absolute timestamp in aria-label; visible relative text with precise title on hover; no jargon or financial sensitive data in toast.
