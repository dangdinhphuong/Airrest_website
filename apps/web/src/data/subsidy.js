import { api } from '../lib/api';
import { money } from '../lib/time';

// Ưu đãi sân bay khi đặt phòng (công khai, có giới hạn tần suất: chỉ gọi khi người dùng bấm nút).
export const getBenefit = (flightCode, flightDate) => api.get('/api/v1/subsidy/benefit', { auth: false, query: { flightCode, flightDate } }).then((r) => r.benefit);
export const verifyBenefit = (benefit) => api.post('/api/v1/subsidy/verify', benefit, { auth: false }).then((r) => r.subsidy);

export const REASON_VI = {
  FLIGHT_NOT_FOUND: 'Không tìm thấy chuyến bay này trong dữ liệu sân bay.',
  NO_POLICY: 'Sân bay của chuyến bay này chưa có chính sách ưu đãi.',
  NOT_DISRUPTED: 'Chuyến bay không bị chậm/hủy nên chưa đủ điều kiện ưu đãi.',
  BELOW_THRESHOLD: 'Chuyến bay chưa đạt ngưỡng chậm/quãng đường để được ưu đãi.',
  BUDGET_EXHAUSTED: 'Ngân sách ưu đãi của sân bay đã hết.',
};
export const PERSON_REASON_VI = {
  NOT_FOUND: 'Không tìm thấy trong dữ liệu sân bay',
  MISMATCH: 'Thông tin không khớp dữ liệu sân bay',
  ALREADY_USED: 'Đã được dùng ưu đãi cho chuyến bay này',
  NOT_ELIGIBLE: 'Nhóm tuổi này không thuộc diện hưởng ưu đãi theo chính sách; bỏ người này khỏi danh sách ưu đãi nếu vẫn muốn áp dụng cho người khác',
  COVERED_BY_PAYER: 'Hành khách đã được đơn vị chi trả sắp xếp phòng, không dùng thêm ưu đãi',
  CLAIMED: 'Đã gửi hồ sơ đòi bồi thường cho chuyến này nên không trừ thêm vào tiền phòng',
  DUPLICATE_IN_REQUEST: 'Bị nhập trùng',
};
export const FIELD_VI = { fullName: 'Họ và tên', age: 'Tuổi', gender: 'Giới tính', citizenId: 'CCCD', flightCode: 'Mã chuyến bay', type: 'Loại hành khách', benefit: 'Quyền lợi' };

// Các nhóm tuổi theo chính sách (benefit.award); nhãn tuổi lấy từ ageRules, không cố định ở giao diện.
export function awardGroups(award) {
  if (!award) return [];
  const { infantMaxAge: i = 1, childMaxAge: c = 11 } = award.ageRules || {};
  return [
    { key: 'adult', label: `Người lớn (từ ${c + 1} tuổi)`, vnd: award.adultVnd, eligible: true },
    { key: 'child', label: `Trẻ em (${i + 1}–${c} tuổi)`, vnd: award.childVnd, eligible: award.childEligible !== false },
    { key: 'infant', label: `Em bé (0–${i} tuổi)`, vnd: award.infantVnd ?? 0, eligible: !!award.infantEligible },
  ];
}

export const LIMITED_BY_VI = { ROOM_AMOUNT: 'tiền phòng thấp hơn', BOOKING_CAP: 'vượt trần mỗi đơn', BUDGET: 'ngân sách chính sách không đủ' };
// subsidy: { limitedBy, awardTotalVnd, subsidyUsedVnd } từ quote/verify/booking. Trả null khi không bị giới hạn.
export const limitNotice = (s) => (s?.limitedBy
  ? `Quyền lợi theo chính sách ${money(s.awardTotalVnd ?? 0)} nhưng thực tế được áp dụng ${money(s.subsidyUsedVnd ?? 0)} vì ${LIMITED_BY_VI[s.limitedBy] ?? 'giới hạn của chính sách'}.`
  : null);
