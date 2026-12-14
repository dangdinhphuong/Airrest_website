# AIRREST Finance — Báo cáo rà soát khoảng cách (nghiệp vụ V3 ↔ source hiện tại)

Ngày: 2026-12-14. Phương pháp: đọc tĩnh code (DB, backend, frontend) và truy vết luồng; **không chạy server/DB/test**. Tham chiếu: `research_v2/FINANCIAL_BUSINESS_PLAN_V3.md`, 5 nhóm MVP và yêu cầu trực tiếp của Owner. Không dựa vào báo cáo PASS làm bằng chứng. Không tự quyết Open Question. Không sửa source.

Báo cáo chi tiết từng lớp (bảng + file:line) nằm ở thư mục scratchpad của phiên: `audit_db.md`, `audit_backend.md`, `audit_frontend.md`, `audit_flow.md`. Các điểm đánh dấu **[đã tự kiểm]** đã được grep lại trực tiếp.

## 1. Kết luận

Sản phẩm **chưa đạt mục tiêu "chạy đầy đủ trên giao diện, có demo, test được nghiệp vụ"**. Kịch bản cốt lõi (phòng 500k, subsidy 299k, khách trả 201k) **không chạy được end-to-end** vì không có engine subsidy trong luồng booking.

Có **hai hệ tài chính tách rời, không có cầu nối**:

| | Hệ legacy (đang chạy thật) | Hệ finance_* (migration 041–048) |
|---|---|---|
| Thành phần | `payments`, `ledger_entries`, `payment_funds_controls`, `payer_statements`, `hotel_payouts` | financial events/journal, allocation, receivable/payable, settlement infra |
| Trạng thái | Chạy, nhưng `ledger_entries` chỉ ghi, không ai đọc | Gần như chỉ test/seed gọi **[đã tự kiểm]**: không caller runtime ngoài `services/finance/` |
| Ngoại lệ | — | `/finance/entitlements` (có route) và workflow payout request (048) |

Phần hoạt động thật sự: luồng **hotel yêu cầu chi trả → admin duyệt/từ chối → xác nhận chuyển khoản thủ công → lịch sử → thông báo**, SePay IPN, bảng kê payer, đặt phòng.

## 2. Theo 5 nhóm MVP

| Nhóm | Trạng thái | Bằng chứng chính |
|---|---|---|
| 1. Ưu đãi sân bay + xác minh hành khách | **CHƯA LÀM / SAI** | Không có `subsid/award/entitle` trong `services/bookings`, `payments`, `delay` **[đã tự kiểm]**; `bookings.service.ts:296` `discountVnd: 0`. Form quyền lợi (`BookingBenefitSection.jsx`) gọi API cần quyền ADMIN_PAYER_MANAGE, chỉ nhận dữ liệu `SYN-` → khách bị 401/403; không gửi trẻ em; không có modal quyền lợi; không báo người sai. |
| 2. Thanh toán, giữ tiền, hoàn tiền | **MỘT PHẦN** | SePay IPN idempotent, kiểm tiền, `timingSafeEqual` (làm tốt). Refund có UNKNOWN/retry nhưng thiếu waterfall; bỏ qua booking PAYER (`decisions.ts:63`). Tiền thu trực tiếp tại KS không có REPORTED/VERIFIED, không offset payable. |
| 3. Công nợ dự kiến/chính thức | **MỘT PHẦN / ĐẢO** | Booking không sinh AR/AP/journal. Booking PAYER: payer trả 100% giá hợp đồng, phí 0 (`bookings.service.ts:214-216`) **[đã tự kiểm]** — không có phần khách trả thêm. |
| 4. Thu công nợ, yêu cầu chi trả, định kỳ | **MỘT PHẦN** | Request/approve/reject/confirm-paid có. Thiếu: ghi nhận payer đã trả, payout theo lịch ngày 5 (không scheduler trong `server.ts` **[đã tự kiểm]**; cadence chỉ DAILY/WEEKLY), request "bất kỳ lúc nào theo số dư". |
| 5. Dashboard, báo cáo, đối soát | **CHƯA LÀM** | Dashboard chỉ KPI đơn + doanh thu; không đối soát airport↔AIRREST / hotel↔AIRREST; không aging; không truy vết booking→payment→subsidy→nợ→payout. |

