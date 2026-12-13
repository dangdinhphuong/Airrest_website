# AIRREST-FINANCE-DESIGN-FREEZE-001 — Owner Decision Register

## 1. Mục đích

Tài liệu này tổng hợp **nguyên văn 20 Open Question** từ `OPEN_QUESTIONS.md` thành decision register dành cho Owner và chuyên gia phụ trách.

Không phương án hoặc đề xuất nào trong tài liệu này được xem là quyết định đã phê duyệt. Chỉ khi có decision evidence từ đúng Owner/chuyên gia, ngày hiệu lực và phạm vi áp dụng thì trạng thái mới được chuyển khỏi `OPEN`.

## 2. Quy ước blocker

| Classification | Ý nghĩa |
|---|---|
| `BLOCK_IMPLEMENTATION` | Chưa được phép chốt implementation behavior của capability bị ảnh hưởng. Có thể làm kernel/abstraction không phụ thuộc quyết định. |
| `BLOCK_SANDBOX` | Có thể implement với mock/synthetic data, nhưng chưa được tuyên bố external sandbox E2E verified. |
| `BLOCK_PRODUCTION` | Có thể implement và test nội bộ/sandbox phù hợp, nhưng không được dùng tiền/dữ liệu thật cho capability bị ảnh hưởng. |
| `NON_BLOCKING` | Không chặn phạm vi MVP đã chọn nếu capability liên quan được cấu hình an toàn hoặc tắt. Vẫn phải có quyết định trước khi bật behavior tương ứng. |

`BLOCK_IMPLEMENTATION` có hiệu lực mạnh hơn các gate sau. `BLOCK_SANDBOX` cũng đồng thời chặn production của integration tương ứng. `BLOCK_PRODUCTION` không đồng nghĩa câu hỏi có thể bỏ qua.

## 3. Bảng quyết định tổng hợp

| ID | Open Question nguyên văn | Owner đề xuất | Primary blocker | Phase bị ảnh hưởng |
|---|---|---|---|---|
| OQ-01 | AIRREST là principal, agent hay mô hình pháp lý nào trong giao dịch phòng/subsidy | Legal + Owner | `BLOCK_PRODUCTION` | P0, P1, P4, P5, P9, P10 |
| OQ-02 | AIRREST có được nhận, giữ và phân phối tiền theo flow đề xuất hay cần payment partner/escrow structure | Legal/Payments | `BLOCK_PRODUCTION` | P0, P2, P4, P7, P8, P10 |
| OQ-03 | Recognition milestone chính thức cho hotel payable và payer receivable | Accounting + Product | `BLOCK_IMPLEMENTATION` | P1 business posting, P4, P5, P6, P9 |
| OQ-04 | Revenue recognition của commission/service fee và mapping GL | Accounting | `BLOCK_IMPLEMENTATION` | P1 revenue posting, P4, P9 |
| OQ-05 | Chủ thể phát hành hóa đơn cho room, subsidy, commission, service fee | Tax/Accounting | `BLOCK_PRODUCTION` | P0, P9, P10 |
| OQ-06 | Subsidy budget reserve ở apply, booking confirm hay milestone khác | Product/Payer Finance | `BLOCK_IMPLEMENTATION` | P3, P4, P8 |
| OQ-07 | `cycle_day` mặc định có chốt là ngày 5 hay theo từng contract, `due_days` cụ thể bao nhiêu | Owner/Finance | `NON_BLOCKING` | P6, P7 |
| OQ-08 | Hotel có được request partial amount nhỏ hơn eligible hay luôn request toàn bộ | Owner/Hotel Ops | `NON_BLOCKING` | P7 |
| OQ-09 | Advance limit theo payer/hotel/portfolio là bao nhiêu và ai approve | CFO/Owner | `NON_BLOCKING` cho FUNDED MVP, `BLOCK_PRODUCTION` nếu bật FULL | P2, P7, P8 |
| OQ-10 | Contract có cho netting receivable/payable hai chiều không | Legal/Finance | `NON_BLOCKING` nếu netting mặc định tắt | P0, P5, P7, P8 |
| OQ-11 | PSP/bank fee do bên nào chịu trong từng payment/refund/payout | Finance/Contract | `BLOCK_PRODUCTION` cho auto fee posting | P2, P7, P8, P9 |
| OQ-12 | Provider payout/refund có idempotency/query semantics nào được cam kết | Payments/Provider | `BLOCK_SANDBOX` | P7, P8, P9, P10 |
| OQ-13 | Booking qua kỳ được recognize tại completion hay allocate theo ngày lưu trú | Accounting | `BLOCK_IMPLEMENTATION` | P1 posting policy, P5, P6, P9 |
| OQ-14 | Dispute window và SLA theo partner/contract | Finance/Legal | `NON_BLOCKING` | P5, P6, P9 |
| OQ-15 | Refund sau khi hotel đã payout sẽ recourse hotel, AIRREST chịu hay payer chịu trong từng cause | Contract/Product | `BLOCK_IMPLEMENTATION` | P8, P9 |
| OQ-16 | Shuttle/service fee có nằm trong hotel payable và settlement nào, subsidy luôn chỉ room | Product/Finance | `BLOCK_IMPLEMENTATION` | P3, P4, P5, P6, P9 |
| OQ-17 | Threshold maker-checker cho payout, adjustment, write-off, reopen | CFO/Security | `NON_BLOCKING` nếu MVP áp dual-control bảo thủ | P0, P7, P9 |
| OQ-18 | Retention/encryption/tokenization cụ thể cho CCCD và bank data | Legal/Security | `BLOCK_PRODUCTION` | P0, P3, P7, P10 |
| OQ-19 | Tolerance cho reconciliation amount/time/reference | Treasury | `NON_BLOCKING` nếu MVP dùng exact/zero-tolerance | P2, P6, P9 |
| OQ-20 | Materiality và policy correction kỳ trước | Accounting | `BLOCK_IMPLEMENTATION` cho close/correction behavior cuối | P1, P6, P9, P10 |

