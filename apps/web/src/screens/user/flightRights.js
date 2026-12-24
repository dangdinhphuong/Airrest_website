// Logic thuần: mốc quyền lợi THAM KHẢO của một chuyến (kết quả lookupFlight). Không kết luận khách được hưởng gì.
import { RIGHTS } from '../../config/rights';

export function rightsRows(f) {
  if (f.status === 'ontime') return [];
  if (f.status === 'cancelled') return RIGHTS.cancel.map((r) => ({ ...r, state: null }));
  const m = f.delayMinutes;
  return RIGHTS.delay.map((r) => {
    let state = 'unknown'; // chưa biết giờ bay mới
    if (m != null) {
      const reached = r.hours < 1 ? m > r.hours * 60 : m >= r.hours * 60;
      state = !reached ? 'pending' : r.needsFault && f.cause !== 'AIRLINE' ? 'depends' : 'reached';
    }
    return { ...r, state };
  });
}

export const hoursLabel = (h) => (h === 0 ? 'Ngay khi hủy' : h < 1 ? `Trên ${h * 60} phút` : `Từ ${h} giờ`);

// Mức bồi thường ứng trước tham khảo theo độ dài chặng; null nếu chưa biết quãng đường.
export function compensationFor(distanceKm, international) {
  if (distanceKm == null) return null;
  const table = international ? RIGHTS.compensationInternational : RIGHTS.compensationDomestic;
  return table.find((t) => distanceKm < t.below) ?? null;
}

// Hạn gửi yêu cầu tính từ ngày bay (yyyy-mm-dd) -> dd/mm/yyyy.
export function claimDeadline(flightDate) {
  const d = new Date(`${flightDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + RIGHTS.deadlines.claimDays);
  return d.toISOString().slice(0, 10).split('-').reverse().join('/');
}
