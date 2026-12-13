# Financial BRD

## 1. Business objective

AIRREST cần quản lý chính xác dòng tiền và công nợ trong mô hình subsidy do sân bay/đơn vị chi trả tài trợ, trong khi khách sạn vẫn nhận đúng giá phòng hợp lệ theo cấu hình/hợp đồng.

## 2. Actor

- Passenger/Customer
- Hotel Finance User
- Hotel Operations User
- Payer/Airport Finance User
- AIRREST Finance Maker
- AIRREST Finance Checker
- Treasury Operator
- Accountant
- Auditor
- System Worker

## 3. Business capabilities

1. Quản lý legal entity và contract version.
2. Cấu hình subsidy policy và budget.
3. Verify entitlement/passenger và chống double-use.
4. Tính split customer/payer/hotel.
5. Quản lý payment online, direct-at-hotel và late/under/over payment.
6. Ghi nhận projected/recognized obligations.
7. Double-entry subledger.
8. Treasury và advance capacity.
9. Settlement, payout request, scheduled cycle và payout execution.
10. Refund, dispute, recovery và netting có kiểm soát.
11. Multi-layer reconciliation.
12. Period close, GL export, invoice/tax evidence.
13. Báo cáo partner, management, accounting và audit.

## 4. Business outcome

- Không chi trả vượt obligation hoặc vượt funding/advance policy.
- Không sử dụng subsidy vượt budget hoặc dùng entitlement hai lần.
- Không double payout/double refund.
- Mọi số dư giải thích được từ journal lines và source event.
- Mọi external cash movement reconcile được với bank/PSP.
- Partner chỉ xem dữ liệu của legal entity/unit được cấp quyền.
- Các số liệu operational, settlement và accounting có basis rõ ràng.

## 5. Out of scope của phase nghiên cứu

- Sửa source/migration/API.
- Chạy giao dịch tiền thật.
- Chốt legal/tax opinion thay cho chuyên gia.
- Chọn ngân hàng/PSP payout provider cụ thể.

