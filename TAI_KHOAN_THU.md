# Tài khoản thử Airrest theo actor

## Tài khoản đang hoạt động — kiểm tra trực tiếp 13/12/2026

Đã truy vấn **chỉ đọc** PostgreSQL mà container `api` hiện kết nối qua `backend/.env`. Cơ sở dữ liệu đang có **134 tài khoản `ACTIVE`**, bao gồm **83 tài khoản thuộc bộ `seedAccounts.ts`** và **51 tài khoản khác**. Trong số đó có **20 tài khoản chủ doanh nghiệp mới** `owner.01@doanhnghiep.mo` đến `owner.20@doanhnghiep.mo`, mỗi tài khoản quản lý **3 khách sạn** thuộc doanh nghiệp tương ứng. Trang đăng nhập: [Airrest](https://airrest.dpdns.org/dang-nhap).

**Lưu ý mật khẩu:** Mật khẩu chung từng ghi trong phiên bản tài liệu ngày 09/12/2026 **không khớp với hash của cả 83/83 tài khoản thuộc `seedAccounts.ts`** khi kiểm tra ngày 12/12/2026. Đã gỡ mật khẩu cũ khỏi tài liệu để tránh thử sai. **Mật khẩu hiện dùng cho nhóm 83 tài khoản chưa được xác minh.** Không chạy seed để tự ý thay đổi mật khẩu vì các nhánh `ON CONFLICT` không đồng loạt cập nhật `password_hash`. Khách (PASSENGER) đăng nhập bằng **username**. Quản trị, khách sạn, tài xế và đơn vị chi trả đăng nhập bằng **email** ở tab **Nhân sự**.

| Loại tài khoản | `ACTIVE` trong DB | Thuộc bộ 83 tài khoản `seedAccounts.ts` | Ngoài bộ 83 | Ví dụ tên đăng nhập (mật khẩu của bộ 83 chưa xác minh) |
|---|---:|---:|---:|---|
| ADMIN | 17 | 12 | 5 | `sysadmin1@airrest.mo` |
| HOTEL | 67 | 32 | 35 | `chu.han01@khachsan.mo` |
| DRIVER | 16 | 16 | 0 | `taixe.han01.1@airrest.vn` |
| PAYER | 13 | 13 | 0 | `dv.vna@chitra.mo` |
| PASSENGER | 21 | 10 | 11 | `khach01` |
| **Tổng cộng** | **134** | **83** | **51** | |

Các số liệu liên quan ghi nhận cùng thời điểm: **120 khách sạn**, trong đó **60 khách sạn mới** có mã `DEMO-HOTEL-*`, **40 doanh nghiệp**, **34 liên kết `account_hotels`** và **16 hồ sơ `hotel_drivers`**. Hai mươi doanh nghiệp bổ sung có tài khoản chủ doanh nghiệp riêng và mỗi tài khoản quản lý đúng 3 khách sạn. Chưa xác minh đăng nhập HTTP 200 cho từng vai trò qua tên miền công khai.

Nguồn tài khoản mẫu chính là [`backend/database/scripts/seedAccounts.ts`](backend/database/scripts/seedAccounts.ts), ngoài ra còn có [`seed.ts`](backend/database/scripts/seed.ts), [`seedCatalog.ts`](backend/database/scripts/seedCatalog.ts) và [`seedFleet.ts`](backend/database/scripts/seedFleet.ts). Mật khẩu khi tạo mới lấy từ `SEED_PASSWORD`; hiện trạng mật khẩu phải xác minh trên từng nhóm tài khoản vì script sử dụng các nhánh `ON CONFLICT` khác nhau.

Tài khoản và mật khẩu mẫu chỉ dành cho môi trường thử nghiệm. Vì website có tên miền công khai, cần đổi hoặc vô hiệu hóa các tài khoản demo trước khi sử dụng dữ liệu thật. Không công khai tệp này qua website hoặc tài liệu triển khai công cộng.

Từ migration 033, nhân viên khách sạn có bảng liên kết `account_hotels` (một nhân viên có thể làm nhiều khách sạn, mỗi nơi một vai trò). Các nhóm tài khoản đã được seed nằm ở các bảng chi tiết bên dưới.

## Tài khoản bổ sung từ `db:seed` — trạng thái kiểm tra 13/12/2026

Đã xác minh **13 tài khoản bổ sung cũ đang `ACTIVE`** và mật khẩu của chúng khớp với giá trị seed mặc định hoặc mật khẩu khách demo. Ngoài ra, seed doanh nghiệp ngày 13/12/2026 đã tạo **20 tài khoản HOTEL dạng `owner.*@doanhnghiep.mo`**. Các tài khoản owner mới được tạo từ `SEED_PASSWORD`, nhưng mật khẩu hiện trạng chưa được đối chiếu hash riêng nên tài liệu không ghi mật khẩu thử cho nhóm này. DB còn **8 tài khoản HOTEL dạng `nv.e2e.*`** và **10 tài khoản PASSENGER khác** chưa được đưa vào danh sách đăng nhập mẫu chi tiết.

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

## Chủ doanh nghiệp bổ sung — seed 13/12/2026

Đã xác minh trực tiếp trong DB **20 tài khoản HOTEL `ACTIVE`** dưới đây. Mỗi tài khoản là chủ doanh nghiệp (`hotel_owner`, `is_owner=true`) và có `business_id` trỏ tới doanh nghiệp tương ứng. Mỗi doanh nghiệp hiện có đúng **3 khách sạn**. Mật khẩu hiện trạng của nhóm này chưa được đối chiếu hash riêng nên để trống trong danh sách thử.

| Email | Họ tên | Doanh nghiệp | 3 khách sạn quản lý |
|---|---|---|---|
| `owner.01@doanhnghiep.mo` | Đại diện Hồng Phúc | `DEMO-BIZ-01` — Công ty TNHH Hồng Phúc (mô phỏng) | `DEMO-HOTEL-01-01`, `DEMO-HOTEL-01-02`, `DEMO-HOTEL-01-03` |
| `owner.02@doanhnghiep.mo` | Đại diện Kim Long | `DEMO-BIZ-02` — Công ty TNHH Kim Long (mô phỏng) | `DEMO-HOTEL-02-01`, `DEMO-HOTEL-02-02`, `DEMO-HOTEL-02-03` |
| `owner.03@doanhnghiep.mo` | Đại diện Tân Hoàng | `DEMO-BIZ-03` — Công ty TNHH Tân Hoàng (mô phỏng) | `DEMO-HOTEL-03-01`, `DEMO-HOTEL-03-02`, `DEMO-HOTEL-03-03` |
| `owner.04@doanhnghiep.mo` | Đại diện Phù Đổng | `DEMO-BIZ-04` — Công ty TNHH Phù Đổng (mô phỏng) | `DEMO-HOTEL-04-01`, `DEMO-HOTEL-04-02`, `DEMO-HOTEL-04-03` |
| `owner.05@doanhnghiep.mo` | Đại diện Bạch Dương | `DEMO-BIZ-05` — Công ty TNHH Bạch Dương (mô phỏng) | `DEMO-HOTEL-05-01`, `DEMO-HOTEL-05-02`, `DEMO-HOTEL-05-03` |
| `owner.06@doanhnghiep.mo` | Đại diện Trường Sơn | `DEMO-BIZ-06` — Công ty TNHH Trường Sơn (mô phỏng) | `DEMO-HOTEL-06-01`, `DEMO-HOTEL-06-02`, `DEMO-HOTEL-06-03` |
| `owner.07@doanhnghiep.mo` | Đại diện Hạc Vàng | `DEMO-BIZ-07` — Công ty TNHH Hạc Vàng (mô phỏng) | `DEMO-HOTEL-07-01`, `DEMO-HOTEL-07-02`, `DEMO-HOTEL-07-03` |
| `owner.08@doanhnghiep.mo` | Đại diện Sen Việt | `DEMO-BIZ-08` — Công ty TNHH Sen Việt (mô phỏng) | `DEMO-HOTEL-08-01`, `DEMO-HOTEL-08-02`, `DEMO-HOTEL-08-03` |
| `owner.09@doanhnghiep.mo` | Đại diện Cỏ May | `DEMO-BIZ-09` — Công ty TNHH Cỏ May (mô phỏng) | `DEMO-HOTEL-09-01`, `DEMO-HOTEL-09-02`, `DEMO-HOTEL-09-03` |
| `owner.10@doanhnghiep.mo` | Đại diện Mặt Trời | `DEMO-BIZ-10` — Công ty TNHH Mặt Trời (mô phỏng) | `DEMO-HOTEL-10-01`, `DEMO-HOTEL-10-02`, `DEMO-HOTEL-10-03` |
| `owner.11@doanhnghiep.mo` | Đại diện Lam Sơn | `DEMO-BIZ-11` — Công ty TNHH Lam Sơn (mô phỏng) | `DEMO-HOTEL-11-01`, `DEMO-HOTEL-11-02`, `DEMO-HOTEL-11-03` |
| `owner.12@doanhnghiep.mo` | Đại diện Thanh Bình | `DEMO-BIZ-12` — Công ty TNHH Thanh Bình (mô phỏng) | `DEMO-HOTEL-12-01`, `DEMO-HOTEL-12-02`, `DEMO-HOTEL-12-03` |
| `owner.13@doanhnghiep.mo` | Đại diện Minh Châu | `DEMO-BIZ-13` — Công ty TNHH Minh Châu (mô phỏng) | `DEMO-HOTEL-13-01`, `DEMO-HOTEL-13-02`, `DEMO-HOTEL-13-03` |
| `owner.14@doanhnghiep.mo` | Đại diện Bảo An | `DEMO-BIZ-14` — Công ty TNHH Bảo An (mô phỏng) | `DEMO-HOTEL-14-01`, `DEMO-HOTEL-14-02`, `DEMO-HOTEL-14-03` |
| `owner.15@doanhnghiep.mo` | Đại diện Hải Đăng | `DEMO-BIZ-15` — Công ty TNHH Hải Đăng (mô phỏng) | `DEMO-HOTEL-15-01`, `DEMO-HOTEL-15-02`, `DEMO-HOTEL-15-03` |
| `owner.16@doanhnghiep.mo` | Đại diện Cát Trắng | `DEMO-BIZ-16` — Công ty TNHH Cát Trắng (mô phỏng) | `DEMO-HOTEL-16-01`, `DEMO-HOTEL-16-02`, `DEMO-HOTEL-16-03` |
| `owner.17@doanhnghiep.mo` | Đại diện San Hô | `DEMO-BIZ-17` — Công ty TNHH San Hô (mô phỏng) | `DEMO-HOTEL-17-01`, `DEMO-HOTEL-17-02`, `DEMO-HOTEL-17-03` |
| `owner.18@doanhnghiep.mo` | Đại diện Tre Việt | `DEMO-BIZ-18` — Công ty TNHH Tre Việt (mô phỏng) | `DEMO-HOTEL-18-01`, `DEMO-HOTEL-18-02`, `DEMO-HOTEL-18-03` |
| `owner.19@doanhnghiep.mo` | Đại diện Nam Phong | `DEMO-BIZ-19` — Công ty TNHH Nam Phong (mô phỏng) | `DEMO-HOTEL-19-01`, `DEMO-HOTEL-19-02`, `DEMO-HOTEL-19-03` |
| `owner.20@doanhnghiep.mo` | Đại diện Bắc Đẩu | `DEMO-BIZ-20` — Công ty TNHH Bắc Đẩu (mô phỏng) | `DEMO-HOTEL-20-01`, `DEMO-HOTEL-20-02`, `DEMO-HOTEL-20-03` |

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

DB hiện có **40 doanh nghiệp** tại thời điểm kiểm tra. Hai mươi doanh nghiệp gốc vẫn dùng mã `BIZ-<IATA>` theo `seedCatalog`. Seed bổ sung tạo thêm **20 doanh nghiệp** `DEMO-BIZ-01` đến `DEMO-BIZ-20`, mỗi doanh nghiệp có **3 khách sạn** `DEMO-HOTEL-<NN>-01..03` và một tài khoản chủ riêng `owner.<NN>@doanhnghiep.mo`. Tổng số khách sạn hiện tại là **120**, trong đó **60 khách sạn** thuộc nhóm doanh nghiệp bổ sung. Tài khoản owner được gắn `business_id`, `is_owner=true` và vai trò `hotel_owner`, nên có thể quản lý cả 3 khách sạn của doanh nghiệp tương ứng.

Muốn thử luồng đăng ký → duyệt từ đầu (doanh nghiệp mới): Đăng nhập > tab "Nhân sự" > "Đăng ký doanh nghiệp" (mật khẩu ≥ 12 ký tự, tự đặt); đăng nhập `admin@demo.airrest.vn` > Quản trị > Doanh nghiệp > Duyệt; chủ đăng nhập bằng email vừa đăng ký > "Khách sạn của tôi" > Tạo khách sạn > Gửi hồ sơ; admin duyệt từng khách sạn ở tab Khách sạn. Thử trên PostgreSQL Docker cục bộ, không dùng DB dùng chung.

## Nhân viên làm nhiều khách sạn

Không nằm trong seed (mỗi lần thử tạo mới): đăng nhập `ql.han01@khachsan.mo` > Nhân viên > Thêm nhân viên > tích thêm khách sạn khác (mỗi khách sạn một ô chọn vai trò) > lưu, ghi lại mật khẩu tạm (hiện một lần). Nhân viên đó đăng nhập sẽ có ô chuyển khách sạn ở header; quyền theo vai trò của khách sạn đang chọn. Có sẵn bài E2E `tests/staff-multi-hotel.e2e.ts` (chạy bằng `APP_URL=... npx e2e run tests/staff-multi-hotel.e2e.ts` trên stack cục bộ).

## Nhân viên thử do chủ khách sạn tạo (cổng Khách sạn › Nhân sự)

Không nằm trong seed: đăng nhập `ql.han01@khachsan.mo` (sử dụng mật khẩu đã xác minh ở bảng tài khoản bổ sung), vào Vai trò và phân quyền tạo vai trò "Lễ tân ca đêm" (quyền `booking:read`, `booking:checkin`), rồi Nhân viên › Thêm nhân viên (ví dụ `dem.han01@khachsan.mo`, vai trò đó, nút "Sinh ngẫu nhiên" để lấy mật khẩu tạm, hiện một lần). Nhân viên này chỉ thấy Đặt phòng/Phòng/Tồn phòng/Chi trả/Doanh thu và Cài đặt cá nhân, không thấy tab Nhân viên hay Vai trò. Mọi nhân sự đổi mật khẩu/hồ sơ ở Cài đặt cá nhân (menu người dùng).