## 3. Theo vai trò

**Hành khách** — Có: đặt phòng, SePay. Thiếu: modal quyền lợi sau khi tra chuyến, báo người sai, subsidy và trần theo tiền phòng, hiển thị số tiền phải trả sau ưu đãi. Sai: form quyền lợi hiện không dùng được với khách; còn nhúng vào Admin > chi tiết đơn nên có thể tạo bằng chứng SYNTHETIC cho đơn thật.

**Sân bay/Payer** — Không có cổng riêng (dùng cổng Quản trị). Có: bảng kê tháng, CSV, khiếu nại. Thiếu: upload danh sách hành khách (chỉ có ingest bằng API key), cấu hình policy/hạn mức, ghi nhận thanh toán công nợ (bảng kê chỉ DRAFT/SENT/DISPUTED/LOCKED). `PayerDelay` (payer đặt hộ khách delay) là mô hình khác spec.

**Khách sạn** — Có: `Payouts.jsx`, lịch sử yêu cầu, chuông thông báo. Lệch: chỉ yêu cầu được trên bảng tháng đã LOCKED, payload chỉ `{payoutId}`; đơn retail SEPAY **không bao giờ vào payout** vì `settlement/calc.ts:49` lọc cứng `payment_method='PAYER'` (tiền AIRREST đang giữ nhưng KS không có đường nhận). Thiếu: số dư phải trả, báo cáo thu trực tiếp, nhắc ngày 5; admin không được báo khi KS gửi yêu cầu.

**AIRREST Admin** — Có: duyệt/từ chối/xác nhận chuyển khoản thủ công, audit log. Sai: nút "Ghi nhận đã trả" trên bảng LOCKED (`AdminSettle.jsx:227`) và `POST /admin/hotel-payouts/:id/paid` bỏ qua luồng yêu cầu/duyệt → có thể ghi nhận đôi. `hotelPayoutRequests.ts:170` đặt `funding_verified_minor = confirmed_minor` vô điều kiện **[đã tự kiểm]** (bỏ qua kiểm tra payer đã nạp tiền). Approve và paid cùng quyền, không maker-checker. Thiếu: dashboard tài chính, đối soát, cấu hình ngày 5/lịch (`settlement.dueDays`, `payout.*` lưu được nhưng không code nào đọc **[đã tự kiểm]**), aging, UI cho mark-refunded/resolve-unknown (BE có, FE không gọi).

## 4. Vấn đề cấu trúc

1. **Hai sổ cái**: `ledger_entries` (live, không ai đọc, không trigger immutable) vs `finance_journals` (chết).
2. **Ba đường payout**: `hotel_payouts` (024), `finance_payout_requests` (045), workflow (048). Một khoản trả KS nằm ở 3 chỗ (`hotel_payouts.net_vnd`, `workflow.amount_minor`, `debts.confirmed_minor`), không đối chiếu.
3. **Hai migration cùng số 024, thiếu 021.**
4. **Schema/code chết**: `backend/src/**` (Mongo cũ), `backend/docker-compose.yml` (MongoDB), `lib/momo.ts`, `lib/vnpay.ts` (typecheck fail 16 lỗi, toàn ở đây), `src/` gốc (mock), component FE không mount (`partner/*Tabs*`, `Advice`, `Booking`, `Reminder`, `Request`, `Status`, `Terminal`, `SimTools`…).
5. **Lỗ hổng DB** (suy ra từ đọc code, chưa chạy thử): trigger cân bằng journal là `BEFORE UPDATE OF status` (041:317) nên INSERT thẳng status POSTED có thể bypass; `account_code` là text tự do; `finance_payout_requests.state` (045:109) là cột chết; `delay_flight_pax.citizen_id` lưu CCCD plaintext (trái V3 §7/OQ-18 — OQ-18 chưa duyệt, chỉ nêu rủi ro).
6. **Seed**: có `db:seed`/`db:seed:accounts` (tài khoản + ~60 booking mô phỏng). Seed finance chỉ chạy `NODE_ENV=test` + DB local, INSERT trực tiếp, tự mâu thuẫn (paid 500k vs customerPayable 300k), không có kịch bản 299k/201k hay người lớn + trẻ em. Mật khẩu bộ 83 tài khoản chưa xác minh (`TAI_KHOAN_THU.md`).
7. **Dư thừa so với 5 nhóm MVP**: ~1.600 dòng `services/finance/*` (core journal/event/outbox/period, foundation dual-control/contract, allocation, settlement infra) hiện không được dùng. Treasury, netting, advance, period close chỉ có trong spec, không có code.

