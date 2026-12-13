# AIRREST — Kế hoạch chi tiết theo yêu cầu nghiệp vụ

## 1. Mục tiêu tài liệu

Tài liệu này tổng hợp thành một kế hoạch nghiệp vụ thống nhất cho mô hình ưu đãi lưu trú khi chuyến bay chậm/hủy, quản lý công nợ, đối soát và chi trả giữa ba bên:

```text
SÂN BAY / ĐƠN VỊ CHI TRẢ
            │
            ▼
         AIRREST
            │
            ▼
        KHÁCH SẠN
```

Khách hàng là người sử dụng dịch vụ và có thể thanh toán phần tiền còn lại sau ưu đãi cho AIRREST hoặc trực tiếp tại khách sạn tùy phương thức thanh toán.

Tài liệu này là kế hoạch nghiệp vụ và yêu cầu hệ thống. Nó chưa phải tài liệu triển khai source code.

---

# 2. Nguyên tắc nghiệp vụ cốt lõi

## 2.1. Bản chất ưu đãi

Ưu đãi của sân bay/đơn vị chi trả là khoản **giảm số tiền khách phải trả cho phòng**.

Khách sạn vẫn được hưởng đầy đủ giá trị phòng hợp lệ theo cấu hình/hợp đồng.

Phần được giảm cho khách do sân bay/đơn vị chi trả chịu.

Ví dụ:

```text
Giá phòng                       500.000đ
Ưu đãi sân bay                  299.000đ
Khách phải trả                  201.000đ
Khách sạn được hưởng            500.000đ
Sân bay chịu                    299.000đ
```

## 2.2. Subsidy không vượt tiền phòng

Công thức:

```text
subsidy_used = MIN(mức ưu đãi hợp lệ, tiền phòng đủ điều kiện)
```

Ví dụ:

```text
Mức ưu đãi theo chính sách      299.000đ
Tiền phòng                      200.000đ

Khách phải trả                        0đ
Subsidy thực tế                 200.000đ
Sân bay phải chi                200.000đ
Phần 99.000đ còn lại không sử dụng
```

Không chuyển phần ưu đãi dư thành tiền mặt cho khách.

Không tự động dùng phần dư cho dịch vụ khác nếu không có chính sách riêng.

## 2.3. Tách công nợ và tiền thực tế

Hệ thống phải tách riêng:

- số tiền phải thu sân bay
- số tiền phải trả khách sạn
- tiền thực tế đã nhận
- tiền đang chờ xác nhận
- tiền đang giữ cho payout
- tiền đang chuyển
- tiền đủ điều kiện chi trả
- tiền đã chi trả thành công

Không được hiểu:

```text
AIRREST nợ khách sạn = AIRREST đang có đủ tiền để trả khách sạn
```

Hai khái niệm này phải độc lập.

---

# 3. Cấu hình chính sách ưu đãi phía sân bay

Sân bay/đơn vị chi trả cần có khu vực cấu hình chính sách riêng.

## 3.1. Thông tin tối thiểu của chính sách

- đơn vị chi trả
- sân bay/trạm áp dụng
- loại chuyến bay
- nội địa/quốc tế
- khoảng cách chuyến bay
- thời gian delay
- loại tình huống đủ điều kiện
- mức ưu đãi tối đa
- thời gian hiệu lực
- ngân sách nếu có
- điều kiện hành khách
- các trường hợp loại trừ
- chính sách payout cho khách sạn
- phiên bản chính sách
- trạng thái Draft/Active/Inactive/Expired

## 3.2. Chính sách phải có version

Khi booking đã áp dụng một chính sách, hệ thống phải lưu snapshot chính sách tại thời điểm áp dụng.

Nếu Admin sửa mức ưu đãi ngày hôm sau, booking cũ không được tự thay đổi.

Ví dụ:

```text
Ngày 01: subsidy = 299.000đ
Booking A xác nhận ngày 01

Ngày 02: Admin sửa subsidy = 200.000đ

Booking A vẫn giữ 299.000đ
Booking mới ngày 02 dùng 200.000đ
```

---

# 4. Luồng tìm kiếm chuyến bay và gợi ý quyền lợi

## 4.1. Khách tìm chuyến bay

Khách nhập hoặc chọn thông tin chuyến bay.

Hệ thống xác định:

