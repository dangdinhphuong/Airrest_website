import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, X } from 'lucide-react';
import { FIELD_VI, PERSON_REASON_VI, REASON_VI, awardGroups, getBenefit, limitNotice, verifyBenefit } from '../../data/subsidy';
import { describeApiError } from '../../data/user';
import { isoDate, money } from '../../lib/time';
import { getBenefitFlight } from './data';

const emptyAdult = (flightCode) => ({ fullName: '', citizenId: '', flightCode, age: '', gender: '' });
const emptyChild = () => ({ fullName: '', age: '', gender: '' });
const fit = (items, n, make) => Array.from({ length: n }, (_, i) => items[i] ?? make());
const normFlight = (v) => v.trim().toUpperCase().replace(/\s+/g, '');
const BTN = 'tw:min-h-11 tw:rounded-xl tw:px-4 tw:text-xs tw:font-bold tw:disabled:opacity-60';

export function validateBenefitPassengers(adults, children) {
  const e = {};
  adults.forEach((p, i) => {
    if (!p.fullName.trim()) e[`adult-${i}-fullName`] = 'Nhập họ tên người lớn.';
    if (!/^\d{12}$/.test(p.citizenId.trim())) e[`adult-${i}-citizenId`] = 'CCCD gồm đúng 12 chữ số.';
    if (!normFlight(p.flightCode)) e[`adult-${i}-flightCode`] = 'Nhập mã chuyến bay.';
    if (!/^\d+$/.test(p.age.trim()) || Number(p.age) > 120) e[`adult-${i}-age`] = 'Tuổi phải là số nguyên.';
    if (!p.gender) e[`adult-${i}-gender`] = 'Chọn giới tính.';
  });
  children.forEach((p, i) => {
    if (!p.fullName.trim()) e[`child-${i}-fullName`] = 'Nhập họ tên trẻ em.';
    if (!/^\d+$/.test(p.age.trim()) || Number(p.age) > 17) e[`child-${i}-age`] = 'Tuổi trẻ em từ 0 đến 17.';
    if (!p.gender) e[`child-${i}-gender`] = 'Chọn giới tính.';
  });
  return e;
}

// Payload đúng hợp đồng máy chủ (CCCD chỉ nằm trong state/yêu cầu, không ghi localStorage hay log).
export const buildBenefit = (flightCode, flightDate, adults, children) => ({
  flightCode: normFlight(flightCode), flightDate,
  passengers: [
    ...adults.map((p) => ({ type: 'ADULT', fullName: p.fullName.trim(), citizenId: p.citizenId.trim(), flightCode: normFlight(p.flightCode), age: Number(p.age), gender: p.gender })),
    ...children.map((p) => ({ type: 'CHILD', fullName: p.fullName.trim(), age: Number(p.age), gender: p.gender })),
  ],
});

const Err = ({ children }) => children ? <span role="alert" className="tw:text-[11px] tw:font-medium tw:text-rose-700">{children}</span> : null;
const LBL = 'tw:min-w-0 tw:grid tw:content-start tw:gap-1 tw:text-xs tw:font-semibold';
function Field({ id, label, value, error, onChange, inputMode, maxLength }) {
  return <label className={LBL}>{label}<input className="tw:min-w-0 tw:w-full" data-testid={id} value={value} inputMode={inputMode} maxLength={maxLength} aria-invalid={!!error} onChange={(e) => onChange(e.target.value)} /><Err>{error}</Err></label>;
}
function Gender({ id, value, error, onChange }) {
  return <label className={LBL}>Giới tính<select className="tw:min-w-0 tw:w-full" data-testid={id} value={value} aria-invalid={!!error} onChange={(e) => onChange(e.target.value)}><option value="">Chọn</option><option value="MALE">Nam</option><option value="FEMALE">Nữ</option></select><Err>{error}</Err></label>;
}

