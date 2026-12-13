# AIRREST Finance Research V2.0

Trạng thái nghiên cứu: **RESEARCH & DESIGN ONLY**.

Phạm vi này thiết kế lại kiến trúc tài chính cho mô hình **Đơn vị chi trả/Sân bay ↔ AIRREST ↔ Khách sạn**. Không tài liệu nào trong thư mục này tự động cho phép triển khai giao dịch tiền thật, thay đổi schema, source code, API hoặc dữ liệu hiện hành.

## Kết luận ngắn

- Hệ thống hiện tại đã có booking, SePay payment, refund, ledger vận hành, payer statement, hotel payout, audit, idempotency và báo cáo doanh thu.
- Finance hiện tại chưa phải Finance Core hoàn chỉnh. `ledger_entries` không phải double-entry subledger, settlement chủ yếu áp dụng booking `PAYER`, payout chưa có payout request/bank execution/reconciliation, subsidy airport-funded theo yêu cầu mới chưa tồn tại.
- Thiết kế V2 tách bốn lớp: **nghĩa vụ tài chính**, **nguồn tiền**, **chi trả**, **kế toán/đối soát**.
- Đã rà soát đủ 38 gap ban đầu và bổ sung gap mới dựa trên source hiện tại.
- Trạng thái thiết kế cuối cùng được xác định trong `IMPLEMENTATION_READINESS_REPORT.md` và `INDEPENDENT_FINANCIAL_AUDIT.md`.

## Thứ tự đọc đề xuất

1. `AS_IS_FINANCIAL_AUDIT.md`
2. `FINANCIAL_GAP_ANALYSIS.md`
3. `FINANCIAL_BUSINESS_MODEL_V2.md`
4. `FINANCIAL_BRD.md`
5. `FINANCIAL_SRS.md`
6. `FINANCIAL_BUSINESS_RULES.md`
7. `FINANCIAL_USE_CASES.md`
8. `FINANCIAL_ERD.md` và `FINANCIAL_DATA_DICTIONARY.md`
9. `CHART_OF_ACCOUNTS.md` và `ACCOUNTING_EVENT_MATRIX.md`
10. Các đặc tả subsidy, settlement, refund, reconciliation, security và close
11. `FINANCIAL_TEST_CASES.md` và `FINANCIAL_RTM.md`
12. `OPEN_QUESTIONS.md`
13. `INDEPENDENT_FINANCIAL_AUDIT.md`
14. `IMPLEMENTATION_READINESS_REPORT.md`

## Thuật ngữ chuẩn

| Thuật ngữ | Định nghĩa |
|---|---|
| Projected obligation | Nghĩa vụ dự kiến, chưa đủ điều kiện ghi nhận chính thức |
| Recognized obligation | Nghĩa vụ đã phát sinh theo mốc nghiệp vụ được phê duyệt |
| Funding | Nguồn tiền hợp lệ đã được xác nhận và có thể phân bổ |
| Payout-eligible | Số tiền được phép đưa vào yêu cầu chi trả tại thời điểm tính |
| In transit | Tiền đã phát lệnh nhưng chưa có xác nhận cuối cùng từ ngân hàng/PSP |
| Settlement | Đối chiếu và chốt số liệu giữa các bên, không đồng nghĩa đã chuyển tiền |
| Payout | Việc chi tiền thực tế cho bên thụ hưởng |
| Financial Subledger | Sổ chi tiết nội bộ double-entry phục vụ kiểm soát Finance Core |
| General Ledger | Sổ kế toán chính thức. Việc tích hợp và mapping phải được kế toán phê duyệt |

## Danh mục tài liệu

- 26 deliverable bắt buộc theo brief.
- `README.md`.
- `INDEPENDENT_FINANCIAL_AUDIT.md`.
- `FINANCIAL_DATA_DICTIONARY.md`.
- `FINANCIAL_INVARIANTS.md`.
- `GIT_CHANGE_EVIDENCE.md`.
- ADR trong thư mục `adr/`.

## Nguyên tắc pháp lý và kế toán

Các nội dung định khoản trong bộ tài liệu này là **mô hình subledger nội bộ đề xuất**. Việc AIRREST là principal hay agent, thời điểm ghi nhận doanh thu kế toán, hóa đơn, thuế, mô hình nhận/giữ/phân phối tiền và nghĩa vụ pháp lý phải được chuyên gia pháp lý/kế toán xác nhận trước triển khai tiền thật.

