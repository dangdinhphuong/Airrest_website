# Chart of Accounts đề xuất cho Financial Subledger

Đây là COA nội bộ phục vụ kiểm soát nghiệp vụ. Nó chưa phải hệ thống tài khoản kế toán pháp định và cần kế toán phê duyệt mapping sang GL.

| Code | Tên | Class | Mục đích |
|---|---|---|---|
| A-110 | Bank Cash | Asset | tiền đã xác nhận trong tài khoản AIRREST |
| A-120 | PSP Clearing | Asset | tiền provider giữ/chờ settlement nếu mô hình provider có clearing |
| A-130 | Payout In Transit | Asset/Clearing | tiền đã gửi lệnh nhưng chưa final |
| A-140 | Payer Subsidy Receivable | Asset | payer nợ subsidy đã recognize |
| A-150 | Partner Recovery Receivable | Asset | hotel/payer phải hoàn lại cho AIRREST |
| L-210 | Customer Funds Held | Liability | tiền customer đã thu nhưng chưa apply vào service |
| L-220 | Hotel Payable | Liability | AIRREST phải trả hotel |
| L-230 | Partner Credit Balance | Liability | tiền partner trả thừa/credit |
| L-240 | Customer Refund Payable | Liability | nghĩa vụ hoàn customer |
| C-310 | Service Settlement Clearing | Clearing | bridge để ghi gross service và funding source |
| C-320 | Direct Collection Clearing | Clearing | phản ánh phần hotel thu trực tiếp |
| I-410 | AIRREST Commission | Income-Provisional | commission nội bộ, timing cần accounting approval |
| I-420 | AIRREST Service Fee | Income-Provisional | service fee nội bộ, timing cần accounting approval |
| E-510 | PSP/Bank Fee | Expense-Provisional | phí provider nếu AIRREST chịu |
| E-520 | Credit Loss/Write-off | Expense-Provisional | bad debt theo approval |
| M-610 | Subsidy Budget Reserved | Memo | budget reservation, không vào statutory GL |
| M-620 | Subsidy Budget Consumed | Memo | budget consumed |
| M-630 | AIRREST Advance Exposure | Memo | amount AIRREST đã sử dụng hạn mức ứng để trả sớm, tránh double-count payer receivable |

## Dimensional keys

Mỗi line cần legal entity, partner legal entity khi có, contract version, booking, obligation, source event, currency và finance period. Payout và bank reconciliation cần thêm bank account reference.

## Điều kiện posting

Journal chỉ được `POSTED` khi tổng debit bằng tổng credit theo từng currency. Journal sai balance phải rollback cùng transaction.