- mã chuyến bay
- ngày bay
- sân bay đi/đến
- thời gian dự kiến
- thời gian delay
- trạng thái chuyến bay
- khoảng cách bay
- đơn vị chịu trách nhiệm nếu có dữ liệu

## 4.2. Tính quyền lợi

Hệ thống đối chiếu thông tin chuyến bay với chính sách sân bay.

Kết quả cần xác định:

```text
Khách có đủ điều kiện hay không
Mức ưu đãi dự kiến
Điều kiện áp dụng
Thời gian hiệu lực
Các quyền lợi liên quan
```

## 4.3. Modal thông tin chuyến bay

Sau khi xác định đủ điều kiện, giao diện hiển thị modal gồm:

- thông tin chuyến bay
- thời gian delay
- khoảng cách bay
- chính sách áp dụng
- mức ưu đãi tối đa
- lưu ý mức ưu đãi thực tế không vượt tiền phòng
- hướng dẫn cách áp dụng khi đặt phòng

Modal chỉ hiển thị quyền lợi dự kiến. Quyền lợi chính thức chỉ được lock sau khi verify hành khách ở bước booking.

---

# 5. Luồng áp dụng ưu đãi khi đặt phòng

## 5.1. Khu vực “Ưu đãi từ hãng bay/sân bay”

Trong trang booking bổ sung khu vực:

```text
ƯU ĐÃI TỪ HÃNG BAY / SÂN BAY
```

Khách nhập mã chuyến bay và danh sách người đăng ký ưu đãi.

## 5.2. Thông tin người lớn

Mỗi người lớn nhập:

- họ và tên
- CCCD/giấy tờ được chấp nhận
- mã chuyến bay
- tuổi hoặc ngày sinh theo thiết kế cuối
- giới tính

## 5.3. Thông tin trẻ em

Mỗi trẻ em nhập:

- họ và tên
- tuổi hoặc ngày sinh
- giới tính

Giấy tờ trẻ em áp dụng theo chính sách dữ liệu sau khi được chốt.

## 5.4. Nút “Áp dụng”

Khi khách bấm Áp dụng, hệ thống:

1. lấy dữ liệu chuyến bay
2. lấy dữ liệu hành khách do sân bay/đơn vị chi trả cung cấp
3. chuẩn hóa tên và thông tin định danh
4. kiểm tra từng hành khách
5. kiểm tra chính sách
6. kiểm tra quyền lợi chưa bị sử dụng
7. kiểm tra ngân sách nếu có
8. tính subsidy thực tế

## 5.5. Quy tắc all-or-nothing

Nếu toàn bộ người đăng ký đều hợp lệ thì áp dụng ưu đãi.

Nếu chỉ một người sai thông tin thì **không áp dụng ưu đãi cho cả yêu cầu đó**.

Hệ thống phải chỉ ra người/trường thông tin bị sai để khách sửa.

Ví dụ:

```text
Nguyễn Văn A        Hợp lệ
Trần Thị B          Hợp lệ
Nguyễn Văn C        Sai CCCD

Kết quả: Chưa áp dụng ưu đãi
Thông báo: Nguyễn Văn C có thông tin CCCD không khớp
```

Không hiển thị dữ liệu gốc nhạy cảm từ hệ thống sân bay.

## 5.6. Chống dùng quyền lợi hai lần

Một quyền lợi subsidy đã được consume thành công không được dùng lại cho booking khác nếu chính sách không cho phép.

Hai người cùng thao tác đồng thời cũng chỉ có một giao dịch được phép consume quyền lợi.

---

# 6. Cấu trúc tiền của booking

Mỗi booking phải lưu tách riêng tối thiểu:

```text
room_gross
eligible_room_amount
subsidy_award
subsidy_used
customer_room_payable
customer_total_payable
hotel_gross_receivable
customer_direct_collection
airport_receivable
hotel_payable
commission
fee
tax
refund_reserved
payout_in_process
payout_eligible
```

Không chỉ lưu một trường `total` duy nhất.

---

# 7. Luồng thanh toán khách online

Ví dụ:

```text
Tiền phòng                       500.000đ
Subsidy                          299.000đ
Khách thanh toán                 201.000đ
```

Luồng:

```mermaid
flowchart TD
    A[Booking 500.000] --> B[Subsidy 299.000]
    B --> C[Khách phải trả 201.000]
    C --> D[Khách thanh toán online AIRREST]
    D --> E[Payment confirmed]
    E --> F[Booking đủ điều kiện ghi nhận]
    F --> G[Hotel receivable 500.000]
    F --> H[Airport receivable 299.000]
    E --> I[Customer funding 201.000]
```

