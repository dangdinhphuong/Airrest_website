# AIRREST — Notification Center | Executive Summary

> **Supabase-first revision · 2026-12-09.** [Repository discovery](21_SUPABASE_DISCOVERY.md) establishes existing PostgreSQL `pg`, custom JWT, Express, Socket.IO and an email worker, while Supabase Auth/RLS/Realtime/Queues/Cron integration and live project limits are unverified. The direction is **Option A transactional outbox on existing PostgreSQL + existing backend consumer**, with Supabase Queues as a conditional alternative. Supabase Anonymous Sign-In requires a full live policy and compatibility audit before activation. Supabase private Broadcast is the conditional long-term invalidation route; REST + DB remain authoritative. See [guest design](22_GUEST_IDENTITY_DESIGN.md) and [five ADRs](23_ADR-001_GUEST_IDENTITY.md). **Both P0s remain OPEN**, all tests NOT EXECUTED and implementation NOT READY. The earlier Socket.IO recommendation describes the compatible current transport, subject to ADR-003.
**Task:** AIRREST-NOTIFICATION-BA-001 · **Ngày khảo sát:** 2026-12-09 · **Verdict:** PARTIAL PASS · **Implementation readiness:** NOT READY

*Dấu chứng cứ* — VERIFIED là hành vi có đường code trực tiếp. PROPOSED là thiết kế cần phê duyệt. UNKNOWN chưa đủ bằng chứng runtime. Các đường dẫn dưới đây tương đối từ repository root `E:/Airrest_website`. Báo cáo khảo sát tĩnh tại 2026-12-09. Không có truy vấn dữ liệu production hoặc benchmark.

## Quyết định thiết kế
1. **PROPOSED:** dùng PostgreSQL, API Express hiện tại, Socket.IO làm tín hiệu invalidate cache và REST làm nguồn sự thật. Đề xuất transactional outbox để không mất event khi API chết sau commit.
2. **PROPOSED:** thông báo có người nhận định danh account hoặc booking guest được ủy quyền, kèm scope theo business/hotel/payer/station. Kiểm quyền trên *mọi lần đọc và click*, không tin payload websocket.
3. **VERIFIED:** hotel có 8 type, role snapshot và notification_reads. Passenger có inbox suy ra từ status_history, dùng một mốc notif_seen_at. Hai cơ chế cần quy tắc chuyển đổi rõ ràng.
4. **PROPOSED:** trước mắt in-app cho 13 persona nghiệp vụ/định danh xác minh ở [02](02_ACTOR_INVENTORY.md). Push/email bổ sung theo chính sách được phê duyệt.

## Số liệu hồ sơ thiết kế
| Chỉ số | Kết quả | Ý nghĩa |
|---|---|---|
| Persona/context xác minh | 13 | Bao gồm guest, passenger, owner nhiều KS, các role công việc |
| Loại account | 5 | HOTEL, DRIVER, ADMIN, PASSENGER, PAYER |
| Ứng viên event được chọn | 29 | Không đồng nghĩa đã phát thông báo trong runtime |
| Rule + template + scenario event | 47 | Theo cặp event–recipient |
| Thông báo loại hotel hiện có | 8 | Phát qua backend/services/notifications.ts |
| Diagram | 10 | Trong 7 tài liệu thiết kế |
| Functional requirements | 47 | 40 baseline + 7 Supabase-first, đều ở mức đặc tả |
| Non-functional requirements | 11 | 9 baseline + 2 Supabase-first |
| Test cases | 105 | 78 baseline + 27 Supabase-first, tất cả NOT EXECUTED |
| Vấn đề P0 mở | 2 | Guest identity bền vững; đồng bộ quyền và xử lý outbox |


## Rủi ro nghiệm thu
- **P0:** Chưa có hợp đồng recipient bền vững cho khách không đăng nhập với inbox đa thiết bị. Cần chốt scope guest token, TTL, quyền đọc các support/change request.
- **P0:** Không có outbox notification giao dịch hiện tại. Chỉ có EventEmitter trong một process và notify() catch log. Chưa thể cam kết không mất event quan trọng.
- **P1:** Dedupe theo `TYPE:bookingCode` có thể mất lần chuyển trạng thái hợp lệ tiếp theo. Role snapshot và quyền đọc hiện hành có thể chênh khi thay vai trò.
- **P1:** Passenger mở panel tự mark-all. Không phù hợp yêu cầu chỉ đánh dấu khi chủ động đọc.
- **P1:** Chưa chốt SLA, mức lưu trữ, policy gửi tài chính/bảo mật, UX đa ngôn ngữ.

## Điều kiện để bắt đầu code
Phê duyệt [rule matrix](05_NOTIFICATION_RULE_MATRIX.md), [recipient policy](07_RECIPIENT_RESOLUTION.md), [P0 decisions](19_OPEN_QUESTIONS.md) và [roadmap](18_IMPLEMENTATION_ROADMAP.md). Đặc tả này không khẳng định runtime đã hoạt động end-to-end.

## Luồng đọc
[Audit](01_CURRENT_SYSTEM_AUDIT.md) → [Actors](02_ACTOR_INVENTORY.md) → [Workflows](03_BUSINESS_WORKFLOW_ANALYSIS.md) → [Events](04_NOTIFICATION_EVENT_CATALOG.md) → [Rules](05_NOTIFICATION_RULE_MATRIX.md) → [RTM](17_REQUIREMENT_TRACEABILITY_MATRIX.md) → [Final](20_FINAL_REPORT.md).
