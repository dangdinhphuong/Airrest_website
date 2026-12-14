import React, { useEffect, useState } from 'react';
import { getEffectiveAirportPolicy, submitPassengerVerification } from '../../data/financeEntitlements';

const LEGAL_ENTITY_ID = '00000000-0000-4000-8000-000000000101';
const POLICY_CODE = 'AIRPORT_DISRUPTION_SUBSIDY';
const emptyAdult = () => ({ fullName: '', cccd: '', flightCode: '', age: '', gender: '' });
const emptyChild = () => ({ fullName: '', age: '', gender: '' });
const fit = (items, n, make) => Array.from({ length: n }, (_, i) => items[i] ?? make());
const normalizeFlight = (v) => v.trim().toUpperCase().replace(/\s+/g, '');

export function validateBenefitPassengers(adults, children) {
  const errors = {};
  adults.forEach((p, i) => {
    if (!p.fullName.trim()) errors[`adult-${i}-fullName`] = 'Nhập họ tên người lớn.';
    if (!/^\d{9,12}$/.test(p.cccd.trim())) errors[`adult-${i}-cccd`] = 'CCCD cần 9–12 chữ số.';
    if (!normalizeFlight(p.flightCode)) errors[`adult-${i}-flightCode`] = 'Nhập mã chuyến bay.';
    if (!Number.isInteger(Number(p.age)) || Number(p.age) < 18 || Number(p.age) > 120) errors[`adult-${i}-age`] = 'Tuổi người lớn phải từ 18 đến 120.';
    if (!p.gender) errors[`adult-${i}-gender`] = 'Chọn giới tính.';
  });
  children.forEach((p, i) => {
    if (!p.fullName.trim()) errors[`child-${i}-fullName`] = 'Nhập họ tên trẻ em.';
    if (!Number.isInteger(Number(p.age)) || Number(p.age) < 0 || Number(p.age) >= 18) errors[`child-${i}-age`] = 'Tuổi trẻ em phải từ 0 đến 17.';
    if (!p.gender) errors[`child-${i}-gender`] = 'Chọn giới tính.';
  });
  return errors;
}

function Field({ id, label, value, error, onChange, inputMode }) {
  return <label className="tw:min-w-0 tw:grid tw:content-start tw:gap-1 tw:text-xs tw:font-semibold">{label}<input className="tw:min-w-0 tw:w-full" data-testid={id} value={value} inputMode={inputMode} onChange={(e) => onChange(e.target.value)} />{error && <span role="alert" className="tw:text-[11px] tw:font-medium tw:leading-4 tw:text-rose-700">{error}</span>}</label>;
}

function Gender({ id, value, error, onChange }) {
  return <label className="tw:min-w-0 tw:grid tw:content-start tw:gap-1 tw:text-xs tw:font-semibold">Giới tính<select className="tw:min-w-0 tw:w-full" data-testid={id} value={value} onChange={(e) => onChange(e.target.value)}><option value="">Chọn</option><option value="MALE">Nam</option><option value="FEMALE">Nữ</option><option value="OTHER">Khác</option></select>{error && <span role="alert" className="tw:text-[11px] tw:font-medium tw:leading-4 tw:text-rose-700">{error}</span>}</label>;
}