AIRREST phải biết:

```text
Đã nhận khách                 201.000đ
Sân bay còn nợ                299.000đ
AIRREST nợ khách sạn          500.000đ
```

---

# 8. Luồng khách thanh toán trực tiếp tại khách sạn

Ví dụ tương tự:

```text
Tiền phòng                       500.000đ
Subsidy                          299.000đ
Khách trả trực tiếp KS           201.000đ
```

Kết quả:

```text
Khách sạn được hưởng            500.000đ
Khách sạn đã tự thu              201.000đ
AIRREST còn phải trả KS          299.000đ
Sân bay nợ AIRREST               299.000đ
```

Luồng:

```mermaid
flowchart TD
    C[Khách hàng] -->|201.000| H[Khách sạn]
    P[Sân bay / Payer] -->|299.000| A[AIRREST]
    A -->|299.000| H
```

AIRREST không được ghi 201.000đ khách trả trực tiếp khách sạn thành tiền đã nhận của AIRREST.

---

# 9. Công nợ Sân bay → AIRREST

Mỗi booking subsidy hợp lệ tạo một khoản phải thu từ sân bay theo đúng `subsidy_used`.

Ví dụ:

```text
Booking A                299.000đ
Booking B                200.000đ
Booking C                299.000đ
--------------------------------
Sân bay phải trả         798.000đ
```

## 9.1. Trạng thái công nợ sân bay

Đề xuất:

```text
PROJECTED
RECOGNIZED
IN_STATEMENT
DISPUTED
LOCKED
PARTIALLY_FUNDED
FUNDED
ADJUSTED
SETTLED
```

## 9.2. Đối soát sân bay

Luồng:

```mermaid
flowchart TD
    A[Subsidy đã ghi nhận] --> B[Tạo bảng đối soát]
    B --> C[Gửi Sân bay/Payer]
    C --> D{Payer phản hồi}
    D -->|Đồng ý| E[LOCKED]
    D -->|Tranh chấp| F[DISPUTED]
    F --> G[Điều chỉnh / xử lý]
    G --> B
    E --> H[Chờ chuyển tiền]
    H --> I{Tiền thực tế về}
    I -->|Đủ| J[FUNDED]
    I -->|Một phần| K[PARTIALLY FUNDED]
    I -->|Chưa về| L[Giữ công nợ phải thu]
```

## 9.3. Thanh toán một phần

Nếu sân bay nợ 798.000đ nhưng mới chuyển 500.000đ:

```text
Phải thu                 798.000đ
Đã nhận                  500.000đ
Còn phải thu              298.000đ
```

Không được tự coi statement đã thanh toán đủ.

---

# 10. Công nợ AIRREST → Khách sạn

Hệ thống phải quản lý riêng công nợ từng khách sạn.

Ví dụ:

```text
Recognized payable              1.500.000đ
Đã trả                            500.000đ
Đang payout                       200.000đ
Đang hold                         100.000đ
Outstanding                     1.000.000đ
Eligible cho payout               700.000đ
```

`hold` không xóa công nợ.

`payout_in_process` không được đưa vào yêu cầu payout khác.

---

# 11. Khách sạn yêu cầu chi trả bất cứ lúc nào

Khách sạn được quyền gửi yêu cầu chi trả khi có `payout_eligible > 0`.

Trang tài chính khách sạn cần hiển thị:

- tổng doanh số booking
- tổng giá trị khách sạn được hưởng
- khách đã trả trực tiếp
- AIRREST phải trả
- đang chờ funding
- đang hold
- đang payout
- đã payout
- hiện có thể yêu cầu chi trả
- lịch sử yêu cầu chi trả
- lịch sử giao dịch

Nút:

```text
YÊU CẦU CHI TRẢ
```

không được cho yêu cầu vượt `payout_eligible`.

---

# 12. Lịch chi trả mặc định

Nếu khách sạn không chủ động gửi yêu cầu, hệ thống sử dụng chu kỳ định kỳ.

Yêu cầu ban đầu:

```text
Ngày mặc định: mùng 5 hàng tháng
```

Tuy nhiên Admin phải được cấu hình:

