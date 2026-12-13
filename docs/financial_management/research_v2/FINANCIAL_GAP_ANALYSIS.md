# Financial Gap Analysis

## 1. Quy ước trạng thái

- **VERIFIED**: control tương ứng đã được source xác minh là đáp ứng phần chính của gap.
- **PARTIALLY VERIFIED**: đã có một phần control nhưng chưa đủ phạm vi V2.
- **NOT IMPLEMENTED**: capability chưa có.
- **NOT APPLICABLE**: không thuộc mô hình được chốt.
- **UNKNOWN**: cần bằng chứng pháp lý, kế toán, provider hoặc quyết định nghiệp vụ ngoài source.

## 2. Gap Register đầy đủ

| Gap | Nội dung | P | Trạng thái | Bằng chứng/nhận định | Hướng V2 | Test |
|---|---|---:|---|---|---|---|
| GAP-01 | Nhầm Admin với pháp nhân AIRREST | P0 | NOT IMPLEMENTED | schema gắn actor/account, chưa có legal entity finance | legal entity master | TC-G001 |
| GAP-02 | Chưa xác định vai trò pháp lý AIRREST | P0 | UNKNOWN | source không thể kết luận principal/agent/payment intermediary | legal review | TC-G002 |
| GAP-03 | Nhầm ledger vận hành với sổ kế toán | P0 | PARTIALLY VERIFIED | `ledger_entries` không double-entry | subledger riêng + GL export | TC-G003 |
| GAP-04 | Thời điểm ghi nhận công nợ chưa rõ | P0 | NOT IMPLEMENTED | chưa có obligation lifecycle | PROJECTED→RECOGNIZED | TC-G004 |
| GAP-05 | Chưa tách công nợ và payout-eligible | P0 | NOT IMPLEMENTED | hotel payout chỉ tổng kỳ | funding/hold/eligible | TC-G005 |
| GAP-06 | Chưa quản lý quyền và mục đích sử dụng tiền | P0 | NOT IMPLEMENTED | không có funding allocation | source/fund allocation | TC-G006 |
| GAP-07 | Thiếu tiền đang đi đường | P0 | NOT IMPLEMENTED | payout không có IN_TRANSIT/UNKNOWN | treasury transaction state | TC-G007 |
| GAP-08 | Thiếu đối soát nhiều tầng | P0 | PARTIALLY VERIFIED | có SePay reconcile, chưa có bank/payer/payout | reconciliation engine | TC-G008 |
| GAP-09 | Thiếu quy tắc chịu phí PSP/ngân hàng | P0 | NOT IMPLEMENTED | chưa có fee allocation policy | fee policy + posting | TC-G009 |
| GAP-10 | Kiểm soát tiền mặt khách sạn chưa đủ | P1 | PARTIALLY VERIFIED | AT_HOTEL có nhưng không có cash confirmation/offset finance | direct collection event | TC-G010 |
| GAP-11 | Thiếu Refund Waterfall | P0 | PARTIALLY VERIFIED | refund lifecycle có, chưa phân nguồn subsidy/customer/hotel | waterfall | TC-G011 |
| GAP-12 | Thiếu công nợ chiều ngược lại | P0 | NOT IMPLEMENTED | adjustment có signed amount nhưng chưa partner receivable | two-way obligation | TC-G012 |
| GAP-13 | Bù trừ công nợ chưa chặt | P0 | PARTIALLY VERIFIED | adjustment kỳ sau, chưa có offset authorization | offset instruction | TC-G013 |
| GAP-14 | Thiếu giữ/giải phóng ngân sách subsidy | P0 | NOT IMPLEMENTED | không có budget/subsidy domain | budget ledger | TC-G014 |
| GAP-15 | Dễ nhầm dòng tiền phát sinh và lũy kế | P0 | PARTIALLY VERIFIED | dashboard và settlement dùng basis khác nhau | movement/balance reporting | TC-G015 |
| GAP-16 | Thiếu Accounting Event Matrix | P0 | NOT IMPLEMENTED | chưa có posting catalog | event matrix | TC-G016 |
| GAP-17 | Thiếu quy trình khóa sổ | P1 | NOT IMPLEMENTED | statement lock không phải accounting close | finance period close | TC-G017 |
| GAP-18 | Thiếu xác nhận công nợ đối tác | P1 | PARTIALLY VERIFIED | payer statement có SENT/DISPUTED/LOCKED | confirmation workflow | TC-G018 |
| GAP-19 | Thiếu kiểm soát nợ xấu | P0 | NOT IMPLEMENTED | không có aging/credit/bad debt | credit/risk | TC-G019 |
| GAP-20 | Thiếu quy tắc hóa đơn/chứng từ | P0 | UNKNOWN | chưa xác minh tax/invoice responsibility | invoice/tax matrix | TC-G020 |
| GAP-21 | Rủi ro pháp lý nhận và phân phối tiền | P0 | UNKNOWN | cần legal opinion | legal gate | TC-G021 |
| GAP-22 | Khách chuyển khoản thiếu/thừa tiền | P0 | PARTIALLY VERIFIED | amount mismatch thành anomaly, chưa có allocation cho partial/overpay | unmatched cash | TC-G022 |
| GAP-23 | Tiền đến sau booking hết hạn | P0 | VERIFIED | `LATE_SUCCESS` tạo refund 100% | giữ control hiện tại | TC-G023 |
| GAP-24 | Hai người dùng cùng entitlement | P0 | NOT IMPLEMENTED | chưa có entitlement | unique consume lock | TC-G024 |
| GAP-25 | Policy subsidy đổi sau xác nhận | P0 | NOT IMPLEMENTED | chưa có snapshot | immutable policy snapshot | TC-G025 |
| GAP-26 | Giá phòng đổi sau thanh toán | P0 | PARTIALLY VERIFIED | booking lưu pricing snapshot nhưng cần obligation snapshot V2 | immutable booking finance snapshot | TC-G026 |
| GAP-27 | Đổi tài khoản ngân hàng trước chi trả | P0 | PARTIALLY VERIFIED | có quyền approve-sensitive, payout chưa snapshot beneficiary | bank version + maker-checker | TC-G027 |
| GAP-28 | Webhook trùng/sai thứ tự | P0 | PARTIALLY VERIFIED | settle payment idempotent, out-of-order coverage chưa đầy đủ | event idempotency/version | TC-G028 |
| GAP-29 | Payout timeout nhưng ngân hàng đã chuyển | P0 | NOT IMPLEMENTED | payout không gọi bank | UNKNOWN + query before retry | TC-G029 |
| GAP-30 | Refund và payout đồng thời | P0 | NOT IMPLEMENTED | hai domain chưa dùng shared obligation hold | financial reservation lock | TC-G030 |
| GAP-31 | Hotel xác nhận hoàn tất sai/gian lận | P0 | PARTIALLY VERIFIED | audit/status có, chưa có risk hold/dual evidence | completion controls | TC-G031 |
| GAP-32 | Hotel ngừng hợp tác còn nghĩa vụ hoàn | P1 | NOT IMPLEMENTED | offboarding finance chưa có | freeze + residual balance | TC-G032 |
| GAP-33 | Payer từ chối subsidy sau AIRREST ứng vốn | P0 | NOT IMPLEMENTED | chưa có advance recovery | recourse + risk limit | TC-G033 |
| GAP-34 | AIRREST không thu hồi được công nợ | P0 | NOT IMPLEMENTED | không aging/provision/write-off workflow | bad debt lifecycle | TC-G034 |
| GAP-35 | Số dư đầu kỳ khi migration | P1 | NOT IMPLEMENTED | không có opening balance journal | controlled opening batch | TC-G035 |
| GAP-36 | Booking qua hai kỳ kế toán | P1 | PARTIALLY VERIFIED | settlement dồn theo `stay.to` | configurable recognition allocation | TC-G036 |
| GAP-37 | Nhiều pháp nhân | P0 | NOT IMPLEMENTED | `payers/hotels/businesses` chưa là legal entity finance | legal entity dimension | TC-G037 |
| GAP-38 | Chấm dứt hợp đồng còn công nợ | P1 | NOT IMPLEMENTED | contract termination finance chưa có | closeout workflow | TC-G038 |
| GAP-39 | Finance RLS chưa đầy đủ | P0 | NOT IMPLEMENTED | README backend ghi chưa bật RLS tổng quát | RLS/DB isolation | TC-G039 |
| GAP-40 | Chưa có double-entry subledger | P0 | NOT IMPLEMENTED | current ledger signed-entry | balanced journal | TC-G040 |
| GAP-41 | Hotel chưa thể request payout bất kỳ lúc nào | P0 | NOT IMPLEMENTED | hotel payout API chỉ GET | payout request | TC-G041 |
| GAP-42 | Payout thiếu PROCESSING/UNKNOWN/FAILED | P0 | NOT IMPLEMENTED | chỉ DRAFT/LOCKED/PAID | payout state machine | TC-G042 |
| GAP-43 | Chưa reconcile payout với bank statement | P0 | NOT IMPLEMENTED | `markPaid` manual | bank payout reconciliation | TC-G043 |
| GAP-44 | Thiếu transactional outbox cho financial events | P0 | NOT IMPLEMENTED | chỉ email outbox | finance outbox | TC-G044 |
| GAP-45 | Maker-checker finance chưa bao phủ payout/close | P0 | PARTIALLY VERIFIED | sensitive hotel bank change có permission riêng | dual approval | TC-G045 |
| GAP-46 | Reopen statement LOCKED thiếu accounting-close guard | P0 | PARTIALLY VERIFIED | `reopenStatement` cho LOCKED→DRAFT với reason | controlled period reopen | TC-G046 |
| GAP-47 | Commission nhiều loại phòng dùng rate đầu tiên | P1 | VERIFIED | comment trực tiếp trong `calc.ts` | per-line commission snapshot | TC-G047 |
| GAP-48 | Settlement chỉ bao phủ booking PAYER | P0 | VERIFIED | SQL filter `payment_method='PAYER'` | unified obligations | TC-G048 |
| GAP-49 | Số dư âm hotel xử lý riêng chưa có workflow | P0 | VERIFIED | comment `netVnd>0`, âm xử lý riêng | partner receivable | TC-G049 |
| GAP-50 | Chưa có aging/credit dashboard | P1 | NOT IMPLEMENTED | không có model tương ứng | aging buckets/limits | TC-G050 |
| GAP-51 | Payout chưa snapshot tài khoản thụ hưởng | P0 | NOT IMPLEMENTED | `hotel_payouts` chỉ `payment_ref` | beneficiary snapshot | TC-G051 |
| GAP-52 | Chưa có FULL/FUNDED/PARTIAL policy | P0 | NOT IMPLEMENTED | không có field/state | payout policy engine | TC-G052 |
| GAP-53 | Chưa có request-anytime + lịch mặc định ngày cấu hình | P1 | NOT IMPLEMENTED | settlement cố định kỳ tháng | schedule/reminder config | TC-G053 |
| GAP-54 | Báo cáo vận hành và kế toán chưa tách rõ | P1 | PARTIALLY VERIFIED | revenue report tự định nghĩa operational realized | reporting layers | TC-G054 |
| GAP-55 | Retry refund UNKNOWN phụ thuộc idempotency provider | P0 | UNKNOWN | code giữ requestId nhưng provider contract chưa xác minh | query-before-retry | TC-G055 |
| GAP-56 | Dispute resolution chưa có case/evidence/amount hold đầy đủ | P1 | PARTIALLY VERIFIED | payer statement có reason đơn giản | dispute case | TC-G056 |
| GAP-57 | Chưa có contract/legal-entity version dimension | P0 | NOT IMPLEMENTED | payer_hotel_rates chưa đủ contract model | contract version | TC-G057 |
| GAP-58 | Invoice/tax posting chưa xác minh | P0 | UNKNOWN | không có tax engine/matrix | tax decision gate | TC-G058 |
| GAP-59 | Chưa có versioned finance master-data effective dating tổng quát | P1 | PARTIALLY VERIFIED | system_configs versioned, finance master chưa có | effective-dated master | TC-G059 |
| GAP-60 | Thiếu observability/SLA cho finance batch và exception queue | P2 | NOT IMPLEMENTED | chưa có finance operational SLO | monitoring/alerts | TC-G060 |

## 3. Thống kê

- Tổng gap rà soát: **60**.
- Gap ban đầu: **38**.
- Gap mới: **22**.
- Ưu tiên: **P0 = 46, P1 = 13, P2 = 1**.

## 4. Điều kiện đóng gap

Một gap chỉ được đóng khi đồng thời có business rule, thiết kế data/state, authorization, idempotency/concurrency rule, test case và bằng chứng chạy test. Các gap UNKNOWN về legal/tax/provider chỉ được đóng bằng quyết định hoặc tài liệu bên có thẩm quyền.

