# Tài khoản thử Airrest theo actor

## Tài khoản đang hoạt động — kiểm tra trực tiếp 12/12/2026

Đã truy vấn **chỉ đọc** PostgreSQL mà container `api` hiện kết nối qua `backend/.env`. Cơ sở dữ liệu đang có **112 tài khoản `ACTIVE`**, bao gồm **83 tài khoản thuộc bộ `seedAccounts.ts`** và **29 tài khoản khác**. Đây là số liệu hiện trạng, không phải kết quả chạy lại seed hay xóa tài khoản. Trang đăng nhập: [Airrest](https://airrest.dpdns.org/dang-nhap).

**Lưu ý mật khẩu:** Mật khẩu chung từng ghi trong phiên bản tài liệu ngày 09/12/2026 **không khớp với hash của cả 83/83 tài khoản thuộc `seedAccounts.ts`** khi kiểm tra ngày 12/12/2026. Đã gỡ mật khẩu cũ khỏi tài liệu để tránh thử sai. **Mật khẩu hiện dùng cho nhóm 83 tài khoản chưa được xác minh.** Không chạy seed để tự ý thay đổi mật khẩu vì các nhánh `ON CONFLICT` không đồng loạt cập nhật `password_hash`. Khách (PASSENGER) đăng nhập bằng **username**. Quản trị, khách sạn, tài xế và đơn vị chi trả đăng nhập bằng **email** ở tab **Nhân sự**.

| Loại tài khoản | `ACTIVE` trong DB | Thuộc bộ 83 tài khoản `seedAccounts.ts` | Ngoài bộ 83 | Ví dụ tên đăng nhập (mật khẩu của bộ 83 chưa xác minh) |
|---|---:|---:|---:|---|
| ADMIN | 17 | 12 | 5 | `sysadmin1@airrest.mo` |
| HOTEL | 47 | 32 | 15 | `chu.han01@khachsan.mo` |
| DRIVER | 16 | 16 | 0 | `taixe.han01.1@airrest.vn` |
| PAYER | 13 | 13 | 0 | `dv.vna@chitra.mo` |
| PASSENGER | 19 | 10 | 9 | `khach01` |
| **Tổng cộng** | **112** | **83** | **29** | |

Các số liệu liên quan ghi nhận cùng thời điểm: **60 khách sạn**, **34 liên kết `account_hotels`**, **16 hồ sơ `hotel_drivers`** và **20 doanh nghiệp**. Việc có 60 khách sạn không có nghĩa mỗi khách sạn đều có tài khoản quản lý mẫu riêng. Chưa xác minh đăng nhập HTTP 200 cho từng vai trò qua tên miền công khai.

Nguồn tài khoản mẫu chính là [`backend/database/scripts/seedAccounts.ts`](backend/database/scripts/seedAccounts.ts), ngoài ra còn có [`seed.ts`](backend/database/scripts/seed.ts), [`seedCatalog.ts`](backend/database/scripts/seedCatalog.ts) và [`seedFleet.ts`](backend/database/scripts/seedFleet.ts). Mật khẩu khi tạo mới lấy từ `SEED_PASSWORD`; hiện trạng mật khẩu phải xác minh trên từng nhóm tài khoản vì script sử dụng các nhánh `ON CONFLICT` khác nhau.

Tài khoản và mật khẩu mẫu chỉ dành cho môi trường thử nghiệm. Vì website có tên miền công khai, cần đổi hoặc vô hiệu hóa các tài khoản demo trước khi sử dụng dữ liệu thật. Không công khai tệp này qua website hoặc tài liệu triển khai công cộng.

Từ migration 033, nhân viên khách sạn có bảng liên kết `account_hotels` (một nhân viên có thể làm nhiều khách sạn, mỗi nơi một vai trò). Các nhóm tài khoản đã được seed nằm ở các bảng chi tiết bên dưới.

## Tài khoản bổ sung từ `db:seed` — trạng thái kiểm tra 12/12/2026

Đã xác minh **13 tài khoản bổ sung đang `ACTIVE`** và mật khẩu của chúng khớp với giá trị seed mặc định hoặc mật khẩu khách demo. Khi kiểm tra, biến `SEED_PASSWORD` trong container `api` đang dùng **giá trị mặc định** `ChangeMe123!`. Riêng `nguoidung` dùng `Demo@2026`. Ngoài 13 tài khoản này, DB còn **8 tài khoản HOTEL dạng `nv.e2e.*`** và **8 tài khoản PASSENGER khác** chưa có mật khẩu thử được xác nhận, nên không đưa vào danh sách đăng nhập mẫu.

| Actor | Tài khoản đã xác minh tồn tại | Mật khẩu đã đối chiếu hash | Ghi chú |
|---|---|---|---|
| ADMIN (SYSADMIN) | `admin@demo.airrest.vn` | `ChangeMe123!` | admin demo |
| ADMIN | `quantri@airrest.mo` (SYSADMIN), `vanhanh@airrest.mo` (OPS), `hotro@airrest.mo` (SUPPORT), `taichinh@airrest.mo` (FINANCE) | `ChangeMe123!` | từ `seedCatalog` |
| HOTEL (lễ tân) | `letan@demo.airrest.vn` | `ChangeMe123!` | gắn với `HAN-01`, có Tầng 1 + phòng 101–103 theo `seed.ts` |
| HOTEL (chủ/quản lý) | `ql.han01@khachsan.mo`, `ql.sgn01@khachsan.mo`, `ql.dad01@khachsan.mo`, `ql.cxr01@khachsan.mo`, `ql.pqc01@khachsan.mo` | `ChangeMe123!` | các cơ sở tương ứng |
| HOTEL (nhân viên) | `nv.han01@khachsan.mo` | `ChangeMe123!` | nhân viên HAN-01 (vai trò frontdesk) |
| PASSENGER | `nguoidung` | `Demo@2026` | khách mẫu; script `seed.ts` tạo yêu thích HAN-01, SGN-01 nếu chưa có |

**Chưa tồn tại trong lần kiểm tra:** `ql.han03@khachsan.mo` (tài khoản chủ khách sạn không xe từ `db:seed:fleet`). Không sử dụng tài khoản này để thử luồng hết xe cho đến khi được tạo và xác minh.

Mã giảm giá mẫu (khách xem ở `/tai-khoan`): `WELCOME50` (giảm 50.000đ, đơn từ 300.000đ), `AIR10` (giảm 10%).

## Khách (PASSENGER)

| Username | Họ tên |
|---|---|
| `khach01` | Khách thử 1 |
| `khach02` | Khách thử 2 |
| `khach03` | Khách thử 3 |
| `khach04` | Khách thử 4 |
| `khach05` | Khách thử 5 |
| `khach06` | Khách thử 6 |
| `khach07` | Khách thử 7 |
| `khach08` | Khách thử 8 |
| `khach09` | Khách thử 9 |
| `khach10` | Khách thử 10 |

## Quản trị Airrest (ADMIN)

### SYSADMIN

| Email | Họ tên |
|---|---|
| `sysadmin1@airrest.mo` | Quản trị hệ thống 1 |
| `sysadmin2@airrest.mo` | Quản trị hệ thống 2 |
| `sysadmin3@airrest.mo` | Quản trị hệ thống 3 |

### OPS

| Email | Họ tên |
|---|---|
| `ops1@airrest.mo` | Điều phối xe 1 |
| `ops2@airrest.mo` | Điều phối xe 2 |
| `ops3@airrest.mo` | Điều phối xe 3 |

### SUPPORT

| Email | Họ tên |
|---|---|
| `support1@airrest.mo` | CSKH 1 |
| `support2@airrest.mo` | CSKH 2 |
| `support3@airrest.mo` | CSKH 3 |

### FINANCE

| Email | Họ tên |
|---|---|
| `finance1@airrest.mo` | Kế toán 1 |
| `finance2@airrest.mo` | Kế toán 2 |
| `finance3@airrest.mo` | Kế toán 3 |

## Khách sạn (HOTEL): nhóm theo khách sạn

Các tài khoản `chu.*` là **chủ doanh nghiệp** của sân bay tương ứng (HAN/SGN/DAD/CXR/PQC/HPH): đăng nhập thấy ô chọn khách sạn ở header với mọi khách sạn của doanh nghiệp đó, và thêm nhân viên được vào nhiều khách sạn. Các tài khoản `letan/dondua/phong` chỉ làm ở khách sạn của mình (có thể được chủ gán thêm khách sạn khác).

### Sao Mai Airport Hotel (HAN-01)

| Email | Họ tên | Vai trò |
|---|---|---|
| `chu.han01@khachsan.mo` | Chủ HAN-01 | hotel_owner (chủ khách sạn) |
| `letan.han01@khachsan.mo` | Lễ tân HAN-01 | reception (Lễ tân) |
| `dondua.han01@khachsan.mo` | NV đưa đón HAN-01 | frontdesk (NV đưa đón) |
| `phong.han01@khachsan.mo` | Quản lý phòng HAN-01 | room_manager (Quản lý phòng) |

### Trăng Non Stay (HAN-02)

| Email | Họ tên | Vai trò |
|---|---|---|
| `chu.han02@khachsan.mo` | Chủ HAN-02 | hotel_owner (chủ khách sạn) |
| `letan.han02@khachsan.mo` | Lễ tân HAN-02 | reception (Lễ tân) |
| `dondua.han02@khachsan.mo` | NV đưa đón HAN-02 | frontdesk (NV đưa đón) |
| `phong.han02@khachsan.mo` | Quản lý phòng HAN-02 | room_manager (Quản lý phòng) |

### Ánh Dương Airport Stay (SGN-01)

| Email | Họ tên | Vai trò |
|---|---|---|
| `chu.sgn01@khachsan.mo` | Chủ SGN-01 | hotel_owner (chủ khách sạn) |
| `letan.sgn01@khachsan.mo` | Lễ tân SGN-01 | reception (Lễ tân) |
| `dondua.sgn01@khachsan.mo` | NV đưa đón SGN-01 | frontdesk (NV đưa đón) |
| `phong.sgn01@khachsan.mo` | Quản lý phòng SGN-01 | room_manager (Quản lý phòng) |

### Dừa Xiêm Hotel (SGN-02)

| Email | Họ tên | Vai trò |
|---|---|---|
| `chu.sgn02@khachsan.mo` | Chủ SGN-02 | hotel_owner (chủ khách sạn) |
| `letan.sgn02@khachsan.mo` | Lễ tân SGN-02 | reception (Lễ tân) |
| `dondua.sgn02@khachsan.mo` | NV đưa đón SGN-02 | frontdesk (NV đưa đón) |
| `phong.sgn02@khachsan.mo` | Quản lý phòng SGN-02 | room_manager (Quản lý phòng) |

### Đà Nẵng Airport Hotel (DAD-01)

| Email | Họ tên | Vai trò |
|---|---|---|
| `chu.dad01@khachsan.mo` | Chủ DAD-01 | hotel_owner (chủ khách sạn) |
| `letan.dad01@khachsan.mo` | Lễ tân DAD-01 | reception (Lễ tân) |
| `dondua.dad01@khachsan.mo` | NV đưa đón DAD-01 | frontdesk (NV đưa đón) |
| `phong.dad01@khachsan.mo` | Quản lý phòng DAD-01 | room_manager (Quản lý phòng) |

### Cam Ranh Airport Hotel (CXR-01)

| Email | Họ tên | Vai trò |
|---|---|---|
| `chu.cxr01@khachsan.mo` | Chủ CXR-01 | hotel_owner (chủ khách sạn) |
| `letan.cxr01@khachsan.mo` | Lễ tân CXR-01 | reception (Lễ tân) |
| `dondua.cxr01@khachsan.mo` | NV đưa đón CXR-01 | frontdesk (NV đưa đón) |
| `phong.cxr01@khachsan.mo` | Quản lý phòng CXR-01 | room_manager (Quản lý phòng) |

### Phú Quốc Airport Hotel (PQC-01)

| Email | Họ tên | Vai trò |
|---|---|---|
| `chu.pqc01@khachsan.mo` | Chủ PQC-01 | hotel_owner (chủ khách sạn) |
| `letan.pqc01@khachsan.mo` | Lễ tân PQC-01 | reception (Lễ tân) |
| `dondua.pqc01@khachsan.mo` | NV đưa đón PQC-01 | frontdesk (NV đưa đón) |
| `phong.pqc01@khachsan.mo` | Quản lý phòng PQC-01 | room_manager (Quản lý phòng) |

### Cát Bi Airport Hotel (HPH-01)

| Email | Họ tên | Vai trò |
|---|---|---|
| `chu.hph01@khachsan.mo` | Chủ HPH-01 | hotel_owner (chủ khách sạn) |
| `letan.hph01@khachsan.mo` | Lễ tân HPH-01 | reception (Lễ tân) |
| `dondua.hph01@khachsan.mo` | NV đưa đón HPH-01 | frontdesk (NV đưa đón) |
| `phong.hph01@khachsan.mo` | Quản lý phòng HPH-01 | room_manager (Quản lý phòng) |

## Tài xế khách sạn (DRIVER): nhóm theo khách sạn

### Sao Mai Airport Hotel (HAN-01)

| Email | Họ tên | Vai trò |
|---|---|---|
| `taixe.han01.1@airrest.vn` | Tài xế HAN-01 1 | hotel_driver (tài xế) |
| `taixe.han01.2@airrest.vn` | Tài xế HAN-01 2 | hotel_driver (tài xế) |

### Trăng Non Stay (HAN-02)

| Email | Họ tên | Vai trò |
|---|---|---|
| `taixe.han02.1@airrest.vn` | Tài xế HAN-02 1 | hotel_driver (tài xế) |
| `taixe.han02.2@airrest.vn` | Tài xế HAN-02 2 | hotel_driver (tài xế) |

### Ánh Dương Airport Stay (SGN-01)

| Email | Họ tên | Vai trò |
|---|---|---|
| `taixe.sgn01.1@airrest.vn` | Tài xế SGN-01 1 | hotel_driver (tài xế) |
| `taixe.sgn01.2@airrest.vn` | Tài xế SGN-01 2 | hotel_driver (tài xế) |

### Dừa Xiêm Hotel (SGN-02)

| Email | Họ tên | Vai trò |
|---|---|---|
| `taixe.sgn02.1@airrest.vn` | Tài xế SGN-02 1 | hotel_driver (tài xế) |
| `taixe.sgn02.2@airrest.vn` | Tài xế SGN-02 2 | hotel_driver (tài xế) |

### Đà Nẵng Airport Hotel (DAD-01)

| Email | Họ tên | Vai trò |
|---|---|---|
| `taixe.dad01.1@airrest.vn` | Tài xế DAD-01 1 | hotel_driver (tài xế) |
| `taixe.dad01.2@airrest.vn` | Tài xế DAD-01 2 | hotel_driver (tài xế) |

### Cam Ranh Airport Hotel (CXR-01)

| Email | Họ tên | Vai trò |
|---|---|---|
| `taixe.cxr01.1@airrest.vn` | Tài xế CXR-01 1 | hotel_driver (tài xế) |
| `taixe.cxr01.2@airrest.vn` | Tài xế CXR-01 2 | hotel_driver (tài xế) |

### Phú Quốc Airport Hotel (PQC-01)

| Email | Họ tên | Vai trò |
|---|---|---|
| `taixe.pqc01.1@airrest.vn` | Tài xế PQC-01 1 | hotel_driver (tài xế) |
| `taixe.pqc01.2@airrest.vn` | Tài xế PQC-01 2 | hotel_driver (tài xế) |

### Cát Bi Airport Hotel (HPH-01)

| Email | Họ tên | Vai trò |
|---|---|---|
| `taixe.hph01.1@airrest.vn` | Tài xế HPH-01 1 | hotel_driver (tài xế) |
| `taixe.hph01.2@airrest.vn` | Tài xế HPH-01 2 | hotel_driver (tài xế) |

## Đơn vị chi trả (PAYER): nhóm theo đơn vị/trạm

### Vietnam Airlines (thử), mọi trạm

| Email | Họ tên | Vai trò |
|---|---|---|
| `dv.vna@chitra.mo` | Quản lý VNA (cấp đơn vị) | payer_staff |

### Vietnam Airlines (thử), Trạm Nội Bài (HAN)

| Email | Họ tên | Vai trò |
|---|---|---|
| `nv1.vna.han@chitra.mo` | NV VNA HAN 1 | payer_staff |
| `nv2.vna.han@chitra.mo` | NV VNA HAN 2 | payer_staff |

### Vietnam Airlines (thử), Trạm Tân Sơn Nhất (SGN)

| Email | Họ tên | Vai trò |
|---|---|---|
| `nv1.vna.sgn@chitra.mo` | NV VNA SGN 1 | payer_staff |
| `nv2.vna.sgn@chitra.mo` | NV VNA SGN 2 | payer_staff |

### Vietjet Air (thử), mọi trạm

| Email | Họ tên | Vai trò |
|---|---|---|
| `dv.vj@chitra.mo` | Quản lý VJ (cấp đơn vị) | payer_staff |

### Vietjet Air (thử), Trạm Nội Bài (HAN)

| Email | Họ tên | Vai trò |
|---|---|---|
| `nv1.vj.han@chitra.mo` | NV VJ HAN 1 | payer_staff |
| `nv2.vj.han@chitra.mo` | NV VJ HAN 2 | payer_staff |

### Vietjet Air (thử), Trạm Đà Nẵng (DAD)

| Email | Họ tên | Vai trò |
|---|---|---|
| `nv1.vj.dad@chitra.mo` | NV VJ DAD 1 | payer_staff |
| `nv2.vj.dad@chitra.mo` | NV VJ DAD 2 | payer_staff |

### SAGS Mặt đất (thử), mọi trạm

| Email | Họ tên | Vai trò |
|---|---|---|
| `dv.sags@chitra.mo` | Quản lý SAGS (cấp đơn vị) | payer_staff |

### SAGS Mặt đất (thử), Trạm Tân Sơn Nhất (SGN)

| Email | Họ tên | Vai trò |
|---|---|---|
| `nv1.sags.sgn@chitra.mo` | NV SAGS SGN 1 | payer_staff |
| `nv2.sags.sgn@chitra.mo` | NV SAGS SGN 2 | payer_staff |

## Doanh nghiệp (seed sẵn)

DB hiện có **20 doanh nghiệp** tại thời điểm kiểm tra. Script `db:seed`/`seedCatalog` quản lý doanh nghiệp theo sân bay (mã `BIZ-<IATA>`, ví dụ `BIZ-HAN` "Công ty TNHH Khách sạn Hà Nội (mô phỏng)", MST `0301345601`; `BIZ-SGN` MST `0302345602`; các sân bay khác theo quy luật `03NN345(600+NN)`; email liên hệ `lienhe.<iata>@doanhnghiep.mo`). Khách sạn mã `<IATA>-*` được gắn theo doanh nghiệp tương ứng khi seed/backfill; tài khoản chủ (`chu.*`, `ql.*`) thuộc doanh nghiệp được phân quyền. Doanh nghiệp seed chưa có tài khoản "chủ doanh nghiệp" riêng: dùng tài khoản `chu.*` hoặc `ql.*` đã được gán quyền.

Muốn thử luồng đăng ký → duyệt từ đầu (doanh nghiệp mới): Đăng nhập > tab "Nhân sự" > "Đăng ký doanh nghiệp" (mật khẩu ≥ 12 ký tự, tự đặt); đăng nhập `admin@demo.airrest.vn` > Quản trị > Doanh nghiệp > Duyệt; chủ đăng nhập bằng email vừa đăng ký > "Khách sạn của tôi" > Tạo khách sạn > Gửi hồ sơ; admin duyệt từng khách sạn ở tab Khách sạn. Thử trên PostgreSQL Docker cục bộ, không dùng DB dùng chung.

## Nhân viên làm nhiều khách sạn

Không nằm trong seed (mỗi lần thử tạo mới): đăng nhập `ql.han01@khachsan.mo` > Nhân viên > Thêm nhân viên > tích thêm khách sạn khác (mỗi khách sạn một ô chọn vai trò) > lưu, ghi lại mật khẩu tạm (hiện một lần). Nhân viên đó đăng nhập sẽ có ô chuyển khách sạn ở header; quyền theo vai trò của khách sạn đang chọn. Có sẵn bài E2E `tests/staff-multi-hotel.e2e.ts` (chạy bằng `APP_URL=... npx e2e run tests/staff-multi-hotel.e2e.ts` trên stack cục bộ).

## Nhân viên thử do chủ khách sạn tạo (cổng Khách sạn › Nhân sự)

Không nằm trong seed: đăng nhập `ql.han01@khachsan.mo` (sử dụng mật khẩu đã xác minh ở bảng tài khoản bổ sung), vào Vai trò và phân quyền tạo vai trò "Lễ tân ca đêm" (quyền `booking:read`, `booking:checkin`), rồi Nhân viên › Thêm nhân viên (ví dụ `dem.han01@khachsan.mo`, vai trò đó, nút "Sinh ngẫu nhiên" để lấy mật khẩu tạm, hiện một lần). Nhân viên này chỉ thấy Đặt phòng/Phòng/Tồn phòng/Chi trả/Doanh thu và Cài đặt cá nhân, không thấy tab Nhân viên hay Vai trò. Mọi nhân sự đổi mật khẩu/hồ sơ ở Cài đặt cá nhân (menu người dùng).
