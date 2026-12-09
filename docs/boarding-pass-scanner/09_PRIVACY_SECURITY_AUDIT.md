# AIRREST-BOARDING-SCAN-002 — Privacy & Security Audit (worker C)

**Ngày kiểm tra:** 2026-12-09  
**Phạm vi:** `backend/services/chat/ticket.ts`, `backend/tests/chat.ticket.test.ts`; đọc đường đi frontend, router, cấu hình và image service để đánh giá.  
**Verdict:** **PARTIAL PASS — backend Ollama-boundary hardened; end-to-end privacy chưa đủ bằng chứng để PASS.**

## 1. Đường đi dữ liệu đã xác minh

`ScanTicket.jsx` đọc barcode trong trình duyệt, tiếp đến OCR bằng `ocrImage(file)` và `assessTicketText(ocrText)`. Khi không trích xuất được, UI gọi `redactTicketText(ocrText)` rồi `extractTicket(safeText)` trong `apps/web/src/data/user.js`. Request HTTP là **`POST /api/v1/chat/ticket`**, body `{ "text": "..." }`, `auth: false`. Router `backend/api/modules/chat/chat.router.ts` áp dụng `chatAiRateLimit`, `ticketBodySchema` (text 8–1500 ký tự) và `extractTicket(text)`. Backend gọi **`POST ${OLLAMA_URL}/api/chat`** nếu AI bật và điều kiện an toàn đạt.

Tại đường UI vừa nêu, **ảnh không được gửi tới endpoint AI**; browser chỉ gửi chuỗi chữ đã qua bước lọc của frontend. Ảnh vẫn được browser dùng để hiển thị/xử lý. Điều này đã được xác nhận từ source, chưa được xác nhận bằng bắt gói tin hoặc kiểm thử môi trường triển khai.

`backend/services/chat/ticketImage.ts` là một nhánh **riêng** có khả năng gửi ảnh dạng base64 tới Ollama vision model. Tìm kiếm trong backend không thấy router/caller production của `extractTicketFromImage`; chỉ thấy định nghĩa và unit tests. Không được giả định nhánh này an toàn để mở ra public vì ảnh gốc có thể chứa tên/PNR. File này còn tham chiếu `OLLAMA_VISION_MODEL` và `AI_VISION_TIMEOUT_MS` chưa có trong schema `backend/config/env.ts`.

## 2. Phát hiện bảo mật

| Mức | Phát hiện và bằng chứng | Trạng thái |
| --- | --- | --- |
| **HIGH** | OCR có tên không nhãn `TEST/ECHO`, `Jane Doe` có thể lọt qua bộ lọc dựa trên từ khóa `Name`/`Passenger`. Trước bản vá backend, kiểm thử với OCR có nhãn `Flight/Date` cộng tên không nhãn cho thấy **nguyên chuỗi** đi vào `messages[-1].content` của Ollama. | **Đã chặn ở ranh giới Ollama** bằng allowlist backend. Phía client vẫn cần owner xác minh trên ảnh/bộ test. |
| **HIGH** | Nếu frontend lọc thiếu, thông tin nhạy cảm vẫn có thể được gửi đến **HTTP API AIRREST** trước khi backend loại bỏ. Backend không thể thực thi lời hứa "loại bỏ ngay trên máy" thay cho frontend. | **OPEN — cần nghiệm thu frontend**. |
| **MEDIUM** | Số hiệu chuyến bay ở chuỗi không gắn nhãn `Flight` hoặc xuất hiện dưới nhãn PNR có thể được nhầm là bằng chứng cho model. `safeTicket` cũ so khớp bằng `compact.includes(flight)`, có thể nhận chuỗi con của mã dài. | **Đã siết backend**: cần nhãn `Flight/FLT`, kiểm tra ranh giới ký tự và loại bỏ booking token có nhãn trước khi đối chiếu kết quả. |
| **MEDIUM** | Model có thể trả đúng JSON nhưng sai ngữ nghĩa OCR, đặc biệt số `0`, ngày/năm suy đoán, boarding time và departure time. `safeTicket` chỉ kiểm tra sự hiện diện của bằng chứng ký tự, chưa chứng minh chữ trong ảnh là đúng. | **OPEN — xác nhận thủ công và kiểm thử dataset** trước tra cứu chuyến bay. |
| **MEDIUM** | Regex 3 chữ cái có thể trùng với tên người hoặc mã khác. | **Giảm rủi ro**: backend chỉ đưa `From/To` tới model khi cả hai khớp mã trong danh mục sân bay Việt Nam hiện có của AIRREST. Mã quốc tế chưa được danh mục hỗ trợ sẽ bị bỏ qua ở fallback. |
| **LOW / VERIFY** | `ticket.ts` ghi log `{ok, ms}` khi thành công và `{err, ms}` khi lỗi, không chủ động log chữ OCR; chưa audit toàn bộ middleware HTTP/proxy/observability có ghi request body hay không. | **Cần kiểm tra cấu hình logging triển khai**. |