## 4. Chi tiết từng quyết định

### OQ-01

**Câu hỏi nguyên văn** — AIRREST là principal, agent hay mô hình pháp lý nào trong giao dịch phòng/subsidy

| Nội dung | Chi tiết |
|---|---|
| Phương án | A. AIRREST là principal. B. AIRREST là agent/intermediary. C. Mô hình khác hoặc phân loại theo từng dòng giao dịch/contract. |
| Đề xuất | Legal đưa ra legal memo theo từng flow `room`, `subsidy`, `commission`, `service fee`. Kiến trúc giữ role/configurable classification và không hard-code principal/agent trước quyết định. |
| Ví dụ nghiệp vụ | Booking phòng 500.000đ. Nếu AIRREST là agent, 500.000đ GMV không mặc nhiên là revenue AIRREST. Nếu principal, cách ghi revenue/cost và hóa đơn có thể khác. |
| Rủi ro | Sai revenue, tax, invoice issuer, presentation gross/net và trách nhiệm với customer/hotel. |
| Phase | P0 legal/contract, P1 accounting mapping, P4 booking finance, P5 obligation, P9 reporting/tax, P10 production gate. |

### OQ-02

**Câu hỏi nguyên văn** — AIRREST có được nhận, giữ và phân phối tiền theo flow đề xuất hay cần payment partner/escrow structure

| Nội dung | Chi tiết |
|---|---|
| Phương án | A. AIRREST trực tiếp nhận/giữ/phân phối tiền. B. Dùng payment partner/escrow. C. Split settlement/direct-to-beneficiary theo từng flow. |
| Đề xuất | Giữ abstraction `cash_transaction`, `funding_allocation`, `Customer Funds Held` và external account owner. Chưa cho tiền thật chạy qua AIRREST tới khi Legal/Payments xác nhận cấu trúc. |
| Ví dụ nghiệp vụ | Customer trả online 201.000đ và Payer funding 299.000đ. Cần xác định AIRREST được giữ cả hai khoản trong bank account của mình hay provider phải segregate/split. |
| Rủi ro | Regulatory/custody risk, sử dụng sai nguồn tiền, cash commingling, liability presentation sai. |
| Phase | P0, P2, P4, P7, P8, P10. |

