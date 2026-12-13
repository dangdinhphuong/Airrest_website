# Accounting Event Matrix

Các bút toán dưới đây là subledger internal control. Mapping sang GL pháp định cần accountant approval.

| Event | Trigger | Debit | Credit | No-post rationale/ghi chú |
|---|---|---|---|---|
| AE-01 Customer online payment confirmed | bank/PSP confirmed | A-110 Bank Cash | L-210 Customer Funds Held | nếu provider có clearing thì đi qua A-120 |
| AE-02 Subsidy entitlement reserved | successful apply | — | — | NO-POST, budget memo ledger only |
| AE-03 Budget released | cancel/expire before commit | — | — | NO-POST, management budget only |
| AE-04 Hotel service gross recognized | recognition milestone | C-310 Service Settlement Clearing | L-220 Hotel Payable | gross obligation |
| AE-05 Customer online funding applied | service recognized | L-210 Customer Funds Held | C-310 Service Settlement Clearing | phần customer |
| AE-06 Payer subsidy receivable recognized | service recognized | A-140 Payer Subsidy Receivable | C-310 Service Settlement Clearing | đúng subsidy_used snapshot |
| AE-07 Payer cash received | bank confirmed | A-110 Bank Cash | A-140 Payer Subsidy Receivable | partial allowed |
| AE-08 Hotel direct collection offset | hotel direct collection becomes valid | L-220 Hotel Payable | C-320 Direct Collection Clearing | giảm net payable |
| AE-09 Direct collection settlement clearing | same recognized service | C-320 Direct Collection Clearing | C-310 Service Settlement Clearing | pair với gross model khi policy dùng gross representation |
| AE-10 Commission recognized | approved contract/timing | L-220 Hotel Payable | I-410 AIRREST Commission | timing/accounting classification open |
| AE-11 Service fee recognized | approved accounting timing | L-210 Customer Funds Held hoặc clearing | I-420 AIRREST Service Fee | depends principal/agent policy |
| AE-12 Payout approved | internal approval | — | — | NO-POST, reserve obligation/funding only |
| AE-13 Payout sent to bank | external send accepted | A-130 Payout In Transit | A-110 Bank Cash | chỉ dùng nếu bank cash giảm khi send |
| AE-14 Payout confirmed success | bank confirmed | L-220 Hotel Payable | A-130 Payout In Transit | nếu bank books success directly, implementation may combine AE-13/14 |
| AE-15 Payout confirmed failed | bank confirms no debit | A-110 Bank Cash | A-130 Payout In Transit | reverse transit |
| AE-16 Customer refund liability created | refund approved | source obligation/clearing | L-240 Customer Refund Payable | source determined by waterfall |
| AE-17 Customer refund paid | bank confirmed | L-240 Customer Refund Payable | A-110 Bank Cash | external evidence required |
| AE-18 Hotel recovery created | overpaid/refund after payout | A-150 Partner Recovery Receivable | L-220 Hotel Payable hoặc adjustment clearing | exact credit depends source correction |
| AE-19 AIRREST advance capacity allocated | approved advance used | — | — | NO-POST, risk/funding classification memo. Payer receivable đã phản ánh asset nên không tạo asset thứ hai |
| AE-20 Advance exposure reduced | payer funding/recovery occurs | — | — | NO-POST, giảm management exposure. Cash receipt vẫn dùng AE-07 để giảm payer receivable |
| AE-21 PSP/bank fee | provider confirms fee | E-510 PSP/Bank Fee | A-110/A-120 | payer of fee per contract |
| AE-22 Bad debt write-off | approved write-off | E-520 Credit Loss | A-140/A-150 | accountant approval required |
| AE-23 Adjustment | approved correction | accounts from corrected event | accounts from corrected event | must reference original |
| AE-24 Reversal | reverse posted journal | exact reverse of original | exact reverse of original | immutable reversal link |

## Ví dụ cân bằng số 1, online subsidy

Phòng 500.000đ, customer trả 201.000đ, subsidy 299.000đ.

1. AE-01 Debit Bank 201.000, Credit Customer Funds Held 201.000.
2. AE-04 Debit Service Settlement Clearing 500.000, Credit Hotel Payable 500.000.
3. AE-05 Debit Customer Funds Held 201.000, Credit Service Settlement Clearing 201.000.
4. AE-06 Debit Payer Receivable 299.000, Credit Service Settlement Clearing 299.000.

Sau bước 4, Service Settlement Clearing bằng 0. Hotel Payable là 500.000 và Payer Receivable là 299.000. Bank Cash là 201.000.

Khi payer chuyển 299.000, AE-07 làm Bank Cash thành 500.000 và Payer Receivable về 0. Khi payout hotel 500.000 thành công, Hotel Payable về 0 và Bank Cash về 0 nếu không có commission/fee.

## Ví dụ cân bằng số 2, cash at hotel

Phòng 500.000đ, customer trả trực tiếp hotel 201.000đ, subsidy 299.000đ.

1. AE-04 ghi gross Hotel Payable 500.000 đối ứng Service Settlement Clearing 500.000.
2. AE-08 Debit Hotel Payable 201.000, Credit Direct Collection Clearing 201.000.
3. AE-09 Debit Direct Collection Clearing 201.000, Credit Service Settlement Clearing 201.000.
4. AE-06 Debit Payer Receivable 299.000, Credit Service Settlement Clearing 299.000.

Sau bước 4, hai clearing account bằng 0, Hotel Payable còn 299.000 và Payer Receivable 299.000. AIRREST không ghi nhận 201.000 vào Bank Cash.