- ngày chạy chu kỳ
- số ngày phải xử lý chi trả
- số ngày nhắc trước
- timezone
- quy tắc ngày nghỉ/lễ nếu cần

Đến ngày cấu hình:

- nếu không có số dư phải trả thì không gửi thông báo chi trả
- nếu có số dư phải trả thì gửi thông báo
- nếu đã có yêu cầu payout đang mở thì không tạo yêu cầu trùng

Việc gửi thông báo không đồng nghĩa tự động chuyển tiền.

---

# 13. Ba chính sách chi trả khách sạn

Hệ thống phải hỗ trợ ba policy.

## 13.1. FULL_PAYOUT

AIRREST trả toàn bộ số đủ điều kiện nếu:

```text
confirmed funding + hạn mức AIRREST được phép ứng >= eligible amount
```

Ví dụ:

```text
AIRREST nợ hotel            500.000đ
Funding đã có               201.000đ
Hạn mức ứng                 299.000đ

Payout                      500.000đ
```

## 13.2. FUNDED_PAYOUT

Chỉ trả khi đã đủ toàn bộ funding.

Ví dụ:

```text
Outstanding                 500.000đ
Funding                     201.000đ

Payout                            0đ
```

Khi funding đủ 500.000đ thì mới payout 500.000đ.

## 13.3. PARTIAL_PAYOUT

Có bao nhiêu funding hợp lệ thì cho phép trả bấy nhiêu.

Ví dụ:

```text
Outstanding                 500.000đ
Funding                     201.000đ

Payout eligible             201.000đ
Còn outstanding             299.000đ
```

---

# 14. Luồng duyệt và gửi lệnh chi trả

Luồng chuẩn:

```mermaid
flowchart TD
    A[Khách sạn yêu cầu payout hoặc đến kỳ] --> B[AIRREST đối soát]
    B --> C{Đủ điều kiện?}
    C -->|Không| D[Giữ yêu cầu / trả lý do]
    C -->|Có| E[Tạo payout request]
    E --> F[Finance Maker xử lý]
    F --> G[Finance Checker phê duyệt]
    G --> H[Snapshot tài khoản thụ hưởng]
    H --> I[Tạo payout instruction]
    I --> J[Admin/Treasury gửi lệnh chi trả]
    J --> K[Ngân hàng xử lý]
    K --> L{Kết quả}
```

Không được cập nhật thành PAID ngay khi Admin bấm “Gửi lệnh”.

---

# 15. Xử lý kết quả ngân hàng

Đây là yêu cầu bắt buộc để tránh double payout.

## 15.1. SUCCESS

```mermaid
flowchart TD
    A[Ngân hàng xác nhận thành công] --> B[Ghi nhận SUCCEEDED / PAID]
    B --> C[Ghi giảm công nợ]
    C --> D[Ghi giao dịch ngân hàng]
    D --> E[Đối soát]
```

Chỉ sau khi có bằng chứng thành công mới ghi giảm công nợ đã trả.

## 15.2. FAILED xác nhận

```mermaid
flowchart TD
    A[Ngân hàng xác nhận thất bại] --> B[FAILED]
    B --> C[Giải phóng khoản payout đã giữ]
    C --> D[Cho phép tạo xử lý lại]
```

## 15.3. TIMEOUT / UNKNOWN

```mermaid
flowchart TD
    A[Timeout / mất response] --> B[UNKNOWN]
    B --> C[Giữ nguyên khoản payout]
    C --> D[Không gửi lệnh thứ hai]
    D --> E[Truy vấn ngân hàng / PSP]
    E --> F{Kết quả truy vấn}
    F -->|Đã chuyển| G[SUCCEEDED]
    F -->|Xác nhận thất bại| H[FAILED]
    F -->|Vẫn không rõ| B
```

Nguyên tắc:

> Timeout không có nghĩa là giao dịch thất bại.

Không retry mù.

---

# 16. Tài khoản ngân hàng khách sạn

Khách sạn có thể thay đổi tài khoản ngân hàng.

Yêu cầu kiểm soát:

- lưu version tài khoản ngân hàng
- lưu lịch sử thay đổi
- xác minh chủ tài khoản
- maker/checker với thay đổi nhạy cảm
- cảnh báo thay đổi gần thời điểm payout nếu cần
- payout instruction phải snapshot tài khoản tại thời điểm tạo lệnh