### OQ-03

**Câu hỏi nguyên văn** — Recognition milestone chính thức cho hotel payable và payer receivable

| Nội dung | Chi tiết |
|---|---|
| Phương án | A. Booking confirmed. B. Check-in/service start. C. Service completion/check-out. D. Daily service recognition. E. Milestone khác theo contract. |
| Đề xuất | Finance Event hỗ trợ configurable recognition rule và `PROJECTED -> RECOGNIZED`. Không activate AE-04/AE-06 production posting trước Accounting + Product approval. |
| Ví dụ nghiệp vụ | Booking ngày 30/12, stay 31/12–02/01. Recognition tại confirm tạo payable sớm hơn service completion. |
| Rủi ro | AR/AP sai kỳ, settlement sai, aging sai, refund/recovery phức tạp và accounting close sai. |
| Phase | P1 business postings, P4, P5, P6, P9. |

### OQ-04

**Câu hỏi nguyên văn** — Revenue recognition của commission/service fee và mapping GL

| Nội dung | Chi tiết |
|---|---|
| Phương án | A. Recognize tại booking/collection. B. Tại service completion. C. Allocate theo service days. D. Tại settlement/invoice milestone theo policy kế toán. |
| Đề xuất | Giữ `I-410/I-420` là provisional internal accounts và mapping configurable. Chưa gọi dashboard operational là accounting revenue. |
| Ví dụ nghiệp vụ | Commission 40.000đ của booking multi-room có thể tính được ngay nhưng thời điểm ghi revenue vẫn là quyết định kế toán. |
| Rủi ro | Over/understatement revenue, sai period, sai GL và tax. |
| Phase | P1 revenue posting, P4 commission snapshot, P9 accounting/reporting. |

### OQ-05

**Câu hỏi nguyên văn** — Chủ thể phát hành hóa đơn cho room, subsidy, commission, service fee

| Nội dung | Chi tiết |
|---|---|
| Phương án | A. Hotel phát hành room invoice. B. AIRREST phát hành một hoặc nhiều loại invoice. C. Split issuer theo transaction type. D. Cấu trúc khác theo legal/tax advice. |
| Đề xuất | Dùng `INVOICE_AND_TAX_MATRIX.md` làm checklist. Implementation chỉ lưu document reference/schema trung lập trước khi matrix được Tax/Accounting approve. |
| Ví dụ nghiệp vụ | Room 500.000đ, subsidy 299.000đ, customer 201.000đ, commission 40.000đ cần xác định ai xuất chứng từ cho từng thành phần. |
| Rủi ro | Hóa đơn sai chủ thể, VAT/tax sai, refund document sai. |
| Phase | P0, P9, P10. |

### OQ-06

**Câu hỏi nguyên văn** — Subsidy budget reserve ở apply, booking confirm hay milestone khác

| Nội dung | Chi tiết |
|---|---|
| Phương án | A. Reserve ngay khi apply. B. Reserve khi booking confirm. C. Reserve tạm tại apply, commit tại confirm, consume tại recognition. D. Milestone khác. |
| Đề xuất | Phương án C là thiết kế được khuyến nghị để chống overspend và cho phép TTL/release, nhưng chỉ được chốt sau Product/Payer Finance approval. |
| Ví dụ nghiệp vụ | Budget 1.000.000đ, hai khách đồng thời apply 600.000đ. Không reserve sớm có thể oversubscribe 1.200.000đ. |
| Rủi ro | Overspend, giữ ngân sách quá lâu, entitlement bị khóa oan hoặc booking không còn quyền lợi. |
| Phase | P3, P4, P8. |

### OQ-07

**Câu hỏi nguyên văn** — `cycle_day` mặc định có chốt là ngày 5 hay theo từng contract, `due_days` cụ thể bao nhiêu

