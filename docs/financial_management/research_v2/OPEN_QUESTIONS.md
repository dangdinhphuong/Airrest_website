# Open Questions

Các câu hỏi dưới đây chưa được tự quyết trong nghiên cứu.

| ID | Câu hỏi cần phê duyệt/xác minh | Owner đề xuất | Block production |
|---|---|---|:---:|
| OQ-01 | AIRREST là principal, agent hay mô hình pháp lý nào trong giao dịch phòng/subsidy | Legal + Owner | ✓ |
| OQ-02 | AIRREST có được nhận, giữ và phân phối tiền theo flow đề xuất hay cần payment partner/escrow structure | Legal/Payments | ✓ |
| OQ-03 | Recognition milestone chính thức cho hotel payable và payer receivable | Accounting + Product | ✓ |
| OQ-04 | Revenue recognition của commission/service fee và mapping GL | Accounting | ✓ |
| OQ-05 | Chủ thể phát hành hóa đơn cho room, subsidy, commission, service fee | Tax/Accounting | ✓ |
| OQ-06 | Subsidy budget reserve ở apply, booking confirm hay milestone khác | Product/Payer Finance | ✓ |
| OQ-07 | `cycle_day` mặc định có chốt là ngày 5 hay theo từng contract, `due_days` cụ thể bao nhiêu | Owner/Finance |  |
| OQ-08 | Hotel có được request partial amount nhỏ hơn eligible hay luôn request toàn bộ | Owner/Hotel Ops |  |
| OQ-09 | Advance limit theo payer/hotel/portfolio là bao nhiêu và ai approve | CFO/Owner | ✓ |
| OQ-10 | Contract có cho netting receivable/payable hai chiều không | Legal/Finance | ✓ |
| OQ-11 | PSP/bank fee do bên nào chịu trong từng payment/refund/payout | Finance/Contract | ✓ |
| OQ-12 | Provider payout/refund có idempotency/query semantics nào được cam kết | Payments/Provider | ✓ |
| OQ-13 | Booking qua kỳ được recognize tại completion hay allocate theo ngày lưu trú | Accounting | ✓ |
| OQ-14 | Dispute window và SLA theo partner/contract | Finance/Legal |  |
| OQ-15 | Refund sau khi hotel đã payout sẽ recourse hotel, AIRREST chịu hay payer chịu trong từng cause | Contract/Product | ✓ |
| OQ-16 | Shuttle/service fee có nằm trong hotel payable và settlement nào, subsidy luôn chỉ room | Product/Finance | ✓ |
| OQ-17 | Threshold maker-checker cho payout, adjustment, write-off, reopen | CFO/Security | ✓ |
| OQ-18 | Retention/encryption/tokenization cụ thể cho CCCD và bank data | Legal/Security | ✓ |
| OQ-19 | Tolerance cho reconciliation amount/time/reference | Treasury |  |
| OQ-20 | Materiality và policy correction kỳ trước | Accounting | ✓ |

