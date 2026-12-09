# 12 — Requirement / Test Coverage

**Baseline thiết kế:** 47 FR, 11 NFR, 105 test case được đặc tả ở [SRS](../09_NOTIFICATION_SRS.md), [Test Cases](../16_TEST_CASES.md) và [RTM](../17_REQUIREMENT_TRACEABILITY_MATRIX.md). Các con số đó là spec coverage. **POC có 46 kết quả runtime riêng**, gồm 36 PASS, 0 FAIL, 10 BLOCKED. Không đánh dấu 105 test thiết kế là đã chạy.

| Requirement | Test POC | PASS | BLOCKED | Kết luận |
|---|---|---:|---:|---|
| N-FR-41 — Guest binding, recovery | GI-001, GI-002, GI-007, GI-013, GI-011, GI-016, GI-017, GI-018, AUTH-001 | 4 | 5 | Logic owner PASS, Auth/recovery còn mở |
| N-FR-42 — Conversion/linking | GI-019, GI-020 | 0 | 2 | Chưa kiểm chứng |
| N-FR-43 — RLS and role isolation | GI-003, GI-004, GI-005, GI-006, GI-008, GI-009, GI-010, GI-012 | 7 | 1 | Partial policy POC, chưa đủ database scope |
| N-FR-44 — Atomic event | OB-001, OB-002, OB-003, OB-004, OB-007 | 5 | 0 | PostgreSQL transaction POC PASS |
| N-FR-45 — Consumer resilience | OB-005, OB-006, OB-008..OB-018 | 13 | 0 | Single-recipient DB POC PASS |
| N-FR-46 — Private realtime | RT-001 | 0 | 1 | Provider BLOCKED |
| N-FR-47 — Operations & limits | PERF-100, PERF-1000, CLIENT-10, CLIENT-50 | 4 | 0 | Thử nghiệm baseline, cost/plan chưa kiểm chứng |
| N-FR-30/34 — Badge/read | GI-014, GI-015 | 2 | 0 | DB query PASS, UI/API chưa chạy |
| N-FR-32 — Recipient isolation | GI-001..010, GI-013 | 11 | 0 | Chỉ DB POC |
| N-FR-33 — Durable publish | OB-001..018 | 18 | 0 | Chỉ DB POC |
| N-FR-39 — Reconnect sync | E2E-HTTP | 0 | 1 | BLOCKED |
| E2E cross-feature | E2E-DB | 1 | 0 | DB-only PASS |

Các dòng ánh xạ **có trùng test ID theo requirement** và không thể cộng các cột theo hàng thành 46. Danh sách phân hoạch chính xác của toàn bộ 46 outcome:

- **RLS (10 PASS):** GI-001..GI-010.
- **Identity/Auth (3 PASS, 4 BLOCKED):** GI-013..GI-016, GI-011, GI-012, AUTH-001.
- **Session (4 BLOCKED):** GI-017..GI-020.
- **Transactional Outbox (10 PASS):** OB-001..OB-007, OB-010, OB-017, OB-018.
- **Recovery (8 PASS):** OB-008, OB-009, OB-011..OB-016.
- **Realtime (1 BLOCKED):** RT-001.
- **E2E (1 PASS, 1 BLOCKED):** E2E-DB, E2E-HTTP.
- **Performance (4 PASS):** PERF-100, PERF-1000, CLIENT-10, CLIENT-50.

**N-NFR-10** chỉ được kiểm tra ở claim-based DB policy, còn authorization của browser/Auth/Realtime và thời gian revoke chưa có chứng cứ. **N-NFR-11** có phần atomicity/crash trên DB POC, chưa đo production operational budget. Giữ trạng thái PROPOSED của 105 test gốc cho tới khi được chạy và trace trong hệ thống thực.

Evidence [results.json](../../../research/notification-poc/evidence/results.json) · [database snapshots](../../../research/notification-poc/evidence/database-evidence.json).