| Nội dung | Chi tiết |
|---|---|
| Phương án | A. Global ngày 5 + fixed due days. B. Cấu hình theo contract. C. Cấu hình theo partner với fallback global. |
| Đề xuất | B/C. Lưu `cycle_day`, `due_days`, timezone, holiday rule theo contract, có global default ngày 5 chỉ như business proposal. |
| Ví dụ nghiệp vụ | Hotel A trả ngày 5 + 3 ngày, Hotel B theo ngày 10 + 5 ngày. Scheduler phải cho kết quả khác nhau. |
| Rủi ro | Trễ hạn, nhắc sai, SLA sai và aging sai. |
| Phase | P6, P7. |

### OQ-08

**Câu hỏi nguyên văn** — Hotel có được request partial amount nhỏ hơn eligible hay luôn request toàn bộ

| Nội dung | Chi tiết |
|---|---|
| Phương án | A. Chỉ request toàn bộ eligible. B. Cho request amount tùy chọn <= eligible. C. Theo contract/payout policy. |
| Đề xuất | MVP dùng A để giảm complexity. Engine giữ khả năng C nhưng feature partial manual request để disabled tới Owner/Hotel Ops approval. |
| Ví dụ nghiệp vụ | Eligible 500.000đ. Hotel muốn request 200.000đ và để lại 300.000đ. Cần quy tắc allocation obligation và remaining balance. |
| Rủi ro | Fragmented payout, duplicate reservation, statement khó đối soát. |
| Phase | P7. |

### OQ-09

**Câu hỏi nguyên văn** — Advance limit theo payer/hotel/portfolio là bao nhiêu và ai approve

| Nội dung | Chi tiết |
|---|---|
| Phương án | A. Chỉ payer limit. B. Payer + hotel. C. Payer + hotel + portfolio aggregate. D. Không advance, chỉ FUNDED_PAYOUT. |
| Đề xuất | MVP ưu tiên D. Nếu bật FULL_PAYOUT, dùng C và `available = min(payer_remaining, hotel_remaining, portfolio_remaining, approved_liquidity)` với maker-checker. Actual limit/approver do CFO/Owner quyết định. |
| Ví dụ nghiệp vụ | Eligible 500.000đ, funding 201.000đ, cần advance 299.000đ. FULL chỉ hợp lệ khi mọi limit và liquidity đều còn >= 299.000đ. |
| Rủi ro | Credit concentration, liquidity shortage, payer default và AIRREST ứng quá hạn mức. |
| Phase | P2, P7, P8. |

### OQ-10

**Câu hỏi nguyên văn** — Contract có cho netting receivable/payable hai chiều không

| Nội dung | Chi tiết |
|---|---|
| Phương án | A. Không net. B. Net thủ công bằng approved instruction. C. Auto-net theo contract rule. |
| Đề xuất | Mặc định A. Khi Legal/Finance xác nhận contract, hỗ trợ B trước C. Không dùng negative payable như shortcut. |
| Ví dụ nghiệp vụ | AIRREST nợ hotel 5.000.000đ, hotel nợ recovery 500.000đ. Không tự trả 4.500.000đ nếu chưa có quyền bù trừ. |
| Rủi ro | Netting trái hợp đồng, mất trace obligation, dispute và tax/document mismatch. |
| Phase | P0, P5, P7, P8. |

### OQ-11

**Câu hỏi nguyên văn** — PSP/bank fee do bên nào chịu trong từng payment/refund/payout

| Nội dung | Chi tiết |
|---|---|
| Phương án | A. AIRREST chịu. B. Partner chịu. C. Customer chịu khi pháp lý/contract cho phép. D. Policy theo transaction type/provider/contract. |
| Đề xuất | D. Mỗi fee lưu `charged_to`, evidence, contract version và refundability. Chênh lệch ngân hàng chưa giải thích không tự động post thành fee. |
| Ví dụ nghiệp vụ | Payout 500.000đ, bank debit 505.000đ. 5.000đ chỉ là fee nếu có provider/bank evidence và đúng fee policy. |
| Rủi ro | Margin sai, payable sai, reconciliation tự che mismatch. |
| Phase | P2, P7, P8, P9. |

### OQ-12

**Câu hỏi nguyên văn** — Provider payout/refund có idempotency/query semantics nào được cam kết

