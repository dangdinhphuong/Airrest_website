# AIRREST-NOTIFICATION-POC-001 — Final Technical Report

**Ngày:** 2026-12-09. **Verdict: PARTIAL PASS.** **Implementation readiness: NOT READY.** 46 test được ghi nhận gồm **36 PASS, 0 FAIL, 10 BLOCKED**.

## Technical Validation

| Component | Tests executed/recorded | Passed | Failed | Blocked | Verdict |
|---|---:|---:|---:|---:|---|
| Guest Identity / Auth | 7 | 3 | 0 | 4 | PARTIAL |
| Guest RLS simulated policies | 10 | 10 | 0 | 0 | POC PASS |
| Guest Session | 4 | 0 | 0 | 4 | BLOCKED |
| Transactional Outbox | 10 | 10 | 0 | 0 | POC PASS |
| Worker Recovery | 8 | 8 | 0 | 0 | POC PASS |
| Realtime | 1 | 0 | 0 | 1 | BLOCKED |
| End-to-End | 2 | 1 | 0 | 1 | PARTIAL |
| Performance | 4 | 4 | 0 | 0 | POC PASS |
| **Total** | **46** | **36** | **0** | **10** | **PARTIAL PASS** |

## Acceptance Gates

| Gate | Đánh giá | Evidence và hạn chế |
|---|---|---|
| A — Environment safety | PASS phạm vi POC | Container name/label/network/database guards, dữ liệu giả, không port |
| B — Guest Identity | BLOCKED | Policy logic PASS, real Auth, lifecycle, recovery/linking còn thiếu |
| C — Transactional Outbox | PARTIAL PASS | Atomicity/crash/retry trên PostgreSQL PASS, chưa tích hợp backend thật |
| D — Realtime | BLOCKED | Không có Supabase Realtime/Private Channel test |
| E — End-to-End | PARTIAL PASS | Luồng DB PASS, HTTP/UI, templates, realtime còn thiếu |
| F — Performance | PARTIAL PASS | Hai batch và hai mức synthetic concurrency có số đo, chưa có staging SLO |
| G — Change Verification | PARTIAL PASS | Artifact chỉ trong `research/notification-poc` và `docs/notification-center/poc-001`; cần independent worktree diff review |

## P0 Status

- **P0-01 Guest Identity: OPEN.** Không đủ bằng chứng Supabase Anonymous Auth và RLS/security trust boundary. Cần business decision cho guest recovery/conversion và negative API/Realtime tests.
- **P0-02 Transactional Outbox: OPEN.** PostgreSQL Option A đã chứng minh tính khả thi ở mức POC. Chưa có transaction integration với mọi AIRREST event, production-like worker security, runbook và kiểm thử multi-recipient.

## Evidence đã tạo

| Artifact | Mục đích |
|---|---|
| [`run.mjs`](../../../research/notification-poc/scripts/run.mjs) | Runner GI/OB/E2E/benchmark |
| [`001_schema.sql`](../../../research/notification-poc/db/001_schema.sql) | DDL/RLS cho database POC |
| [`results.json`](../../../research/notification-poc/evidence/results.json) | 46 trạng thái test và metrics |
| [`database-evidence.json`](../../../research/notification-poc/evidence/database-evidence.json) | Snapshot DB trước/sau OB-001..007 |
| [`environment-manifest.json`](../../../research/notification-poc/evidence/environment-manifest.json) | Target và guard environment |
| [`sanitized-runtime.log`](../../../research/notification-poc/evidence/sanitized-runtime.log) | Runtime summary được lọc |
| [`cleanup.ps1`](../../../research/notification-poc/scripts/cleanup.ps1) | Xóa riêng container POC nếu được yêu cầu |

## Kết luận kiến trúc

Tiếp tục thiết kế **PostgreSQL Transactional Outbox trên database hiện có + backend worker theo pattern email outbox**, duy trì Express authorization/REST reconciliation và inbox PostgreSQL làm source of truth. Supabase Anonymous Sign-In và Private Broadcast vẫn cần staging thực, audited RLS và compatibility proof. Supabase Queues/Cron/Edge chưa có evidence cần bật.

Các số đo local với `docker exec` chỉ cho thấy tính khả thi nguyên lý. Không có production implementation, migration, deploy hay full E2E được nghiệm thu. Cần **independent technical audit** các vấn đề trong [risk register](13_REMAINING_RISKS.md) và [ADR update](11_ADR_REVALIDATION.md) trước bất kỳ quyết định triển khai Notification Center.