export default function BookingBenefitSection({ airportCode, adultsCount, childrenCount, initialAdultName = '' }) {
  const [enabled, setEnabled] = useState(false);
  const [airline, setAirline] = useState('');
  const [adults, setAdults] = useState(() => fit([], adultsCount, emptyAdult));
  const [children, setChildren] = useState(() => fit([], childrenCount, emptyChild));
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);
  const [apiError, setApiError] = useState('');

  useEffect(() => setAdults((v) => fit(v, adultsCount, emptyAdult)), [adultsCount]);
  useEffect(() => setChildren((v) => fit(v, childrenCount, emptyChild)), [childrenCount]);
  useEffect(() => {
    if (initialAdultName) setAdults((v) => v.map((p, i) => i === 0 && !p.fullName ? { ...p, fullName: initialAdultName } : p));
  }, [initialAdultName]);

  const setPassenger = (kind, i, key, value) => {
    const setter = kind === 'adult' ? setAdults : setChildren;
    setter((v) => v.map((p, j) => j === i ? { ...p, [key]: value } : p));
    setErrors((v) => ({ ...v, [`${kind}-${i}-${key}`]: undefined }));
    setPreview(null);
  };

  const apply = async () => {
    const nextErrors = validateBenefitPassengers(adults, children);
    if (!airline.trim()) nextErrors.airline = 'Nhập hãng bay.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    setBusy(true);
    setApiError('');
    try {
      const now = new Date();
      const { policy } = await getEffectiveAirportPolicy({ legalEntityId: LEGAL_ENTITY_ID, airportCode, policyCode: POLICY_CODE, at: now });
      const applied = [];
      for (const [i, p] of adults.entries()) {
        const passengerRef = `SYN-PAX-BOOKING-A${i + 1}-${normalizeFlight(p.flightCode)}`.slice(0, 200);
        const { verification } = await submitPassengerVerification({
          legalEntityId: LEGAL_ENTITY_ID,
          policyVersionId: policy.id,
          passengerRef,
          airportCode,
          status: 'REVIEW_REQUIRED',
          requestKey: `booking-benefit-${now.getTime()}-${i + 1}`,
          verifiedAt: now.toISOString(),
          evidence: { synthetic: true, flightCode: normalizeFlight(p.flightCode), airline: airline.trim(), age: Number(p.age), gender: p.gender, identityProvided: true },
          provenance: { synthetic: true, source: 'BookingBenefitSection' },
        });
        applied.push({ id: verification.id, name: p.fullName.trim(), flightCode: normalizeFlight(p.flightCode) });
      }
      setPreview({ airportCode, airline: airline.trim(), adults: applied, children: children.map((p) => ({ name: p.fullName.trim(), age: Number(p.age) })) });
    } catch (err) {
      setApiError(err?.message || 'Không thể gửi yêu cầu quyền lợi lúc này.');
    } finally {
      setBusy(false);
    }
  };

  return <section data-testid="booking-benefit" className="tw:mt-5 tw:rounded-2xl tw:border tw:border-blue-200 tw:bg-blue-50/40 tw:p-4">
    <label className="tw:flex tw:items-center tw:gap-2 tw:text-sm tw:font-bold"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />Quyền lợi sân bay / hãng bay</label>
    <p className="tw:mt-1 tw:text-xs tw:text-slate-500">Sân bay {airportCode}. Quyền lợi được gửi vào luồng entitlement hiện có và chưa làm thay đổi tổng tiền booking.</p>
    {enabled && <div className="tw:mt-4 tw:grid tw:gap-3">
      <div className="tw:max-w-xl"><Field id="benefit-airline" label="Hãng bay" value={airline} error={errors.airline} onChange={(v) => { setAirline(v); setErrors((x) => ({ ...x, airline: undefined })); }} /></div>
      {adults.map((p, i) => <fieldset key={i} className="tw:grid tw:min-w-0 tw:gap-3 tw:rounded-xl tw:border tw:bg-white tw:p-3 tw:sm:grid-cols-2 tw:lg:grid-cols-[minmax(220px,1.55fr)_minmax(160px,1fr)_minmax(150px,0.95fr)_minmax(76px,0.42fr)_minmax(132px,0.72fr)] tw:lg:items-start"><legend className="tw:px-1 tw:text-xs tw:font-bold">Người lớn {i + 1}</legend><Field id={`adult-${i}-fullName`} label="Họ và tên" value={p.fullName} error={errors[`adult-${i}-fullName`]} onChange={(v) => setPassenger('adult', i, 'fullName', v)} /><Field id={`adult-${i}-cccd`} label="CCCD" value={p.cccd} error={errors[`adult-${i}-cccd`]} inputMode="numeric" onChange={(v) => setPassenger('adult', i, 'cccd', v)} /><Field id={`adult-${i}-flightCode`} label="Mã chuyến bay" value={p.flightCode} error={errors[`adult-${i}-flightCode`]} onChange={(v) => setPassenger('adult', i, 'flightCode', v)} /><Field id={`adult-${i}-age`} label="Tuổi" value={p.age} error={errors[`adult-${i}-age`]} inputMode="numeric" onChange={(v) => setPassenger('adult', i, 'age', v)} /><Gender id={`adult-${i}-gender`} value={p.gender} error={errors[`adult-${i}-gender`]} onChange={(v) => setPassenger('adult', i, 'gender', v)} /></fieldset>)}
      {children.map((p, i) => <fieldset key={i} className="tw:grid tw:min-w-0 tw:gap-3 tw:rounded-xl tw:border tw:bg-white tw:p-3 tw:sm:grid-cols-2 tw:lg:grid-cols-[minmax(0,1.6fr)_minmax(100px,0.5fr)_minmax(140px,0.8fr)] tw:lg:items-start"><legend className="tw:px-1 tw:text-xs tw:font-bold">Trẻ em {i + 1}</legend><Field id={`child-${i}-fullName`} label="Họ và tên" value={p.fullName} error={errors[`child-${i}-fullName`]} onChange={(v) => setPassenger('child', i, 'fullName', v)} /><Field id={`child-${i}-age`} label="Tuổi" value={p.age} error={errors[`child-${i}-age`]} inputMode="numeric" onChange={(v) => setPassenger('child', i, 'age', v)} /><Gender id={`child-${i}-gender`} value={p.gender} error={errors[`child-${i}-gender`]} onChange={(v) => setPassenger('child', i, 'gender', v)} /></fieldset>)}
      <div className="tw:flex tw:justify-end"><button type="button" data-testid="benefit-apply" disabled={busy} onClick={apply} className="tw:min-h-11 tw:w-full tw:rounded-xl tw:bg-blue-600 tw:px-5 tw:text-sm tw:font-bold tw:text-white tw:disabled:opacity-60 tw:sm:w-auto">{busy ? 'Đang áp dụng…' : 'Áp dụng quyền lợi'}</button></div>
      {apiError && <p role="alert" className="tw:text-xs tw:text-rose-700">{apiError}</p>}
      {preview && <div data-testid="benefit-preview" className="tw:rounded-xl tw:bg-emerald-50 tw:p-3 tw:text-xs tw:text-emerald-900"><strong>Đã ghi nhận quyền lợi để xét duyệt</strong><p>{preview.airportCode} · {preview.airline}</p>{preview.adults.map((p) => <p key={p.id}>{p.name} · {p.flightCode}</p>)}{preview.children.map((p, i) => <p key={i}>{p.name} · {p.age} tuổi</p>)}</div>}
    </div>}
  </section>;
}
