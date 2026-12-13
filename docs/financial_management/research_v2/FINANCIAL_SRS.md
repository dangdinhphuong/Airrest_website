# Financial SRS

## 1. Functional Requirements

| ID | Requirement |
|---|---|
| FR-001 | Quản lý legal entity và operating unit có effective dates |
| FR-002 | Quản lý finance contract/version và snapshot vào transaction |
| FR-003 | Quản lý bank account version, verify và maker-checker |
| FR-004 | Cấu hình subsidy policy theo payer/flight/delay/distance/period |
| FR-005 | Quản lý subsidy budget reserve/release/commit/consume |
| FR-006 | Verify entitlement/passengers all-or-nothing và chống double-use |
| FR-007 | Ghi nhận online payment và funding source |
| FR-008 | Ghi nhận customer direct collection tại hotel |
| FR-009 | Xử lý under/over/late/duplicate payment bằng exception workflow |
| FR-010 | Tạo projected obligation theo booking snapshot |
| FR-011 | Recognize, adjust, reverse obligation theo event |
| FR-012 | Quản lý payable/receivable hai chiều theo partner |
| FR-013 | Ghi double-entry journal cho financial event |
| FR-014 | Bảo toàn journal đã post, sửa bằng reversal/adjustment |
| FR-015 | Phân bổ funding vào obligation có source trace |
| FR-016 | Theo dõi cash position theo bank/PSP/account |
| FR-017 | Theo dõi funds/payout in-transit và trạng thái UNKNOWN |
| FR-018 | Quản lý advance limit và exposure |
| FR-019 | Tạo settlement theo partner/period và snapshot lines |
| FR-020 | Payee request payout bất kỳ lúc nào và scheduled fallback |
| FR-021 | Hỗ trợ FULL_PAYOUT, FUNDED_PAYOUT, PARTIAL_PAYOUT |
| FR-022 | Thực thi Refund Waterfall theo nguồn tiền và obligation |
| FR-023 | Quản lý dispute, hold, evidence, resolution |
| FR-024 | Ngăn race refund/payout bằng reservation và revalidation |
| FR-025 | Reconcile payment/PSP/bank incoming |
| FR-026 | Reconcile payer funding với receivable/statement |
| FR-027 | Reconcile payout instruction với bank outgoing |
| FR-028 | Aging, credit limit, delinquency và bad-debt workflow |
| FR-029 | Offboarding partner khi còn balance/exposure |
| FR-030 | Risk rules cho fraud, duplicate, suspicious completion/bank change |
| FR-031 | Export journal/accounting interface có batch control total |
| FR-032 | Close/reopen accounting period có approval |
| FR-033 | Lưu invoice/tax document mapping theo rule được phê duyệt |
| FR-034 | Báo cáo operational/settlement/accounting/treasury tách basis |
| FR-035 | Audit trail end-to-end từ booking tới bank line/journal |
| FR-036 | Financial outbox, alerts và exception queue |

## 2. Non-functional Requirements

| ID | Requirement |
|---|---|
| NFR-001 | Money dùng integer minor unit, không floating point |
| NFR-002 | Journal phải cân bằng trong cùng transaction |
| NFR-003 | Mọi command có external monetary effect phải idempotent |
| NFR-004 | Concurrency phải dùng row/advisory lock hoặc optimistic version có kiểm chứng |
| NFR-005 | Finance sensitive action phải audit before/after/actor/requestId |
| NFR-006 | Partner isolation phải có server scope và RLS/DB policy khi direct DB exposure tồn tại |
| NFR-007 | PII và bank data phải mã hóa/giới hạn truy cập/retention theo policy |
| NFR-008 | Financial events cần transactional outbox |
| NFR-009 | Close period phải ngăn backdated mutation trực tiếp |
| NFR-010 | Reconciliation phải restart-safe và deterministic |
| NFR-011 | Report phải công bố basis, timezone, period và source |
| NFR-012 | Exception queue phải có SLA, owner, severity và alert |

## 3. External dependencies

Bank/PSP payout/refund idempotency, legal opinion, tax/accounting policy và contract wording là dependency bắt buộc trước production.

