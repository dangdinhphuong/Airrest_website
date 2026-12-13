# Financial Business Rules

| ID | Quy tắc |
|---|---|
| BR-001 | Chủ thể công nợ là legal entity, không phải admin user |
| BR-002 | Transaction phải snapshot contract version có hiệu lực |
| BR-003 | Bank account mới không được dùng cho payout trước verify + checker approval |
| BR-004 | Subsidy chỉ áp dụng theo policy version đã lock |
| BR-005 | Budget available không được âm sau reserve/consume |
| BR-006 | Entitlement all-or-nothing, một entitlement không consume hai lần |
| BR-007 | Online cash chỉ funded khi provider/bank confirmation hợp lệ |
| BR-008 | Direct hotel collection không được ghi thành bank cash của AIRREST |
| BR-009 | Under/over/unknown cash vào exception queue, không tự suy diễn |
| BR-010 | Booking trước recognition chỉ tạo projected obligation |
| BR-011 | Recognition milestone tạo recognized obligation một lần |
| BR-012 | Partner payable và receivable giữ riêng, netting cần explicit instruction |
| BR-013 | Mỗi posted journal có tổng debit = tổng credit |
| BR-014 | Posted journal immutable, correction bằng reversal/adjustment |
| BR-015 | Funding allocation tổng không vượt confirmed funding còn lại |
| BR-016 | Cash position lấy từ confirmed cash transactions và reconciled balance |
| BR-017 | UNKNOWN external transfer không được retry mù |
| BR-018 | Advance allocation không vượt approved remaining limit |
| BR-019 | Settlement line snapshot không thay đổi sau lock, correction bằng later adjustment hoặc controlled reopen |
| BR-020 | Payout request chỉ reserve amount đang payout-eligible |
| BR-021 | FULL/FUNDED/PARTIAL tính theo công thức đã phê duyệt |
| BR-022 | Refund waterfall ưu tiên hoàn đúng nguồn đã thu và điều chỉnh obligation/funding tương ứng |
| BR-023 | Open dispute có thể đặt hold theo disputed amount |
| BR-024 | Refund/payout trên cùng obligation phải serialize/revalidate trước external send |
| BR-025 | Incoming reconciliation cần match amount/reference/account/time theo rule |
| BR-026 | Payer funding không giảm receivable cho tới khi cash confirmed/reconciled |
| BR-027 | Payout không chuyển SUCCEEDED chỉ từ lệnh gửi, phải có bank evidence hoặc approved manual evidence |
| BR-028 | Aging tính từ contractual due date của recognized receivable |
| BR-029 | Offboarding không xóa balance/open dispute/in-transit item |
| BR-030 | Bank change, suspicious completion, duplicate event có thể trigger risk hold |
| BR-031 | GL export batch có debit/credit control total và immutable export id |
| BR-032 | Closed period không nhận backdated posting nếu chưa reopen được approve |
| BR-033 | Invoice/tax document chỉ phát hành theo matrix đã được legal/accounting approve |
| BR-034 | Report operational, settlement và accounting dùng dataset/basis được ghi rõ |
| BR-035 | Mọi finance object truy được về source event, actor, contract và journal |
| BR-036 | Financial outbox phải ghi cùng DB transaction với business/journal event |
| BR-037 | `subsidy_used = min(eligible_subsidy_award, eligible_room_amount)` |
| BR-038 | `customer_room_payable = eligible_room_amount - subsidy_used` |
| BR-039 | Subsidy không bù service fee/shuttle/non-room item nếu policy không cho phép |
| BR-040 | `hotel_gross_receivable` không giảm chỉ vì payer chưa funding |
| BR-041 | Cash-at-hotel giảm platform-to-hotel payable bằng direct collection hợp lệ |
| BR-042 | FUNDED_PAYOUT trả 0 nếu valid funding chưa đủ toàn bộ outstanding |
| BR-043 | PARTIAL_PAYOUT trả `min(outstanding, valid funding)` |
| BR-044 | FULL_PAYOUT chỉ trả full nếu funding + approved advance đủ full outstanding |
| BR-045 | Payout in PROCESSING/UNKNOWN reserve amount, không tạo payout thứ hai |
| BR-046 | Beneficiary snapshot của payout instruction không đổi theo bank master mới |
| BR-047 | Booking qua kỳ phải theo recognition rule, không mặc định dồn toàn bộ vào tháng `stay.to` |
| BR-048 | Commission phải tính theo từng line/contract snapshot nếu rate khác nhau |

## Business invariant trọng yếu

`recognized_payable = settled + reserved_for_payout + remaining_outstanding + valid_adjustments`, với các thành phần không được double-count.