## 5. Danh sách việc cần làm (ưu tiên)

Mỗi mục chỉ là đề xuất; **chưa triển khai, chờ Owner xác nhận phạm vi**. Mục có OQ liên quan được ghi rõ — không tự quyết.

**P0 — Không có thì demo nghiệp vụ không chạy**
1. **Quyết định kiến trúc tài chính**: giữ hệ legacy và nối thêm, hay chuyển sang finance_*. Hiện hai hệ song song là gốc của mọi lệch. *(Cần Owner chọn; liên quan OQ-03.)*
2. **Engine subsidy trong booking**: tính `min(award, tiền phòng, budget)`, phân bổ theo phòng/đêm/người lớn/trẻ em, lưu snapshot, hiển thị số khách phải trả; payment `amount_vnd` phải là phần khách trả sau ưu đãi. *(Mốc reserve/commit phụ thuộc OQ-06.)*
3. **Xác minh hành khách đối chiếu dữ liệu sân bay** trong luồng booking của khách: all-or-nothing, trả danh sách người sai (masked), form gửi cả trẻ em, bỏ yêu cầu quyền ADMIN và entity hard-code; modal quyền lợi sau khi tra chuyến; policy cấu hình được thay cho hằng số.
4. **Booking sinh công nợ**: payer receivable (dự kiến → chính thức) và hotel payable gắn booking id; thêm ghi nhận "payer đã trả".

**P1 — Cần để luồng tiền đúng**
5. Sửa chi trả KS: đưa đơn retail (SEPAY/chuyển khoản) vào payable; payout dựa trên số dư đủ điều kiện, không phụ thuộc bảng tháng LOCKED; bỏ `funding_verified` vô điều kiện (chặn duyệt khi chưa có funding).
6. Hợp nhất đường "đánh dấu đã trả" thành một (loại `markPaid` trực tiếp và nút trên bảng LOCKED); một nguồn sự thật cho số tiền chi trả.
7. Thu tiền trực tiếp tại KS: REPORTED → VERIFIED → APPLIED, chỉ VERIFIED mới offset payable. *(Quy tắc bằng chứng cần Owner duyệt.)*
8. Payout định kỳ: scheduler + cấu hình admin (ngày chạy, due days) và thông báo ngày 5; admin nhận thông báo khi KS gửi yêu cầu. *(OQ-07: giá trị mặc định 5/due_days chưa chốt — làm dạng cấu hình, không hard-code.)*
9. Hoàn tiền/hủy: refund hold trước payout, điều chỉnh receivable, recovery khi KS đã được trả; xử lý booking PAYER. *(OQ-15: ai chịu — để cấu hình/chờ quyết.)*

**P2 — Báo cáo, đối soát, truy vết**
10. Dashboard tài chính từ nguồn nợ/payout (không client-side từ trang đang tải): doanh số, subsidy, khách thanh toán, refund, payout, AR/AP, aging.
11. Đối soát airport↔AIRREST và hotel↔AIRREST (statement vs thu/chi thực tế, danh sách chênh lệch); đối soát SePay hiện có giữ nguyên. *(OQ-19: ngưỡng dung sai chưa chốt.)*
12. Màn truy vết booking → thanh toán → subsidy → nợ → payout; UI cho mark-refunded/resolve-unknown (BE đã có).
13. Cổng/màn cho Payer: upload hành khách, cấu hình policy/hạn mức, ghi nhận thanh toán công nợ.