Nếu khách sạn đổi tài khoản sau khi payout instruction đã được tạo, lệnh cũ không được tự đổi sang tài khoản mới.

---

# 17. Refund và payout đồng thời

Nếu booking đang có refund/dispute có thể làm giảm số tiền khách sạn được nhận:

1. hệ thống tạo financial hold
2. giảm `payout_eligible`
3. payout đang chuẩn bị phải kiểm tra lại hold
4. payout worker phải revalidate trước khi gửi ngân hàng

Nếu payout đã ở `PROCESSING` hoặc `UNKNOWN`, refund không được giả định tiền chưa chuyển.

Phải chờ kết quả payout hoặc xử lý recovery sau đó.

---

# 18. Refund Waterfall

Hệ thống phải xác định nguồn tiền nào cần hoàn.

Các trường hợp:

- khách trả AIRREST online
- khách trả trực tiếp khách sạn
- sân bay đã funding
- sân bay chưa funding
- khách sạn chưa được payout
- khách sạn đã được payout
- AIRREST đã ứng tiền

Ví dụ khách đã trả AIRREST 201.000đ, subsidy 299.000đ và booking bị hủy đúng điều kiện refund:

- hoàn customer portion theo policy
- điều chỉnh/reverse payer receivable nếu phù hợp
- giảm/hold hotel payable nếu hotel chưa được trả
- nếu hotel đã được trả thì tạo recovery nếu contract yêu cầu

Không được tạo double refund.

---

# 19. Công nợ hai chiều

Mỗi đối tác có thể đồng thời:

```text
AIRREST nợ đối tác
và
đối tác nợ AIRREST
```

Ví dụ khách sạn:

```text
AIRREST phải trả hotel             5.000.000đ
Hotel phải hoàn lại AIRREST          500.000đ
```

Không tự động net còn 4.500.000đ nếu hợp đồng chưa cho phép.

Nếu cho phép bù trừ, phải có:

- instruction riêng
- reference các khoản được bù trừ
- người duyệt
- audit log

---

# 20. AIRREST ứng tiền cho khách sạn

Nếu sử dụng FULL_PAYOUT, AIRREST có thể ứng phần funding sân bay chưa về.

Phải có:

- hạn mức ứng theo payer
- hạn mức theo hotel nếu cần
- hạn mức tổng hệ thống
- số đã sử dụng
- số còn khả dụng
- aging khoản ứng
- thời gian quá hạn
- cảnh báo rủi ro
- stop rule khi đối tác nợ quá mức

Nếu sân bay từ chối subsidy sau khi AIRREST đã ứng tiền:

```text
Không xóa nghĩa vụ hotel nếu booking/hotel obligation đã hợp lệ
```

Phải chuyển thành khoản cần thu hồi/risk exposure theo hợp đồng.

---

# 21. Đối soát tài chính nhiều tầng

Hệ thống cần tối thiểu các tầng:

## 21.1. Customer payment reconciliation

```text
Booking/payment intent
↕
PSP/bank transaction
↕
Bank statement
```

## 21.2. Payer reconciliation

```text
Subsidy obligations
↕
Payer statement
↕
Payer payment
↕
Bank statement
```

## 21.3. Hotel payout reconciliation

```text
Hotel payable
↕
Payout request
↕
Payout instruction
↕
Bank outgoing transaction
```

## 21.4. Accounting reconciliation

```text
Business event
↕
Financial journal
↕
Bank/PSP
↕
Settlement report
```

---

# 22. Trạng thái payout đề xuất

```text
REQUESTED
IN_RECONCILIATION
DISPUTED
APPROVED
PAYMENT_PENDING
PROCESSING
UNKNOWN
FAILED
PAID
REJECTED
```

Luồng chính:

```mermaid
stateDiagram-v2
    [*] --> REQUESTED
    REQUESTED --> IN_RECONCILIATION
    IN_RECONCILIATION --> APPROVED
    IN_RECONCILIATION --> DISPUTED
    IN_RECONCILIATION --> REJECTED
    DISPUTED --> IN_RECONCILIATION
    APPROVED --> PAYMENT_PENDING
    PAYMENT_PENDING --> PROCESSING
    PROCESSING --> PAID
    PROCESSING --> FAILED
    PROCESSING --> UNKNOWN
    UNKNOWN --> PAID
    UNKNOWN --> FAILED
```

---

# 23. Báo cáo dành cho khách sạn

Khách sạn cần các báo cáo:

## 23.1. Doanh số booking

- số booking
- room gross
- subsidy
- phần khách trả
- booking completed/cancelled/refunded

## 23.2. Doanh thu/giá trị được hưởng

- tổng giá trị phòng đủ điều kiện
- khách thu trực tiếp
- AIRREST phải trả
- commission/phí nếu có
- adjustment

## 23.3. Công nợ

- opening balance
- phát sinh tăng
- phát sinh giảm
- payout success
- hold
- recovery
- closing balance

## 23.4. Payout

- payout eligible
- requested
- approved
- processing
- unknown
- paid
- failed
- payment reference

---

# 24. Báo cáo dành cho sân bay/Payer

Sân bay cần xem:

- tổng booking được hưởng subsidy
- tổng số hành khách được hỗ trợ
- tổng subsidy award
- subsidy used thực tế
- unused subsidy
- công nợ phát sinh
- statement theo kỳ
- disputed amount
- đã funding
- còn phải trả
- aging công nợ
- budget limit
- budget reserved
- budget consumed
- budget remaining
- báo cáo theo chuyến bay
- báo cáo theo sân bay/trạm
- báo cáo theo khoảng thời gian

---

# 25. Báo cáo dành cho AIRREST Admin/Finance

Admin cần dashboard tổng thể.

## 25.1. Accounts Receivable

- sân bay nào đang nợ
- tổng phải thu
- đã thu
- overdue
- aging
- disputed
- bad debt/risk exposure

## 25.2. Accounts Payable

- AIRREST nợ khách sạn nào
- recognized payable
- payout eligible
- payout hold
- payout in process
- payout unknown
- paid

## 25.3. Cash/Treasury

- tiền thực nhận
- tiền đang clearing
- tiền đã reserve cho payout
- tiền đang chuyển
- advance exposure
- available liquidity

## 25.4. Revenue/Commission

- gross booking volume
- commission
- service fee
- fee PSP/bank
- refund
- adjustment
- net operational margin

Phải phân biệt rõ báo cáo vận hành và báo cáo kế toán.

---

# 26. Báo cáo doanh thu và doanh số

Các khái niệm không được trộn:

```text
GMV / Booking Sales
Hotel Gross Receivable
AIRREST Revenue
Payer Subsidy Expense/Funding
Customer Payment
Cash Received
Accounts Receivable
Accounts Payable
Payout
Refund
```

Ví dụ booking 500.000đ không đồng nghĩa AIRREST có doanh thu 500.000đ.

Revenue AIRREST phụ thuộc mô hình commission/service fee và kết luận kế toán/pháp lý.

---

# 27. Quy trình kế toán/subledger

Hệ thống Finance phải ghi nhận event theo hướng double-entry subledger.

Tối thiểu có các nhóm tài khoản nội bộ:

- Bank Cash
- Customer Funds Held
- Payer Subsidy Receivable
- Hotel Payable
- Customer Refund Payable
- Partner Recovery Receivable
- Payout In Transit
- Commission
- Service Fee
- PSP/Bank Fee

Mỗi journal phải cân bằng Debit = Credit.

Journal đã post không sửa trực tiếp.

Sai sót được xử lý bằng adjustment/reversal.

---

# 28. Khóa sổ

Settlement LOCKED và accounting period CLOSED là hai khái niệm khác nhau.

Khi đóng kỳ cần:

- hoàn tất journal
- đối soát ngân hàng
- kiểm tra payout UNKNOWN
- kiểm tra refund UNKNOWN
- kiểm tra payer receivable
- kiểm tra hotel payable
- kiểm tra subsidy budget
- kiểm tra exception trọng yếu

Sau khi CLOSED không sửa giao dịch cũ trực tiếp.

Nếu phải mở lại kỳ cần maker/checker và lý do.

---

# 29. Quyền và phân vai

Tối thiểu cần:

## AIRREST

- Finance Maker
- Finance Checker
- Treasury
- Accountant
- Auditor
- System Admin

## Hotel

- Hotel Finance
- Hotel Owner/Manager

## Payer

- Payer Finance
- Payer Operator

Các thao tác nhạy cảm không nên để một người tự tạo và tự duyệt.

---

# 30. Audit log

Mọi thao tác tài chính quan trọng phải lưu:

- ai thao tác
- lúc nào
- dữ liệu trước
- dữ liệu sau
- lý do
- request id
- entity bị ảnh hưởng
- amount
- reference ngoài hệ thống