**Lưu ý phiên bản frontend:** lúc audit, `apps/web/src/lib/ticketText.js` trong workspace đã có đoạn dựng chuỗi `Flight`, `Date`, `From`, `To`, `Departure` từ các trường trích xuất. Đây là thay đổi đang tồn tại do owner frontend phụ trách. Trường hợp `TEST/ECHO` là lỗi khả dĩ của bản lọc dựa trên regex tên ban đầu và đã được tái hiện trực tiếp tại biên backend với OCR đầu vào không lọc. Worker C **không chỉnh sửa** `ticketText.js` hoặc `ScanTicket.jsx`.

## 3. Bản vá worker C

Trong `backend/services/chat/ticket.ts`:

1. Từ chối ngay chuỗi chứa nhãn tên/PNR/booking code rõ ràng trước khi gọi AI.
2. Thực hiện `mask` và `isBlocked` như trước. Sau đó chỉ dựng lại văn bản gửi Ollama từ **các trường có nhãn rõ ràng và đúng mẫu**: `Flight` (2 ký tự hãng + 1–4 chữ số), `Date` (ngày ISO, DD/MM/YYYY hoặc DD MMM [YY/YYYY]), `From`/`To` (3 ký tự và thuộc catalog AIRREST), `Departure/Dep` (giờ HH:mm và AM/PM tùy chọn).
3. **Không chuyển tiếp câu OCR tự do**, tên `LAST/FIRST`, tên viết thường, PNR không nhãn, seat, phone, email, free-form directions, hay đoạn prompt-injection. Thiếu `Flight` hoặc `Date` có nhãn thì trả `null` **mà không gọi Ollama**.
4. `safeTicket` chỉ chấp nhận số hiệu có bằng chứng nằm trọn token trong chuỗi đã lọc; không chấp nhận trùng chuỗi con hoặc chỉ khớp với booking token có nhãn. Các trường còn lại vẫn được kiểm tra theo nguyên tắc grounded output.

Ví dụ với OCR thử nghiệm có `TEST/ECHO`, `Jane Doe`, `X7K9QP`, thông điệp người dùng thực tế chuyển tới Ollama được kiểm thử bằng fetch mock đúng bằng:

```text
Flight VN7132
Date 05 DEC
From SGN
To DAD
Departure 20:05
```

Allowlist này ưu tiên **fail closed**. Những thẻ dùng nhãn lạ, OCR mất nhãn, hoặc chặng quốc tế ngoài catalog có thể không được AI phục hồi đầy đủ. UI cần yêu cầu khách đối chiếu và nhập tay khi không chắc chắn.

## 4. Ollama fallback — cấu hình và giới hạn

| Hạng mục | Xác minh từ source |
| --- | --- |
| Trigger | Chỉ sau barcode/OCR parser không ra kết quả và frontend có `safeText`; backend còn kiểm tra `AI_CHAT_ENABLED` và số request đang chờ (`MAX_PENDING=2`). |
| URL | `${env.OLLAMA_URL}/api/chat`. Giá trị mặc định trong `env.ts` là `http://127.0.0.1:11434`; trong `docker-compose.yml` là `http://ollama:11434` trên mạng compose. |
| Model | `OLLAMA_MODEL`, mặc định **`qwen2.5:3b-instruct`**; đây là default từ source, **chưa xác minh model thực tế đang chạy**. |
| Request | `POST` JSON `model`, `stream:false`, `keep_alive:'30m'`, schema có 5 field `flight/date/from/to/time` dạng string hoặc null, `temperature:0`, `num_ctx:2048`, `num_predict:120`. Có system prompt và few-shot synthetic. |
| Timeout | `AbortSignal.timeout(env.AI_CHAT_TIMEOUT_MS)`, mặc định **15.000 ms**, schema giới hạn 1.000–60.000 ms. |
| Failure | AI tắt, rate/pending gate, input không hợp lệ, HTTP lỗi, timeout, JSON lỗi hoặc output thiếu bằng chứng đều trả `null`. |
| Dữ liệu riêng tư | Dữ liệu OCR gốc có thể vào API khi client lỗi. Sau bản vá, model chỉ nhận allowlist dựng lại. Không thấy phát tán ảnh từ luồng UI này. |