// Cảnh báo nổi bật khi ưu đãi thực tế thấp hơn quyền lợi; subsidy từ verify/quote/booking. payable (nếu có) = Khách thanh toán.
export function LimitNotice({ subsidy, payable = subsidy?.customerPayableVnd }) {
  const t = limitNotice(subsidy);
  return t ? <div role="alert" data-testid="benefit-limit" className="tw:mt-3 tw:rounded-xl tw:border tw:border-amber-400 tw:bg-amber-50 tw:p-3 tw:text-sm tw:font-semibold tw:text-amber-900">{t}{payable != null && <span data-testid="benefit-payable" className="tw:mt-1 tw:block">Khách thanh toán: {payable === 0 ? '0đ (không phải thanh toán)' : money(payable)}</span>}</div> : null;
}

// Kết quả theo từng người: chỉ tên + nhãn trường sai, không bao giờ hiện giá trị của sân bay.
export function PersonResults({ subsidy }) {
  return <ul data-testid="benefit-persons" className="tw:grid tw:gap-2 tw:text-xs">{subsidy.passengers.map((p) => <li key={p.index} data-testid={`person-${p.index}`} className={`tw:flex tw:gap-2 tw:rounded-lg tw:p-2 ${p.ok ? 'tw:bg-emerald-50 tw:text-emerald-900' : 'tw:bg-rose-50 tw:text-rose-800'}`}>
    {p.ok ? <Check size={14} aria-label="Hợp lệ" /> : <X size={14} aria-label="Không hợp lệ" />}
    <span><strong>{p.type === 'CHILD' ? 'Trẻ em' : 'Người lớn'} {p.fullName}</strong>{p.ok ? ` · hợp lệ${p.awardVnd ? ` · ưu đãi ${money(p.awardVnd)}` : ''}` : ` · ${PERSON_REASON_VI[p.reason] ?? 'Không hợp lệ'}${p.invalidFields?.length ? `. Sai: ${p.invalidFields.map((f) => FIELD_VI[f] ?? f).join(', ')}` : ''}`}</span>
  </li>)}</ul>;
}

