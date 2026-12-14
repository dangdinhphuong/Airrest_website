// Hàm thuần cho màn chính sách ưu đãi: kiểm form, nhóm theo sân bay, tóm tắt khoản ưu đãi của đơn.
export const POLICY_STATUS = { DRAFT: ['Nháp', 'neutral'], ACTIVE: ['Đang áp dụng', 'ok'], RETIRED: ['Đã thay thế', 'neutral'] };
export const SUBSIDY_STATUS = { RESERVED: ['Giữ chỗ', 'warn'], CONSUMED: ['Đã áp dụng', 'ok'], RELEASED: ['Đã hoàn', 'neutral'] };
export const emptyTier = () => ({ minDelayMinutes: '0', minDistanceKm: '0', adultVnd: '0', childVnd: '0', infantVnd: '0' });
export const airportOption = (a) => `${a.iata} — ${a.name} (${a.city})`;
// Nhãn nhóm tuổi lấy từ chính sách (không cố định trong giao diện).
export const ageLabels = (r = {}) => {
  const { infantMaxAge: i = 1, childMaxAge: c = 11 } = r.ageRules || {};
  return { infant: `Em bé (0–${i} tuổi)`, child: `Trẻ em (${i + 1}–${c} tuổi)`, adult: `Người lớn (từ ${c + 1} tuổi)` };
};

const int = (v, max = Infinity) => (/^\d+$/.test(String(v ?? '').trim()) && Number(v) <= max ? Number(v) : null);
const opt = (v) => (String(v ?? '').trim() === '' ? { ok: true, v: null } : int(v, 1e12) === null ? { ok: false } : { ok: true, v: Number(v) });

// f: { airportCode, effectiveFrom, effectiveTo, tiers:[strings], allowCancelled, bookingCapVnd, budgetVnd, waiveServiceFee, activate }
export function checkPolicyForm(f) {
  const airportCode = String(f.airportCode || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{3,8}$/.test(airportCode)) return { ok: false, error: 'Mã sân bay gồm 3 đến 8 chữ cái hoặc số.' };
  if (!f.effectiveFrom) return { ok: false, error: 'Chọn ngày bắt đầu hiệu lực.' };
  if (f.effectiveTo && f.effectiveTo < f.effectiveFrom) return { ok: false, error: 'Ngày kết thúc phải sau ngày bắt đầu.' };
  if (!f.tiers.length || f.tiers.length > 20) return { ok: false, error: 'Cần từ 1 đến 20 mức ưu đãi.' };
  const tiers = [];
  for (const [i, t] of f.tiers.entries()) {
    const x = { minDelayMinutes: int(t.minDelayMinutes), minDistanceKm: int(t.minDistanceKm), adultVnd: int(t.adultVnd, 1e9), childVnd: int(t.childVnd, 1e9), infantVnd: int(t.infantVnd ?? '0', 1e9) };
    if (Object.values(x).some((v) => v === null)) return { ok: false, error: `Mức ${i + 1}: mọi giá trị phải là số nguyên không âm (tiền tối đa 1.000.000.000).` };
    tiers.push(x);
  }
  const cap = opt(f.bookingCapVnd); const budget = opt(f.budgetVnd);
  if (!cap.ok) return { ok: false, error: 'Trần mỗi đơn phải là số nguyên không âm hoặc để trống.' };
  if (!budget.ok) return { ok: false, error: 'Ngân sách phải là số nguyên không âm hoặc để trống.' };
  const infantMaxAge = int(f.infantMaxAge ?? '1'); const childMaxAge = int(f.childMaxAge ?? '11');
  if (infantMaxAge === null || infantMaxAge > 5) return { ok: false, error: 'Tuổi tối đa của em bé phải từ 0 đến 5.' };
  if (childMaxAge === null || childMaxAge < 1 || childMaxAge > 17) return { ok: false, error: 'Tuổi tối đa của trẻ em phải từ 1 đến 17.' };
  if (infantMaxAge >= childMaxAge) return { ok: false, error: 'Tuổi tối đa của em bé phải nhỏ hơn tuổi tối đa của trẻ em.' };
  const body = {
    airportCode, effectiveFrom: f.effectiveFrom, activate: !!f.activate,
    awardRules: { tiers, ageRules: { infantMaxAge, childMaxAge }, childEligible: f.childEligible !== false, infantEligible: !!f.infantEligible, allowCancelled: !!f.allowCancelled, bookingCapVnd: cap.v, budgetVnd: budget.v, waiveServiceFee: !!f.waiveServiceFee },
  };
  if (f.effectiveTo) body.effectiveTo = f.effectiveTo;
  return { ok: true, body };
}

// Nhóm theo sân bay (A-Z), trong nhóm: chính sách rồi phiên bản mới nhất trước.
export function groupByAirport(items) {
  const m = new Map();
  for (const p of items) m.set(p.airportCode, [...(m.get(p.airportCode) || []), p]);
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([airportCode, rows]) => ({ airportCode, rows: rows.sort((a, b) => a.policyCode.localeCompare(b.policyCode) || b.versionNo - a.versionNo) }));
}

// Số tiền đơn: ưu đãi được cấp, đã dùng, khách trả; passengers gộp theo loại.
export function summarizeSubsidy(s) {
  const by = { ADULT: 0, CHILD: 0 };
  for (const p of s.passengers || []) if (p.active !== false) by[p.passengerType] = (by[p.passengerType] || 0) + 1;
  return { adults: by.ADULT, children: by.CHILD, award: s.awardTotalVnd ?? 0, used: s.subsidyUsedVnd ?? 0, payable: s.customerPayableVnd ?? 0 };
}
