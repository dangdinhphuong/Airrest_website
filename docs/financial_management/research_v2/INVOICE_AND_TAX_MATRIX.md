# Invoice & Tax Matrix

Tài liệu này là ma trận câu hỏi và điểm tích hợp. Nó không phải tư vấn thuế.

| Transaction | Potential issuer/receiver | Tax/Invoice decision | Status |
|---|---|---|---|
| Hotel room sold to customer | Hotel, AIRREST hoặc cấu trúc khác | phụ thuộc principal/agent và contract | UNKNOWN |
| Airport subsidy for room | Airport/Payer, AIRREST, Hotel | xác định bản chất khoản tài trợ/bồi hoàn | UNKNOWN |
| AIRREST commission from hotel | AIRREST ↔ Hotel | loại hóa đơn, VAT/tax timing | UNKNOWN |
| Customer service fee | AIRREST ↔ Customer | invoice and tax treatment | UNKNOWN |
| PSP/bank fee | PSP/Bank ↔ fee payer | input document and deductibility | UNKNOWN |
| Refund | original issuer ↔ customer | adjustment/replacement document | UNKNOWN |
| Bad debt/write-off | AIRREST ↔ debtor | tax deductibility evidence | UNKNOWN |

## Data requirement

Finance Core phải lưu `invoice_document_id`, issuer legal entity, receiver legal entity, original transaction reference, tax code/rate snapshot, issue date, status và adjustment relationship khi business/legal rule đã được phê duyệt.

## Production gate

Không triển khai auto-invoice hoặc statutory tax posting trước khi accountant/tax counsel xác nhận matrix này.