export default function BookingBenefitSection({ adultsCount = 1, childrenCount = 0, initialAdultName = '', value = null, onChange, issue = null }) {
  const [flightCode, setFlightCode] = useState(() => getBenefitFlight()?.code ?? '');
  const [flightDate, setFlightDate] = useState(() => getBenefitFlight()?.date ?? isoDate(0));
  const [open, setOpen] = useState(false);
  const [check, setCheck] = useState({ s: 'idle' }); // idle | loading | ok | error
  const [adults, setAdults] = useState(() => fit([], adultsCount, () => emptyAdult('')));
  const [children, setChildren] = useState(() => fit([], childrenCount, emptyChild));
  const [errors, setErrors] = useState({});
  const [verify, setVerify] = useState({ s: 'idle' }); // idle | loading | done | error
  const dirty = () => { setVerify({ s: 'idle' }); onChange?.(null); };

  useEffect(() => { setAdults((v) => fit(v, adultsCount, () => emptyAdult(normFlight(flightCode)))); dirty(); }, [adultsCount]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setChildren((v) => fit(v, childrenCount, emptyChild)); dirty(); }, [childrenCount]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (initialAdultName) setAdults((v) => v.map((p, i) => i === 0 && !p.fullName ? { ...p, fullName: initialAdultName } : p)); }, [initialAdultName]);
  useEffect(() => { if (issue) setOpen(true); }, [issue]);

  const setP = (kind, i, key, v) => {
    (kind === 'adult' ? setAdults : setChildren)((arr) => arr.map((p, j) => j === i ? { ...p, [key]: v } : p));
    setErrors((e) => ({ ...e, [`${kind}-${i}-${key}`]: undefined }));
    dirty();
  };

  const runCheck = async () => {
    const code = normFlight(flightCode);
    if (!code || !flightDate) { setCheck({ s: 'error', msg: 'Nhập mã chuyến bay và ngày bay.' }); return; }
    setOpen(true); setCheck({ s: 'loading' }); dirty();
    try {
      const b = await getBenefit(code, flightDate);
      setCheck({ s: 'ok', b });
      if (b.eligible) setAdults((v) => v.map((p) => ({ ...p, flightCode: p.flightCode || code })));
    } catch (err) { setCheck({ s: 'error', msg: describeApiError(err) }); }
  };

  const runVerify = async () => {
    const e = validateBenefitPassengers(adults, children);
    setErrors(e);
    if (Object.keys(e).length) return;
    setVerify({ s: 'loading' });
    try { setVerify({ s: 'done', subsidy: await verifyBenefit(buildBenefit(flightCode, flightDate, adults, children)) }); }
    catch (err) { setVerify({ s: 'error', msg: describeApiError(err) }); }
  };

  const apply = () => { onChange?.(buildBenefit(flightCode, flightDate, adults, children)); setOpen(false); };
  const b = check.s === 'ok' ? check.b : null;
  const subsidy = verify.s === 'done' ? verify.subsidy : null;
  const shown = subsidy ?? (open ? issue : null);

  return <section data-testid="booking-benefit" className="tw:mt-5 tw:rounded-2xl tw:border tw:border-blue-200 tw:bg-blue-50/40 tw:p-4">
    <h3 className="tw:text-sm tw:font-bold">Giảm giá bằng tiền sân bay bồi thường</h3>
    <p className="tw:mt-1 tw:text-xs tw:text-slate-500">Chuyến bay chậm/hủy? Nhập chuyến bay và thông tin từng thành viên (họ tên, CCCD, tuổi) để tiền bồi thường được trừ thẳng vào tiền phòng. Không bắt buộc.</p>
    <div className="tw:mt-3 tw:grid tw:gap-3 tw:sm:grid-cols-[1fr_1fr_auto] tw:sm:items-end">
      <label className={LBL}>Mã chuyến bay<input data-testid="benefit-flight" value={flightCode} placeholder="VD: VJ123" onChange={(e) => { setFlightCode(e.target.value); dirty(); setCheck({ s: 'idle' }); }} /></label>
      <label className={LBL}>Ngày bay<input type="date" data-testid="benefit-date" value={flightDate} onChange={(e) => { setFlightDate(e.target.value); dirty(); setCheck({ s: 'idle' }); }} /></label>
      <button type="button" data-testid="benefit-check" onClick={runCheck} disabled={check.s === 'loading'} className={`${BTN} tw:bg-blue-600 tw:text-white`}>Kiểm tra quyền lợi</button>
    </div>
    {check.s === 'error' && !open && <p role="alert" className="tw:mt-2 tw:text-xs tw:text-rose-700">{check.msg}</p>}
    {value && <p data-testid="benefit-applied" className="tw:mt-3 tw:flex tw:flex-wrap tw:items-center tw:gap-2 tw:rounded-xl tw:bg-emerald-50 tw:p-3 tw:text-xs tw:font-semibold tw:text-emerald-900">Đã xác minh {value.passengers.length} người cho chuyến {value.flightCode}. Ưu đãi sẽ trừ vào giá bên dưới.
      <button type="button" onClick={() => setOpen(true)} className="tw:underline">Xem/Sửa</button>
      <button type="button" data-testid="benefit-remove" onClick={() => { onChange?.(null); setVerify({ s: 'idle' }); }} className="tw:underline">Bỏ ưu đãi</button></p>}
    {!value && issue && !open && <div data-testid="benefit-issue" className="tw:mt-3 tw:rounded-xl tw:bg-rose-50 tw:p-3 tw:text-xs tw:text-rose-800"><p className="tw:font-semibold">Ưu đãi chưa được áp dụng cho đơn này. Bạn có thể sửa thông tin hoặc đặt phòng không dùng ưu đãi.</p><PersonResults subsidy={issue} /><button type="button" onClick={() => setOpen(true)} className="tw:mt-2 tw:underline">Sửa thông tin</button></div>}
    {open && createPortal(<div role="dialog" aria-modal="true" aria-label="Quyền lợi sân bay" data-testid="benefit-modal" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } }} className="tw:fixed tw:inset-0 tw:z-[110] tw:grid tw:place-items-center tw:bg-slate-950/75 tw:p-3">
      <div className="tw:max-h-[92dvh] tw:w-full tw:max-w-3xl tw:overflow-y-auto tw:rounded-3xl tw:bg-white tw:p-5 tw:shadow-2xl">
        <button type="button" autoFocus aria-label="Đóng" onClick={() => setOpen(false)} className="tw:float-right tw:grid tw:size-11 tw:place-items-center tw:rounded-full tw:bg-slate-100"><X size={18} /></button>
        <h2 className="tw:text-lg tw:font-bold">Quyền lợi sân bay cho chuyến {normFlight(flightCode) || '…'}</h2>
        {check.s === 'loading' && <p role="status" className="tw:mt-4 tw:text-sm tw:text-slate-500">Đang kiểm tra chuyến bay…</p>}
        {check.s === 'error' && <p role="alert" className="tw:mt-4 tw:rounded-xl tw:bg-rose-50 tw:p-3 tw:text-sm tw:text-rose-700">{check.msg}</p>}
        {check.s === 'idle' && <p className="tw:mt-4 tw:text-sm tw:text-slate-500">Nhập mã chuyến bay, ngày bay rồi bấm “Kiểm tra quyền lợi”.</p>}
        {b && !b.eligible && <p data-testid="benefit-ineligible" className="tw:mt-4 tw:rounded-xl tw:bg-amber-50 tw:p-3 tw:text-sm tw:text-amber-900">{REASON_VI[b.reason] ?? 'Chuyến bay này chưa đủ điều kiện ưu đãi.'} Bạn vẫn đặt phòng bình thường, không có ưu đãi.</p>}
        {b?.eligible && <>
          <div data-testid="benefit-eligible" className="tw:mt-4 tw:rounded-xl tw:bg-emerald-50 tw:p-4 tw:text-sm tw:text-emerald-900">
            <p className="tw:font-bold">Chuyến bay đủ điều kiện ưu đãi.</p>
            <ul className="tw:mt-1 tw:text-xs tw:leading-6">
              {b.flight?.status && <li>Trạng thái chuyến bay: {b.flight.status}</li>}
              {b.flight?.delayMinutes != null && <li>Chậm: {b.flight.delayMinutes} phút</li>}
              {b.flight?.distanceKm != null && <li>Quãng đường: {b.flight.distanceKm} km</li>}
            </ul>
            {b.award && <ul data-testid="benefit-award" className="tw:mt-2 tw:text-xs tw:leading-6">{awardGroups(b.award).map((g) => <li key={g.key} data-testid={`award-${g.key}`} className={g.eligible ? '' : 'tw:text-slate-500'}>{g.label}: {g.eligible ? money(g.vnd) : 'không thuộc diện hưởng ưu đãi'}</li>)}
              <li className="tw:text-slate-500">Ưu đãi thực tế không vượt quá tiền phòng, trần mỗi đơn và ngân sách của chính sách.</li></ul>}
          </div>
          <p className="tw:mt-4 tw:text-xs tw:text-slate-500">Nhập thông tin từng hành khách đúng như trên vé để đối chiếu với dữ liệu sân bay. Chỉ cần một người sai thì ưu đãi không áp dụng cho cả đơn.</p>
          <div className="tw:mt-3 tw:grid tw:gap-3">
            {adults.map((p, i) => <fieldset key={`a${i}`} className="tw:grid tw:gap-3 tw:rounded-xl tw:border tw:p-3 tw:sm:grid-cols-2 tw:lg:grid-cols-5"><legend className="tw:px-1 tw:text-xs tw:font-bold">Người lớn {i + 1}</legend>
              <Field id={`adult-${i}-fullName`} label="Họ và tên" value={p.fullName} error={errors[`adult-${i}-fullName`]} onChange={(v) => setP('adult', i, 'fullName', v)} />
              <Field id={`adult-${i}-citizenId`} label="CCCD" value={p.citizenId} maxLength={12} inputMode="numeric" error={errors[`adult-${i}-citizenId`]} onChange={(v) => setP('adult', i, 'citizenId', v)} />
              <Field id={`adult-${i}-flightCode`} label="Mã chuyến bay" value={p.flightCode} error={errors[`adult-${i}-flightCode`]} onChange={(v) => setP('adult', i, 'flightCode', v)} />
              <Field id={`adult-${i}-age`} label="Tuổi" value={p.age} inputMode="numeric" error={errors[`adult-${i}-age`]} onChange={(v) => setP('adult', i, 'age', v)} />
              <Gender id={`adult-${i}-gender`} value={p.gender} error={errors[`adult-${i}-gender`]} onChange={(v) => setP('adult', i, 'gender', v)} /></fieldset>)}
            {children.map((p, i) => <fieldset key={`c${i}`} className="tw:grid tw:gap-3 tw:rounded-xl tw:border tw:p-3 tw:sm:grid-cols-3"><legend className="tw:px-1 tw:text-xs tw:font-bold">Trẻ em {i + 1}</legend>
              <Field id={`child-${i}-fullName`} label="Họ và tên" value={p.fullName} error={errors[`child-${i}-fullName`]} onChange={(v) => setP('child', i, 'fullName', v)} />
              <Field id={`child-${i}-age`} label="Tuổi" value={p.age} inputMode="numeric" error={errors[`child-${i}-age`]} onChange={(v) => setP('child', i, 'age', v)} />
              <Gender id={`child-${i}-gender`} value={p.gender} error={errors[`child-${i}-gender`]} onChange={(v) => setP('child', i, 'gender', v)} /></fieldset>)}
          </div>
          {verify.s === 'error' && <p role="alert" className="tw:mt-3 tw:text-xs tw:text-rose-700">{verify.msg}</p>}
          {shown && <div className="tw:mt-3"><PersonResults subsidy={shown} /><LimitNotice subsidy={shown} />
            <p data-testid="benefit-verdict" className={`tw:mt-2 tw:text-xs tw:font-semibold ${shown.ok ? 'tw:text-emerald-700' : 'tw:text-rose-700'}`}>{shown.ok ? 'Tất cả hành khách hợp lệ.' : 'Có người chưa khớp nên ưu đãi không áp dụng cho cả đơn. Hãy sửa thông tin hoặc đặt phòng không dùng ưu đãi.'}</p></div>}
          <div className="tw:mt-4 tw:flex tw:flex-wrap tw:justify-end tw:gap-2">
            <button type="button" onClick={() => { onChange?.(null); setOpen(false); }} className={`${BTN} tw:border tw:border-slate-300`}>Đặt không dùng ưu đãi</button>
            <button type="button" data-testid="benefit-verify" disabled={verify.s === 'loading'} onClick={runVerify} className={`${BTN} tw:bg-blue-600 tw:text-white`}>{verify.s === 'loading' ? 'Đang xác minh…' : 'Xác minh với dữ liệu sân bay'}</button>
            {subsidy?.ok && <button type="button" data-testid="benefit-apply" onClick={apply} className={`${BTN} tw:bg-emerald-600 tw:text-white`}>Áp dụng ưu đãi</button>}
          </div>
        </>}
        {check.s !== 'ok' && check.s !== 'loading' && <div className="tw:mt-4 tw:text-right"><button type="button" onClick={() => setOpen(false)} className={`${BTN} tw:border tw:border-slate-300`}>Đóng</button></div>}
      </div>
    </div>, document.body)}
  </section>;
}
