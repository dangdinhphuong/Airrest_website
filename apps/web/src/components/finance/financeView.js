// Hàm thuần cho màn Công nợ & dòng tiền (không tính lại nghĩa vụ: chỉ nhãn, lọc, thông báo lỗi).
export const DIRECTION = { RECEIVABLE: 'Phải thu (sân bay/đơn vị chi trả)', PAYABLE: 'Phải trả khách sạn' };
export const STATE = { EXPECTED: ['Dự kiến', 'warn'], CONFIRMED: ['Chính thức', 'ok'], CANCELLED: ['Đã hủy', 'neutral'] };
export const COLLECTION = { REPORTED: ['Chờ xác minh', 'warn'], VERIFIED: ['Đã xác minh', 'ok'], REJECTED: ['Đã từ chối', 'error'] };
export const DIRECT_NOTE = 'Khoản khách chưa trả trực tiếp không phải công nợ của AIRREST: khách trả trực tiếp tại khách sạn thì AIRREST chỉ nợ phần do đơn vị chi trả tài trợ; phần còn thiếu vẫn là nghĩa vụ của khách với khách sạn.';

// Bỏ tham số rỗng, cắt khoảng trắng.
export const cleanQuery = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]).filter(([, v]) => v !== '' && v != null));

const ERR = {
  DIRECT_COLLECTION_ALREADY_DECIDED: 'Khoản thu này đã được xử lý trước đó. Hãy tải lại danh sách.',
  NOT_DIRECT_PAYMENT: 'Đơn này không thanh toán trực tiếp tại khách sạn.',
  BOOKING_NOT_COLLECTABLE: 'Đơn này chưa ở trạng thái có thể ghi nhận thu tiền trực tiếp.',
};
const vnd = (n) => `${new Intl.NumberFormat('vi-VN').format(n)}đ`;
export function financeErr(e) {
  if (e?.code === 'DIRECT_COLLECTION_EXCEEDS_DUE') {
    const d = e.details || {};
    return `Số tiền vượt phần khách phải trả trực tiếp (phải thu ${vnd(d.dueVnd ?? 0)}, đã ghi nhận ${vnd(d.recordedVnd ?? 0)}).`;
  }
  return ERR[e?.code] || null;
}

// Kiểm tra form báo thu tiền trực tiếp; trả { ok, error?, body? }.
export function checkReport({ bookingId, amount, reference, note }) {
  const n = Number(String(amount ?? '').replace(/[.,\s]/g, ''));
  if (!bookingId) return { ok: false, error: 'Hãy chọn đơn đặt phòng.' };
  if (!Number.isInteger(n) || n <= 0) return { ok: false, error: 'Số tiền phải là số nguyên dương.' };
  return { ok: true, body: { bookingId, amountVnd: n, ...(reference?.trim() && { reference: reference.trim() }), ...(note?.trim() && { note: note.trim() }) } };
}