Đặc biệt:

- thay đổi bank account
- approve payout
- mark manual paid/refunded
- adjustment
- dispute resolution
- write-off
- reopen period

---

# 31. Notification

Các thông báo cần có:

- subsidy apply thành công/thất bại
- booking đủ điều kiện subsidy
- payer statement mới
- payer statement disputed
- funding received
- hotel có số dư payout eligible
- đến ngày settlement định kỳ
- payout requested
- payout approved
- payout failed
- payout unknown cần xử lý
- payout success
- refund pending/success/failed
- bank account changed
- aging/overdue

Notification phải chống gửi trùng.

---

# 32. Các tình huống ngoại lệ bắt buộc xử lý

Hệ thống phải có kịch bản cho:

1. khách chuyển thiếu tiền
2. khách chuyển thừa tiền
3. khách chuyển tiền sau khi booking hết hạn
4. duplicate payment
5. duplicate webhook
6. webhook đến sai thứ tự
7. entitlement dùng hai lần
8. policy subsidy thay đổi
9. giá phòng thay đổi
10. bank account khách sạn thay đổi
11. payout timeout
12. payout UNKNOWN
13. refund và payout đồng thời
14. hotel gian lận xác nhận booking
15. hotel ngừng hợp tác còn công nợ
16. payer từ chối subsidy sau khi AIRREST ứng tiền
17. bad debt
18. số dư đầu kỳ khi migration
19. booking kéo dài qua kỳ kế toán
20. nhiều legal entity
21. hợp đồng chấm dứt khi còn công nợ
22. payout trùng
23. refund trùng
24. bank statement unmatched
25. payout amount mismatch

---

# 33. Các màn hình cần có

## 33.1. Passenger

- Flight Search
- Flight Benefit Modal
- Booking
- Airline/Airport Subsidy Application
- Traveler Verification Result
- Payment
- Booking Financial Summary

## 33.2. Payer/Airport

- Subsidy Policy Management
- Budget Management
- Flight/Passenger Data
- Subsidy Usage
- Statements
- Disputes
- Funding History
- AR Summary

## 33.3. Hotel

- Finance Dashboard
- Revenue/Sales
- Receivable Summary
- Payout Eligible
- Payout Request
- Payout History
- Bank Account Management
- Settlement Detail

## 33.4. AIRREST Admin/Finance

- Finance Dashboard
- AR by Payer
- AP by Hotel
- Settlement Management
- Payout Queue
- Payout Approval
- Bank Transaction/Reconciliation
- Refund Queue
- Dispute Queue
- Advance Exposure
- Aging
- Financial Reports
- Accounting Journal
- Period Close
- Exception Queue

---

# 34. Dữ liệu tối thiểu cần truy vết từ một booking

Từ một booking phải truy được toàn bộ chuỗi:

```text
Booking
↓
Flight
↓
Passengers
↓
Subsidy Policy Snapshot
↓
Subsidy Entitlement
↓
Customer Payment / Direct Collection
↓
Payer Receivable
↓
Hotel Payable
↓
Settlement
↓
Payout Request
↓
Payout Instruction
↓
Bank Transaction
↓
Reconciliation
↓
Financial Journal
```

---

# 35. Kế hoạch triển khai nghiệp vụ theo phase

## Phase 1 — Foundation

- legal entity
- contract/version
- finance permission
- bank account version
- finance audit

## Phase 2 — Subsidy

- policy
- budget
- flight/passenger verification
- entitlement
- all-or-nothing validation
- anti-double-use
- policy snapshot

## Phase 3 — Booking Finance

- split customer/subsidy
- online payment
- cash at hotel
- booking finance snapshot
- projected/recognized obligation

## Phase 4 — AR/AP

- payer receivable
- hotel payable
- direct collection offset
- partner two-way debt
- aging

## Phase 5 — Settlement

- payer statements
- hotel settlement
- dispute
- adjustment
- scheduled cycle
- notifications

## Phase 6 — Payout

- request payout anytime
- FULL/FUNDED/PARTIAL
- maker/checker
- beneficiary snapshot
- payout instruction
- SUCCESS/FAILED/UNKNOWN
- query-before-retry

## Phase 7 — Refund & Risk

- refund waterfall
- refund/payout race protection
- recovery
- advance limit
- bad debt
- offboarding

