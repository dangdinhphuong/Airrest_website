import React, { useEffect, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import { FIELD_VI, PERSON_REASON_VI, REASON_VI, awardGroups, getBenefit, limitNotice, verifyBenefit } from '../../data/subsidy';
import { describeApiError } from '../../data/user';
import { isoDate, money } from '../../lib/time';
import { getBenefitFlight } from './data';

const emptyAdult = () => ({ fullName: '', citizenId: '', age: '' });
const emptyChild = () => ({ fullName: '', age: '' });
const fit = (items, n, make) => Array.from({ length: n }, (_, i) => items[i] ?? make());
const normFlight = (v) => v.trim().toUpperCase().replace(/\s+/g, '');
const BTN = 'tw:min-h-11 tw:rounded-xl tw:px-4 tw:text-xs tw:font-bold tw:disabled:opacity-60';

export function validateBenefitPassengers(adults, children) {
  const e = {};
  adults.forEach((p, i) => {
    if (!p.fullName.trim()) e[`adult-${i}-fullName`] = 'Nhập họ tên người lớn.';
    if (!/^\d{12}$/.test(p.citizenId.trim())) e[`adult-${i}-citizenId`] = 'CCCD gồm đúng 12 chữ số.';
    if (!/^\d+$/.test(p.age.trim()) || Number(p.age) > 120) e[`adult-${i}-age`] = 'Tuổi phải là số nguyên.';
  });
  children.forEach((p, i) => {
    if (!p.fullName.trim()) e[`child-${i}-fullName`] = 'Nhập họ tên trẻ em.';
    if (!/^\d+$/.test(p.age.trim()) || Number(p.age) > 17) e[`child-${i}-age`] = 'Tuổi trẻ em từ 0 đến 17.';
  });
  return e;
}

// Payload đúng hợp đồng máy chủ (CCCD chỉ nằm trong state/yêu cầu, không ghi localStorage hay log).
export const buildBenefit = (flightCode, flightDate, adults, children) => ({
  flightCode: normFlight(flightCode), flightDate,
  passengers: [
    ...adults.map((p) => ({ type: 'ADULT', fullName: p.fullName.trim(), citizenId: p.citizenId.trim(), age: Number(p.age) })),
    ...children.map((p) => ({ type: 'CHILD', fullName: p.fullName.trim(), age: Number(p.age) })),
  ],
});

const Err = ({ children }) => children ? <span role="alert" className="tw:text-[11px] tw:font-medium tw:text-rose-700">{children}</span> : null;
const LBL = 'tw:min-w-0 tw:grid tw:content-start tw:gap-1 tw:text-xs tw:font-semibold';
function Field({ id, label, value, error, onChange, inputMode, maxLength }) {
  return <label className={LBL}>{label}<input className="tw:min-w-0 tw:w-full" data-testid={id} value={value} inputMode={inputMode} maxLength={maxLength} aria-invalid={!!error} onChange={(e) => onChange(e.target.value)} /><Err>{error}</Err></label>;
}
// Cảnh báo nổi bật khi ưu đãi thực tế thấp hơn quyền lợi; subsidy từ verify/quote/booking. payable (nếu có) = Khách thanh toán.
export function LimitNotice({ subsidy, payable = subsidy?.customerPayableVnd }) {
  const t = limitNotice(subsidy);
  return t ? <div role="alert" data-testid="benefit-limit" className="tw:mt-3 tw:rounded-xl tw:border tw:border-amber-400 tw:bg-amber-50 tw:p-3 tw:text-sm tw:font-semibold tw:text-amber-900">{t}{payable != null && <span data-testid="benefit-payable" className="tw:mt-1 tw:block">Khách thanh toán: {payable === 0 ? '0đ (không phải thanh toán)' : money(payable)}</span>}</div> : null;
}

// Kết quả theo từng người: chỉ tên + nhãn trường sai, không bao giờ hiện giá trị của sân bay.
export function PersonResults({ subsidy }) {
  return <ul data-testid="benefit-persons" className="tw:m-0 tw:grid tw:list-none tw:gap-2 tw:p-0 tw:text-xs">{subsidy.passengers.map((p) => <li key={p.index} data-testid={`person-${p.index}`} className={`tw:flex tw:gap-2 tw:rounded-lg tw:p-2 ${p.ok ? 'tw:bg-emerald-50 tw:text-emerald-900' : 'tw:bg-rose-50 tw:text-rose-800'}`}>
    {p.ok ? <Check size={14} aria-label="Hợp lệ" /> : <X size={14} aria-label="Không hợp lệ" />}
    <span><strong>{p.type === 'CHILD' ? 'Trẻ em' : 'Người lớn'} {p.fullName}</strong>{p.ok ? ` · hợp lệ${p.awardVnd ? ` · ưu đãi ${money(p.awardVnd)}` : ''}` : ` · ${PERSON_REASON_VI[p.reason] ?? 'Không hợp lệ'}${p.invalidFields?.length ? `. Sai: ${p.invalidFields.map((f) => FIELD_VI[f] ?? f).join(', ')}` : ''}`}</span>
  </li>)}</ul>;
}

export default function BookingBenefitSection({ adultsCount = 1, childrenCount = 0, initialAdultName = '', value = null, onChange, issue = null }) {
  const [flightCode, setFlightCode] = useState(() => getBenefitFlight()?.code ?? '');
  const [flightDate, setFlightDate] = useState(() => getBenefitFlight()?.date ?? isoDate(0));
  const [adults, setAdults] = useState(() => fit([], adultsCount, emptyAdult));
  const [children, setChildren] = useState(() => fit([], childrenCount, emptyChild));
  const [errors, setErrors] = useState({});
  const [check, setCheck] = useState({ s: 'idle' }); // idle | loading | done | error; done: { b: chuyến bay, subsidy?: đối chiếu từng người }
  const run = useRef(0); // sửa thông tin giữa chừng thì bỏ kết quả của lần kiểm tra cũ
  const dirty = () => { run.current += 1; setCheck({ s: 'idle' }); onChange?.(null); };

  useEffect(() => { setAdults((v) => fit(v, adultsCount, emptyAdult)); dirty(); }, [adultsCount]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setChildren((v) => fit(v, childrenCount, emptyChild)); dirty(); }, [childrenCount]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (initialAdultName) setAdults((v) => v.map((p, i) => i === 0 && !p.fullName ? { ...p, fullName: initialAdultName } : p)); }, [initialAdultName]);

  const setP = (kind, i, key, v) => {
    (kind === 'adult' ? setAdults : setChildren)((arr) => arr.map((p, j) => j === i ? { ...p, [key]: v } : p));
    setErrors((e) => ({ ...e, [`${kind}-${i}-${key}`]: undefined }));
    dirty();
  };

  // Một nút: kiểm tra chuyến bay, đối chiếu từng thành viên với chuyến đó, khớp hết thì áp dụng giảm giá luôn.
  const submit = async () => {
    const code = normFlight(flightCode);
    const e = validateBenefitPassengers(adults, children);
    setErrors(e);
    if (!code || !flightDate) { setCheck({ s: 'error', msg: 'Nhập mã chuyến bay và ngày bay.' }); return; }
    if (Object.keys(e).length) return;
    dirty();
    const id = run.current;
    setCheck({ s: 'loading' });
    try {
      const b = await getBenefit(code, flightDate);
      if (id !== run.current) return;
      if (!b.eligible) { setCheck({ s: 'done', b }); return; }
      const payload = buildBenefit(flightCode, flightDate, adults, children);
      const subsidy = await verifyBenefit(payload);
      if (id !== run.current) return;
      setCheck({ s: 'done', b, subsidy });
      if (subsidy.ok) onChange?.(payload);
    } catch (err) { if (id === run.current) setCheck({ s: 'error', msg: describeApiError(err) }); }
  };
  // Phần này nằm trong form đặt phòng: Enter ở đây là kiểm tra quyền lợi, không phải gửi đơn.
  const onKeyDown = (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); submit(); } };

  const b = check.s === 'done' ? check.b : null;
  const shown = (check.s === 'done' && check.subsidy) || issue;

  return <section data-testid="booking-benefit" onKeyDown={onKeyDown} className="tw:mt-5 tw:rounded-2xl tw:border tw:border-blue-200 tw:bg-blue-50/40 tw:p-4">
    <h3 className="tw:text-sm tw:font-bold">Giảm giá bằng tiền sân bay bồi thường</h3>
    <p className="tw:mt-1 tw:text-xs tw:text-slate-500">Chuyến bay chậm/hủy? Nhập chuyến bay và thông tin từng thành viên đúng như trên vé, khớp thì tiền bồi thường được trừ vào tiền phòng. Không bắt buộc.</p>
    <div className="tw:mt-3 tw:grid tw:gap-3 tw:sm:grid-cols-2">
      <label className={LBL}>Mã chuyến bay<input data-testid="benefit-flight" value={flightCode} placeholder="VD: VJ123" onChange={(e) => { setFlightCode(e.target.value); dirty(); }} /></label>
      <label className={LBL}>Ngày bay<input type="date" data-testid="benefit-date" value={flightDate} onChange={(e) => { setFlightDate(e.target.value); dirty(); }} /></label>
    </div>
    <div className="tw:mt-3 tw:grid tw:gap-3">
      {adults.map((p, i) => <fieldset key={`a${i}`} className="tw:grid tw:gap-3 tw:rounded-xl tw:border tw:border-slate-200 tw:bg-white tw:p-3 tw:sm:grid-cols-[2fr_2fr_1fr]"><legend className="tw:px-1 tw:text-xs tw:font-bold">Người lớn {i + 1}</legend>
        <Field id={`adult-${i}-fullName`} label="Họ và tên" value={p.fullName} error={errors[`adult-${i}-fullName`]} onChange={(v) => setP('adult', i, 'fullName', v)} />
        <Field id={`adult-${i}-citizenId`} label="CCCD" value={p.citizenId} maxLength={12} inputMode="numeric" error={errors[`adult-${i}-citizenId`]} onChange={(v) => setP('adult', i, 'citizenId', v)} />
        <Field id={`adult-${i}-age`} label="Tuổi" value={p.age} inputMode="numeric" error={errors[`adult-${i}-age`]} onChange={(v) => setP('adult', i, 'age', v)} /></fieldset>)}
      {children.map((p, i) => <fieldset key={`c${i}`} className="tw:grid tw:gap-3 tw:rounded-xl tw:border tw:border-slate-200 tw:bg-white tw:p-3 tw:sm:grid-cols-[4fr_1fr]"><legend className="tw:px-1 tw:text-xs tw:font-bold">Trẻ em {i + 1}</legend>
        <Field id={`child-${i}-fullName`} label="Họ và tên" value={p.fullName} error={errors[`child-${i}-fullName`]} onChange={(v) => setP('child', i, 'fullName', v)} />
        <Field id={`child-${i}-age`} label="Tuổi" value={p.age} inputMode="numeric" error={errors[`child-${i}-age`]} onChange={(v) => setP('child', i, 'age', v)} /></fieldset>)}
    </div>
    <button type="button" data-testid="benefit-check" onClick={submit} disabled={check.s === 'loading'} className={`${BTN} tw:mt-3 tw:w-full tw:bg-blue-600 tw:text-white tw:sm:w-auto`}>{check.s === 'loading' ? 'Đang kiểm tra…' : 'Kiểm tra và tính giảm giá'}</button>
    {check.s === 'error' && <p role="alert" className="tw:mt-3 tw:rounded-xl tw:bg-rose-50 tw:p-3 tw:text-xs tw:text-rose-700">{check.msg}</p>}
    {b && !b.eligible && <p data-testid="benefit-ineligible" className="tw:mt-3 tw:rounded-xl tw:bg-amber-50 tw:p-3 tw:text-xs tw:text-amber-900">{REASON_VI[b.reason] ?? 'Chuyến bay này chưa đủ điều kiện ưu đãi.'} Bạn vẫn đặt phòng bình thường, không có giảm giá.</p>}
    {b?.eligible && b.award && <div data-testid="benefit-eligible" className="tw:mt-3 tw:rounded-xl tw:bg-emerald-50 tw:p-3 tw:text-xs tw:text-emerald-900">
      <p className="tw:font-bold">Chuyến bay đủ điều kiện{b.flight?.delayMinutes != null ? ` (chậm ${b.flight.delayMinutes} phút)` : ''}.</p>
      <ul data-testid="benefit-award" className="tw:m-0 tw:mt-1 tw:list-none tw:p-0 tw:leading-6">{awardGroups(b.award).map((g) => <li key={g.key} data-testid={`award-${g.key}`} className={g.eligible ? '' : 'tw:text-slate-500'}>{g.label}: {g.eligible ? money(g.vnd) : 'không thuộc diện hưởng ưu đãi'}</li>)}</ul>
    </div>}
    {shown && <div data-testid={check.s === 'done' && check.subsidy ? 'benefit-result' : 'benefit-issue'} className="tw:mt-3"><PersonResults subsidy={shown} />
      {!shown.ok && <p data-testid="benefit-verdict" className="tw:mt-2 tw:text-xs tw:font-semibold tw:text-rose-700">Có người chưa khớp nên chưa giảm giá cho cả đơn. Hãy sửa thông tin, hoặc đặt phòng không giảm giá.</p>}</div>}
    {value && <p data-testid="benefit-applied" className="tw:mt-3 tw:flex tw:flex-wrap tw:items-center tw:gap-2 tw:rounded-xl tw:bg-emerald-50 tw:p-3 tw:text-xs tw:font-semibold tw:text-emerald-900">Đã khớp {value.passengers.length} người trên chuyến {value.flightCode}. Tiền giảm được trừ vào giá bên dưới.
      <button type="button" data-testid="benefit-remove" onClick={dirty} className="tw:underline">Bỏ giảm giá</button></p>}
  </section>;
}