**P3 — Dọn dẹp và demo**
14. Seed demo đi qua service thật, phủ đủ kịch bản (299k/200k, 500k/201k, nhiều phòng/đêm, người lớn + trẻ em, payer trả, KS yêu cầu, admin duyệt/chi, refund); xác minh mật khẩu tài khoản demo; chạy được ngoài `NODE_ENV=test`.
15. Xoá/chuyển lưu trữ code chết: `backend/src/**`, momo/vnpay (sửa 16 lỗi typecheck), component FE không mount, `finance_*` không dùng (sau quyết định mục 1), cột `state` chết, migration trùng số.
16. Bổ sung route finance vào OpenAPI; sửa trigger cân bằng journal nếu giữ hệ finance_*; xử lý CCCD plaintext khi OQ-18 được duyệt.

## 6. Không kiểm / hạn chế

- Chưa chạy server, migration, vitest hay E2E; mọi kết luận về runtime suy từ đọc code. Số dòng trong báo cáo con có chỗ ghi gần đúng.
- Chưa đọc kỹ toàn bộ research_v2 (40 file); đã đọc kỹ V3, README, MVP_SCOPE_MATRIX, OPEN_QUESTIONS.
- Không đụng tới 58 test FAIL ngoài phạm vi; riêng 16 lỗi typecheck momo/vnpay được nêu vì nằm trong code chết.
- SePay giữ nguyên, không đề xuất mở rộng.

---

# Giai đoạn 1 — Ưu đãi và Booking (cập nhật 2026-12-14)

## Quyết định kiến trúc đã áp dụng
- Không tạo hệ thống tài chính thứ ba. Tái dùng `finance_airport_subsidy_policy_versions`, `finance_passenger_verification_results`, `finance_airport_subsidy_reservations` (044) làm nguồn có thẩm quyền cho chính sách / xác minh / giữ quyền lợi. Dữ liệu "của sân bay" để đối chiếu là `delay_flight_pax` (manifest đã có).
- Thêm (chỉ additive, migration `049_booking_subsidy.sql`, không xóa/sửa bảng hay dữ liệu cũ): cột `award_rules` cho chính sách; `booking_subsidies` (snapshot theo booking), `booking_subsidy_passengers` (người hưởng, unique theo hành khách sân bay khi còn hiệu lực), `booking_subsidy_lines` (phân bổ phòng/đêm); trigger theo trạng thái booking.
- Booking vẫn là nguồn sự thật của số tiền khách trả: `pricing.discountVnd` = subsidy, `pricing.totalVnd` = khách trả, `payments.amount_vnd` = khách trả (kịch bản A: 201.000đ).

## Chức năng đã hoàn thành (có test)
| Chức năng | Chỗ nằm trong code |
|---|---|
| Luật quyền lợi theo trạng thái chuyến, phút delay, khoảng cách (km từ chuyến hoặc tính theo tọa độ sân bay), tier, chuyến hủy | `backend/services/finance/subsidy/index.ts` (`getBenefit`, `pickTier`) |
| Xác minh toàn bộ hành khách với manifest sân bay, all-or-nothing, chỉ rõ người + TÊN trường sai (không trả giá trị gốc) | `verifyPassengers`, `planSubsidy` |
| Subsidy = min(quyền lợi, tiền phòng, trần booking, ngân sách còn lại); phân bổ theo từng dòng phòng/đêm, tổng đúng | `computeSubsidyAmount`, `allocateProportional` |
| Tích hợp vào quote/tạo booking; khách trả 0đ thì không tạo payment/link thanh toán | `bookings.service.ts` (`planSubsidy`, `commitBookingSubsidy`) |
| Chống dùng trùng (kể cả đặt đồng thời) và vượt ngân sách (khóa dòng chính sách + hành khách trong transaction) | index unique + `FOR UPDATE`; test đồng thời |
| Vòng đời: RESERVED khi tạo; CONSUMED khi CHECKED_IN; RELEASED khi CANCELLED/REJECTED/EXPIRED/NO_SHOW | trigger `booking_subsidy_follow_booking` (không sót đường chuyển trạng thái) |
| API: `GET /subsidy/benefit`, `POST /subsidy/verify` (công khai, rate-limit); `GET/POST /admin/subsidy-policies`, `GET /admin/subsidy-policies/bookings/:id` | `backend/api/modules/subsidy/subsidy.router.ts` |
| UI hành khách: nhập mã chuyến → modal quyền lợi → form người lớn (5 trường)/trẻ em (3 trường) → xác minh → bảng Tiền phòng / Ưu đãi / Khách thanh toán; chỉ rõ người sai; có nút đặt không dùng ưu đãi | `apps/web/src/screens/user/BookingBenefitSection.jsx`, `BookingModal.jsx`, `data/subsidy.js` |
| UI Admin: tab "Chính sách ưu đãi" (xem, tạo phiên bản, kích hoạt) và panel "Ưu đãi sân bay" trong chi tiết đơn (chỉ đọc) | `components/admin/SubsidyPolicies.jsx`, `Bookings.jsx`, `adminNav.js` |
| Seed demo idempotent | `backend/database/scripts/seedSubsidyDemo.ts`, `npm run db:seed:subsidy-demo` |

