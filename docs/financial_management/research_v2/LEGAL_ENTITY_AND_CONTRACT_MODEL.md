# Legal Entity & Contract Model

## 1. Mục tiêu

Tách rõ người dùng vận hành, cơ sở kinh doanh và pháp nhân chịu trách nhiệm tài chính.

```mermaid
erDiagram
  LEGAL_ENTITY ||--o{ OPERATING_UNIT : owns
  LEGAL_ENTITY ||--o{ FINANCE_CONTRACT : party
  OPERATING_UNIT ||--o{ HOTEL : maps
  OPERATING_UNIT ||--o{ AIRPORT_STATION : maps
  FINANCE_CONTRACT ||--o{ CONTRACT_VERSION : versions
  CONTRACT_VERSION ||--o{ SUBSIDY_POLICY : defines
  CONTRACT_VERSION ||--o{ PAYOUT_POLICY : defines
```

## 2. Đối tượng

| Entity | Ý nghĩa |
|---|---|
| `legal_entity` | Công ty/pháp nhân chịu receivable/payable |
| `operating_unit` | Sân bay, station, hotel facility hoặc đơn vị vận hành |
| `finance_contract` | Quan hệ hợp đồng giữa hai legal entity |
| `contract_version` | Phiên bản effective-dated, bất biến sau khi có booking tham chiếu |
| `bank_account_version` | Tài khoản thụ hưởng theo phiên bản, có xác minh và approval |
| `user/account` | Actor thao tác, không phải chủ thể công nợ |

## 3. Snapshot contract

Mỗi booking/obligation phải lưu `contract_version_id` và snapshot các điều khoản quyết định số tiền như commission, payout policy, subsidy policy, recognition rule, payment due rule. Sửa contract về sau không hồi tố booking đã lock snapshot trừ adjustment được phê duyệt.

## 4. Termination

Contract có trạng thái `DRAFT`, `ACTIVE`, `SUSPENDED`, `TERMINATING`, `TERMINATED`. `TERMINATED` không xóa obligation. Closeout checklist phải xử lý balance, refund exposure, dispute, invoice, bank instruction đang chạy và retention/audit.

## 5. Quyết định chưa được tự chốt

- AIRREST là principal hay agent cho dịch vụ lưu trú.
- AIRREST có được phép nhận/giữ/phân phối tiền theo cấu trúc dự kiến hay cần mô hình payment partner/escrow khác.
- Chủ thể phát hành hóa đơn cho room, subsidy, commission và service fee.

Các mục này nằm trong `OPEN_QUESTIONS.md`.