`docker-compose.yml` mô tả Ollama chỉ dùng nội bộ compose, không publish port Ollama ra host. **Không kiểm tra kết nối container thực tế, .env có bí mật, firewall, reverse proxy hoặc tải mạng** trong phiên này; không kết luận chắc chắn về phạm vi truy cập Ollama đang triển khai.

## 5. Khuyến nghị cụ thể cho owner frontend

Tạo **allowlist trước khi tạo HTTP request**, sử dụng parser/đối chiếu cho từng trường và build chuỗi chuẩn hóa duy nhất như ví dụ trên. Chỉ cho phép các thuộc tính `flight`, `date`, `from`, `to`, `departureTime`; không duyệt/tách và giữ lại các dòng OCR còn thừa. `flight` phải có nhãn `Flight/FLT` trong nguồn và giữ nguyên số `0` đầu. `date` phải có nguồn rõ ràng. `from/to` cần đúng IATA đã xác minh. `departureTime` phải gắn nhãn khởi hành, tránh `Boarding`/`Gate`.

Nếu thiếu hoặc xung đột `flight/date`, label hỏng, chỉ có mã tương tự PNR, hoặc không thể chứng minh giá trị là thông tin chuyến bay, **không gọi fallback** và cho người dùng nhập/xác nhận thủ công. Kiểm thử browser network payload cho các case tên không nhãn `TEST/ECHO`, nhiều dòng slash-form, tên có dấu, PNR 6 ký tự trông giống flight code, số vé dài và thẻ có nhiều chặng. Chỉ chuyển trạng thái privacy gate sang PASS khi request đến backend đã sạch và logging đường truyền được kiểm tra.

Đối chiếu số hiệu/ngày với ảnh tại bước **confirmation**. Chỉ tra cứu trạng thái chuyến bay sau khi hành khách xác nhận. Không dùng model output để tự ý chuẩn hóa bỏ số `0` của `rawFlightNumber`.

## 6. Kiểm thử và giới hạn nghiệm thu

- `npm.cmd exec -- vitest run tests/chat.ticket.test.ts tests/chat.ticketImage.test.ts` — **PASS, 28/28** (mock fetch; không gọi Ollama thực).
- Test đã tái hiện **hai lỗi trước bản vá**: lộ `TEST/ECHO` trong request gửi Ollama và chấp nhận flight không nhãn. Test mới kiểm tra toàn bộ text cuối cùng được gửi đi, lọc PNR không nhãn và giá trị airport không nằm trong catalog.
- `npm.cmd run typecheck` — **FAIL**, do lỗi TypeScript ở `lib/momo.ts`, `lib/vnpay.ts`, `services/chat/ticketImage.ts` (thiếu hai env key vision), và hai test chat khác. Không thấy lỗi TypeScript mới được báo cho hai file worker C sửa. Các lỗi này tồn tại ngoài phạm vi worker C và chưa được khắc phục.
- **Chưa chạy** inference Ollama thật, image E2E của 10 mẫu, kiểm tra network payload trên browser thật, logging toàn hệ thống, hoặc production. Không thay đổi frontend, `ticketImage.ts`, cấu hình triển khai, không gọi API trả phí, không gửi ảnh thật, không commit/push.

**Nghiệm thu cuối:** backend text-to-Ollama minimization **PASS trong unit tests**. Bảo đảm quyền riêng tư end-to-end **PARTIAL PASS / OPEN** cho tới khi owner frontend và nhóm E2E xác minh dữ liệu được lọc **trước khi rời trình duyệt** và đối chiếu ảnh gốc.
