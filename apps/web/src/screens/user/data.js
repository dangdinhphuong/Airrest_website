// Tiện ích dùng chung cho các màn người dùng cuối (giao diện sao chép từ AIRREST). Dữ liệu gọi API ở ../../data/user.js.

// Trạng thái đặt phòng của backend -> câu hiển thị cho khách.
const STATUS = {
  PENDING_PAYMENT: 'Chờ thanh toán',
  PENDING: 'Chờ khách sạn xác nhận',
  CONFIRMED: 'Đã được xác nhận',
  CHECKED_IN: 'Đã nhận phòng',
  CHECKED_OUT: 'Đã trả phòng',
  CANCELLED: 'Đã hủy',
  REJECTED: 'Bị từ chối',
  EXPIRED: 'Đã hết hạn',
  NO_SHOW: 'Không đến nhận phòng',
};
export const statusCopy = (status) => STATUS[status] ?? status;
// Màu nhãn trạng thái (class Tailwind, chưa tiền tố vì dùng qua cx ở nơi gọi).
export const statusTone = (status) => (['CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT'].includes(status) ? 'ok' : ['REJECTED', 'CANCELLED', 'EXPIRED', 'NO_SHOW'].includes(status) ? 'bad' : 'wait');

// Bộ lọc nhanh (chọn nhiều, kết hợp "và"); dùng chung cho trang chủ và trợ lý chat. Thuộc tính lấy từ data/user.js (toHotelView).
export const CHIPS = [
  { id: 'budget', label: 'Dưới 700.000đ', test: (h) => h.room.price < 700000 },
  { id: 'shuttle', label: 'Có xe đưa đón', test: (h) => h.shuttleAvailable },
  { id: 'freeCancel', label: 'Hủy miễn phí', test: (h) => h.freeCancel },
  { id: 'hourly', label: 'Thuê theo giờ', test: (h) => h.hourly },
  { id: 'family', label: 'Phù hợp gia đình', test: (h) => h.familyRoom },
  { id: 'open24', label: 'Lễ tân 24/24', test: (h) => h.reception24 },
  { id: 'rating', label: 'Đánh giá từ 8.0', test: (h) => Number(h.rating) >= 8 },
];

// "AR-7K3M9P2Q 0912345678" -> { ref, phone } (phần nào không có thì null). Backend yêu cầu CẢ HAI để tra cứu; dùng cho trang theo dõi và trợ lý chat.
export function parseTrack(text) {
  const s = String(text);
  const ref = s.match(/\bAR-[0-9A-Z]{8}\b/i)?.[0] ?? null;
  const cand = (ref ? s.replace(ref, ' ') : s).match(/\+?\d[\d\s.-]{7,}\d/)?.[0] ?? null;
  const n = cand ? cand.replace(/\D/g, '').length : 0;
  return { ref, phone: n >= 9 && n <= 15 ? cand : null }; // SĐT 9-15 chữ số; ngắn hơn là số khác (giá, ngày...)
}

// Cuộn mượt tới một khu vực (không dùng href="#id" để không đổi đường dẫn của trang).
export const scrollToId = (id, block = 'start') => window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block }), 40);

// Truyền mã đơn (+ SĐT, chủ đề) từ trang Theo dõi sang trang Hỗ trợ (đọc một lần).
let supportPrefill = null;
export const setSupportPrefill = (q) => { supportPrefill = q; };
export const takeSupportPrefill = () => { const q = supportPrefill; supportPrefill = null; return q; };

// Văn bản hành trình để khách dán vào ứng dụng gọi xe. Thiếu địa chỉ thì rơi về tên khách sạn.
export function buildRideText({ direction, airport, hotel, pickupAt, passengers }) {
  const place = hotel?.address || hotel?.name || '';
  const [from, to] = direction === 'TO_HOTEL' ? [airport, place] : [place, airport];
  const t = new Date(pickupAt);
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(t).map((x) => [x.type, x.value]));
  return `Điểm đón: ${from}; Điểm đến: ${to}; Giờ đón: ${p.day}/${p.month}/${p.year} ${p.hour === '24' ? '00' : p.hour}:${p.minute}; Số khách: ${passengers}`;
}

// Sao chép vào clipboard; không có quyền/HTTP thì dự phòng textarea + execCommand. Trả true nếu chép được.
export async function copyText(text) {
  try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; } } catch { /* rơi xuống dự phòng */ }
  const ta = document.createElement('textarea');
  ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  document.body.appendChild(ta); ta.select();
  try { return document.execCommand('copy'); } catch { return false; } finally { ta.remove(); }
}

// Cấu hình cá nhân -> 'Khách và phòng' mặc định (thiếu trường nào thì dùng 2 người lớn, 0 trẻ em, 1 phòng).
export const partyFromPrefs = (p) => ({ adults: p?.adults ?? 2, children: p?.children ?? 0, rooms: p?.rooms ?? 1 });

// Truyền { code, phone } của ticket từ trang Tài khoản sang trang Hỗ trợ để mở ticket đó (đọc một lần).
let ticketPrefill = null;
export const setTicketPrefill = (q) => { ticketPrefill = q; };
// Xóa trễ một nhịp: StrictMode (dev) gọi hàm khởi tạo state hai lần, xóa ngay sẽ làm mất dữ liệu.
export const takeTicketPrefill = () => { const q = ticketPrefill; if (q) setTimeout(() => { if (ticketPrefill === q) ticketPrefill = null; }); return q; };

// Truyền ý định từ trang danh sách khách sạn sang trang chủ: { airport, hotelId? } (đọc rồi xoá khi Home đã mount).
let staysIntent = null;
export const setStaysIntent = (q) => { staysIntent = q; };
export const peekStaysIntent = () => staysIntent;
export const clearStaysIntent = () => { staysIntent = null; };

// Chuyến bị chậm/hủy khách vừa xem quyền lợi: điền sẵn vào phần giảm giá khi đặt phòng (giữ trong phiên, không lưu trình duyệt).
let benefitFlight = null;
export const setBenefitFlight = (q) => { benefitFlight = q; };
export const getBenefitFlight = () => benefitFlight;