## Phase 8 — Reconciliation

- incoming payment
- payer funding
- payout
- refund
- bank statement
- unmatched transaction

## Phase 9 — Accounting & Reporting

- double-entry subledger
- financial event matrix
- close period
- GL export
- revenue/sales/AR/AP/treasury reports

## Phase 10 — Migration & Acceptance

- opening balances
- legacy settlement migration
- reconciliation baseline
- security test
- concurrency test
- financial invariant test
- UAT

---

# 36. Tiêu chí nghiệm thu nghiệp vụ

Hệ thống chỉ được coi là đáp ứng yêu cầu khi tối thiểu đạt các điều kiện sau:

## Subsidy

- tính đúng subsidy cap
- all-or-nothing verification đúng
- không double-use entitlement
- snapshot policy không bị thay đổi hồi tố

## Booking

- online và cash-at-hotel tính đúng
- hotel gross receivable đúng
- payer receivable đúng
- customer payable đúng

## Công nợ

- tách AR/AP
- không nhầm outstanding với payout eligible
- hỗ trợ công nợ hai chiều

## Settlement

- statement tái tạo idempotent
- dispute và adjustment có audit
- không mất lịch sử kỳ đã khóa

## Payout

- request anytime
- scheduled fallback
- FULL/FUNDED/PARTIAL đúng
- không double payout
- UNKNOWN không retry mù
- bank account snapshot đúng

## Refund

- không double refund
- refund và payout không double-spend cùng obligation

## Accounting

- journal cân bằng
- posted journal immutable
- close period chặn backdated mutation

## Reports

- payer report đúng
- hotel report đúng
- AIRREST AR/AP/treasury report đúng
- operational report và accounting report tách biệt

## Security

- hotel không xem được hotel khác
- payer không xem được payer khác
- maker không tự approve sensitive transaction của chính mình

---

# 37. Các quyết định còn cần chốt trước production

Các mục này chưa nên hard-code trước khi owner/chuyên gia xác nhận:

- AIRREST là principal hay agent
- mô hình pháp lý nhận/giữ/phân phối tiền
- thời điểm chính thức recognize hotel payable
- thời điểm recognize payer receivable
- invoice/tax responsibility
- phí ngân hàng/PSP bên nào chịu
- hạn mức AIRREST advance
- điều kiện netting hai chiều
- threshold maker/checker
- payout cycle day production
- payout due days
- dispute SLA
- recognition booking kéo dài qua kỳ
- provider idempotency/status-query contract

---

# 38. Mô hình tổng thể cuối cùng

```mermaid
flowchart TD
    F[Chuyến bay Delay/Hủy] --> P[Policy Sân bay]
    P --> V[Verify hành khách]
    V --> S[Subsidy Entitlement]
    S --> B[Booking]

    B --> CP[Customer Portion]
    B --> SP[Subsidy Portion]

    CP -->|Online| AR[AIRREST]
    CP -->|Direct| H[Khách sạn]

    SP --> PR[Payer Receivable]
    PR --> PF[Payer Funding]
    PF --> AR

    B --> HP[Hotel Payable]
    H -->|Direct Collection Offset| HP

    HP --> PE[Payout Eligible]
    PE --> RQ[Payout Request]
    RQ --> RC[Reconciliation]
    RC --> AP[Approval]
    AP --> PI[Payout Instruction]
    PI --> BK[Ngân hàng]

    BK --> OK[SUCCESS]
    BK --> FL[FAILED]
    BK --> UN[UNKNOWN]

    OK --> PD[PAID / Giảm công nợ]
    FL --> RL[Release Reservation]
    UN --> Q[Query Bank Status]
    Q --> OK
    Q --> FL
    Q --> UN
```

## Nguyên tắc cuối

```text
SÂN BAY chịu subsidy
AIRREST quản lý công nợ và dòng tiền
KHÁCH SẠN được hưởng đúng số tiền hợp lệ
KHÁCH chỉ trả phần còn lại
```

Mọi lần chuyển tiền phải có đủ cơ chế:

```text
SUCCESS → ghi giảm công nợ
FAILED → giải phóng khoản giữ
UNKNOWN → giữ nguyên + truy vấn trạng thái, chưa chuyển lại
```

Đây là nguyên tắc tài chính trọng yếu để tránh double payout và bảo đảm toàn bộ dòng tiền có thể truy vết.