| Nội dung | Chi tiết |
|---|---|
| Phương án | A. Provider có native idempotency + status query. B. Có query nhưng idempotency hạn chế. C. Không có query đáng tin cậy, cần manual reconciliation. |
| Đề xuất | Automated payout/refund chỉ được sandbox-verified khi provider chứng minh A hoặc B với recovery contract rõ. Nếu C, timeout phải `UNKNOWN` và manual reconciliation. |
| Ví dụ nghiệp vụ | Send payout timeout. Không được gửi instruction mới cho tới khi query xác nhận giao dịch cũ FAILED/chưa debit. |
| Rủi ro | Double payout, double refund, cash loss và false failure. |
| Phase | P7, P8, P9, P10. |

### OQ-13

**Câu hỏi nguyên văn** — Booking qua kỳ được recognize tại completion hay allocate theo ngày lưu trú

| Nội dung | Chi tiết |
|---|---|
| Phương án | A. Toàn bộ tại completion. B. Allocate theo từng ngày/đêm lưu trú. C. Rule khác theo accounting policy. |
| Đề xuất | Data model phải hỗ trợ B và A. Không hard-code `stay.to`. Accounting chốt rule và effective date trước khi đóng kỳ production. |
| Ví dụ nghiệp vụ | Stay 31/12–02/01, room 900.000đ. B có thể phân bổ theo room-night, A ghi toàn bộ vào kỳ completion. |
| Rủi ro | Sai period, AR/AP aging, revenue/cost và close report. |
| Phase | P1 posting policy, P5, P6, P9. |

### OQ-14

**Câu hỏi nguyên văn** — Dispute window và SLA theo partner/contract

| Nội dung | Chi tiết |
|---|---|
| Phương án | A. Global window/SLA. B. Per contract. C. Theo severity/amount và contract. |
| Đề xuất | B/C. Engine configurable, không hard-code. Khi chưa quyết định, sandbox dùng seed values và luôn lưu due timestamps. |
| Ví dụ nghiệp vụ | Payer có 5 ngày dispute, Hotel có 3 ngày phản hồi. Hai case phải có deadline độc lập. |
| Rủi ro | Auto-lock quá sớm, chậm payout, aging sai và tranh chấp SLA. |
| Phase | P5, P6, P9. |

### OQ-15

**Câu hỏi nguyên văn** — Refund sau khi hotel đã payout sẽ recourse hotel, AIRREST chịu hay payer chịu trong từng cause

| Nội dung | Chi tiết |
|---|---|
| Phương án | A. Hotel recourse. B. AIRREST loss. C. Payer adjustment/recourse. D. Cause-based matrix. |
| Đề xuất | D. Mapping theo cancellation/refund cause, contract version và party responsibility. Không tự tạo recovery hotel cho mọi refund. |
| Ví dụ nghiệp vụ | Hotel đã nhận 500.000đ rồi booking được refund. Nếu lỗi hotel, có thể tạo Partner Recovery. Nếu disruption do payer, trách nhiệm có thể khác. |
| Rủi ro | Thu hồi sai đối tác, mất tiền, dispute và sai accounting. |
| Phase | P8, P9. |

### OQ-16

**Câu hỏi nguyên văn** — Shuttle/service fee có nằm trong hotel payable và settlement nào, subsidy luôn chỉ room

| Nội dung | Chi tiết |
|---|---|
| Phương án | A. Ancillary nằm trong Hotel Payable. B. Settlement riêng cho provider/party thực hiện dịch vụ. C. AIRREST service revenue/cost flow. D. Kết hợp theo service type. |
| Đề xuất | Giữ subsidy room-only theo yêu cầu nghiệp vụ hiện tại. Shuttle/service fee phải có component và settlement owner riêng cho tới khi Product/Finance quyết định party chịu nghĩa vụ. |
| Ví dụ nghiệp vụ | Room 500.000đ + shuttle 100.000đ, subsidy 299.000đ. Subsidy không tự giảm shuttle. Cần biết 100.000đ payable cho hotel, shuttle partner hay AIRREST. |
| Rủi ro | Subsidy vượt scope, hotel payable sai, revenue/fee sai. |
| Phase | P3, P4, P5, P6, P9. |