Đã sửa lỗi P0 của audit liên quan: form quyền lợi không còn gọi `/finance/entitlements` bằng dữ liệu `SYN-*` (khách không còn bị 401); admin không còn tạo được bằng chứng SYNTHETIC trên đơn thật; `financeEntitlements.js` (FE) đã xóa.

## Kết quả kiểm thử thực tế
- `backend/tests/bookingSubsidy.test.ts`: **14/14 pass** trên Postgres nhúng — gồm kịch bản A (500k/299k/201k, payment 201k), kịch bản B (200k → subsidy 200k, khách trả 0, không payment), một người sai (nêu đúng người/trường, không lộ CCCD gốc, không tạo booking), dùng trùng + nhả khi hủy, đặt đồng thời, nhiều người/phòng/đêm (người lớn + trẻ em), vượt ngân sách, CONSUMED khi CHECKED_IN, quote.
- Hồi quy booking/payment/finance (11 file, 81 test): 76 pass, 5 fail — cả 5 thuộc nhóm đã ghi nhận trước (REG-004 `SHUTTLE_NOT_OFFERED` ×3, REG-007 SePay guest `accountId`, và bước tạo yêu cầu xe riêng trong e2e booking-flow cùng nguyên nhân REG-004). Chưa chạy lại bản gốc để đối chứng từng test; phân loại dựa trên nguyên nhân lỗi.
- Backend `tsc`: không lỗi mới (16 lỗi cũ ở momo/vnpay). Web: `vite build` xanh; `vitest` 443 pass, 4 fail trong `botLang.test.js` (agent báo fail sẵn khi chưa có thay đổi; chưa tự đối chứng).
- Seed chạy 2 lần trên Postgres nhúng: kết quả giống nhau (4 chuyến, 14 hành khách, 3 loại phòng, 1 chính sách).

## Dữ liệu demo (seed)
Chạy trên DB local: `npm run dev:db` rồi đặt `DATABASE_URL` trong môi trường lệnh, sau đó `npm run db:seed:subsidy-demo -w @airrest/backend`. Script **từ chối** chạy trên DB không phải local trừ khi `ALLOW_REMOTE_SEED=1`; `backend/.env` đang trỏ Supabase thật nên **chưa chạy seed vào đó**.
- Khách sạn `DEMO-SUB`: Phòng Demo 500K / 200K / 300K (airport HAN).
- Chính sách HAN `DEMO_SUBSIDY`: người lớn 299.000đ, trẻ em 150.000đ, delay ≥ 120 phút hoặc chuyến hủy, ngân sách 20.000.000đ, miễn phí dịch vụ.
- Chuyến VJ701 (delay 5h, 1.100km): Nguyễn Minh Anh CCCD 079090000001 (kịch bản A, phòng 500K); Lê Thu Hà CCCD 079090000002 (kịch bản B, phòng 200K); gia đình Trần Quốc Bảo 079090000003 + Phạm Thị Lan 079090000004 + bé Trần Gia Hân 7 tuổi (nhiều phòng/đêm); Hoàng Văn Nam 079090000005 (thử nhập sai). VJ702 (hủy), VJ703 (đúng giờ, không đủ điều kiện), VJ704 (delay 1h, dưới ngưỡng). Mỗi hành khách hưởng ưu đãi một lần khi đơn còn hiệu lực.
- Tài khoản đăng nhập: chưa tạo mới. Luồng khách không cần đăng nhập; Admin dùng tài khoản từ `db:seed:accounts` (mật khẩu chưa được xác minh theo `TAI_KHOAN_THU.md`).