### OQ-17

**Câu hỏi nguyên văn** — Threshold maker-checker cho payout, adjustment, write-off, reopen

| Nội dung | Chi tiết |
|---|---|
| Phương án | A. Dual control mọi amount. B. Threshold toàn hệ thống. C. Threshold theo action/risk/legal entity. |
| Đề xuất | C. Trong MVP/sandbox có thể dùng dual-control bảo thủ cho mọi sensitive action. Actual threshold và approver chain do CFO/Security quyết định. |
| Ví dụ nghiệp vụ | Payout 5 triệu và 500 triệu có thể cần level checker khác nhau. Bank-account change có thể yêu cầu dual control bất kể amount. |
| Rủi ro | Fraud nếu threshold quá cao, bottleneck nếu mọi action đều cần nhiều cấp. |
| Phase | P0, P7, P9. |

### OQ-18

**Câu hỏi nguyên văn** — Retention/encryption/tokenization cụ thể cho CCCD và bank data

| Nội dung | Chi tiết |
|---|---|
| Phương án | A. Field encryption trong DB. B. Token/vault cho raw secrets, Finance lưu reference/hash. C. Kết hợp tokenization + encryption + scoped retention. |
| Đề xuất | C với data minimization. Finance ưu tiên reference/hash, masked display và access log. Raw CCCD/bank data chỉ tồn tại nơi được Legal/Security phê duyệt với retention cụ thể. |
| Ví dụ nghiệp vụ | Passenger verification lưu `identity_token`, source record reference và evidence hash thay vì log full CCCD. |
| Rủi ro | PII leak, compliance violation, credential/account takeover và dữ liệu tồn tại quá hạn. |
| Phase | P0, P3, P7, P10. |

### OQ-19

**Câu hỏi nguyên văn** — Tolerance cho reconciliation amount/time/reference

| Nội dung | Chi tiết |
|---|---|
| Phương án | A. Exact match/zero amount tolerance. B. Fixed tolerance. C. Per-provider/account/currency tolerance. |
| Đề xuất | MVP dùng A cho amount và unique external reference. Time window có thể configurable nhưng ambiguous candidate luôn manual review. Treasury có thể phê duyệt C về sau. |
| Ví dụ nghiệp vụ | Expected 500.000đ, bank 499.000đ không được auto-close như fee nếu chưa có fee evidence/tolerance policy. |
| Rủi ro | Auto-match sai, che missing cash/fee, exception overload nếu quá strict. |
| Phase | P2, P6, P9. |

### OQ-20

**Câu hỏi nguyên văn** — Materiality và policy correction kỳ trước

| Nội dung | Chi tiết |
|---|---|
| Phương án | A. Correction ở kỳ hiện tại bằng adjustment. B. Controlled reopen kỳ cũ. C. Materiality matrix quyết định A/B. |
| Đề xuất | C. Mặc định không mutate closed period. Reopen chỉ khi Accounting policy và checker cho phép. Actual materiality threshold vẫn OPEN. |
| Ví dụ nghiệp vụ | Sai lệch 1.000đ và 100.000.000đ có thể có treatment khác nhưng cả hai đều cần audit reference tới journal gốc. |
| Rủi ro | Báo cáo kỳ cũ thay đổi không kiểm soát, audit trail hỏng, close không ổn định. |
| Phase | P1, P6, P9, P10. |

## 5. Decision evidence tối thiểu

Mỗi quyết định khi Owner/chuyên gia phê duyệt cần lưu tối thiểu.

- OQ ID
- selected option hoặc mô tả quyết định chính thức
- owner/chuyên gia phê duyệt
- evidence/reference
- approved_at
- effective_from
- impacted contract/legal entity nếu không global
- impacted phase
- migration/backfill requirement nếu có
- expiry/review date nếu quyết định tạm thời

Không cập nhật trạng thái `APPROVED` chỉ từ discussion, assumption hoặc implementation choice của team.