## Quyết định nghiệp vụ đang chờ Owner (đã làm dạng cấu hình/mặc định tạm, KHÔNG coi là đã duyệt)
1. **OQ-06 mốc reserve/consume**: tạm RESERVED lúc tạo đơn, CONSUMED lúc CHECKED_IN, RELEASED khi hủy/từ chối/hết hạn/no-show. Phương án khác: consume khi CONFIRMED hoặc khi thanh toán. Ảnh hưởng: ngân sách/quota giữ bao lâu, và khả năng hoàn ưu đãi sau khi hủy muộn (hiện hủy sau CHECKED_IN không nhả).
2. **Trẻ em / em bé**: mức trẻ em là trường chính sách (`childVnd`); em bé (<2 tuổi) hiện bị coi là không đủ điều kiện. Trẻ có `childVnd = 0` vẫn được xác minh nhưng không phát sinh tiền.
3. **Phí dịch vụ đơn có subsidy**: cờ `waiveServiceFee` (mặc định bật, giống đơn PAYER) để khớp kịch bản A (khách trả đúng 201.000đ). Nếu Owner muốn thu phí thì kịch bản A thành 201.000đ + phí.
4. **Phương pháp phân bổ xuống phòng/đêm**: tạm tỷ lệ theo giá từng đêm (largest remainder). Subsidy chỉ áp lên tiền phòng (OQ-16: shuttle/dịch vụ khác chưa quy định).
5. **Chính sách theo sân bay đi**: chọn phiên bản ACTIVE mới nhất cho sân bay đi của chuyến; chưa phân biệt nhiều `policy_code` cùng sân bay.
6. **OQ-18**: CCCD trong manifest (`delay_flight_pax.citizen_id`) vẫn plaintext như trước; chưa mã hóa/băm vì chưa có quy định.

## Vấn đề còn tồn tại / chưa làm trong Giai đoạn 1
- **Chưa kiểm tra bằng trình duyệt thật**: UI mới chỉ qua unit test + build; chưa render, chưa click end-to-end với backend chạy thật (chưa có E2E Playwright cho luồng này).
- Subsidy mới được ghi ở booking (snapshot + giữ quyền lợi). **Chưa sinh công nợ phải thu của sân bay/payer và phải trả khách sạn** — thuộc Giai đoạn 2. Nghĩa vụ sân bay hiện có thể suy ra từ `booking_subsidies` nhưng chưa là bản ghi công nợ.
- Đơn từ luồng PAYER delay (batch) không đi qua luật subsidy này (giữ nguyên hành vi cũ).
- Manifest demo đánh dấu `simulated = true` nên bị loại khỏi kết toán payer hiện có (đúng với mục đích demo, nhưng Giai đoạn 2 cần xử lý khi nối công nợ).
- Form tạo chính sách nhập mã sân bay thủ công, chưa có dropdown; POST chính sách chưa gửi Idempotency-Key.
- OpenAPI (`backend/api/openapi.ts`) chưa bổ sung route `/subsidy/*` và `/admin/subsidy-policies/*`.

## File thay đổi (Giai đoạn 1)
Backend: `database/migrations/049_booking_subsidy.sql` (mới), `services/finance/subsidy/index.ts` (mới), `api/modules/subsidy/subsidy.router.ts` (mới), `api/modules/index.ts`, `services/bookings/bookings.service.ts`, `services/settlement/hotelPayoutRequests.ts` (chỉ thêm `export` cho `legalEntityId`), `database/scripts/seedSubsidyDemo.ts` (mới), `package.json` (script seed), `tests/bookingSubsidy.test.ts` (mới).
Shared: `packages/validation/src/bookings.ts` (thêm `benefit`).
Web: `src/data/subsidy.js` (+test), `src/data/subsidyPolicies.js`, `src/screens/user/BookingBenefitSection.jsx` (+test, viết lại), `src/screens/user/BookingModal.jsx`, `src/data/user.js`, `src/components/admin/SubsidyPolicies.jsx` (+`subsidyPolicies.js`, test), `src/components/admin/Bookings.jsx`, `src/components/admin/index.jsx`, `src/lib/adminNav.js`; đã xóa `src/data/financeEntitlements.js` (+test).
Không commit, không push, không chạm DB Supabase.
