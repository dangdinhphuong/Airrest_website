import React, { useEffect, useState } from 'react';
import { Check, ExternalLink, Hotel, Phone, Send } from 'lucide-react';
import { useApp } from '../../state/store';
import { RIGHTS } from '../../config/rights';
import { airlineOf } from '../../config/airlines';
import { createClaim, describeApiError, listAirports } from '../../data/user';
import { fmtDuration } from '../../lib/time';
import { RequiredMark } from '../../components/ui';
import { setBenefitFlight, setTicketPrefill } from './data';
import { claimDeadline, compensationFor, hoursLabel, rightsRows } from './flightRights';

const STATE = {
  reached: ['Đã tới mốc', 'tw:bg-emerald-100 tw:text-emerald-800'],
  depends: ['Tùy nguyên nhân', 'tw:bg-amber-100 tw:text-amber-900'],
  pending: ['Chưa tới mốc', 'tw:bg-slate-100 tw:text-slate-600'],
  unknown: ['Chờ giờ bay mới', 'tw:bg-slate-100 tw:text-slate-600'],
};
const CAUSE = { AIRLINE: 'Do hãng bay', FORCE: 'Bất khả kháng (thời tiết, an ninh…)', UNKNOWN: 'Chưa rõ nguyên nhân' };
const REQUESTS = [['COMPENSATION', 'Bồi thường ứng trước'], ['REFUND', 'Hoàn vé'], ['CARE_REIMBURSEMENT', 'Hoàn chi phí ăn uống'], ['ACCOMMODATION', 'Chỗ nghỉ / chi phí lưu trú']];
const BTN = 'tw:flex tw:min-h-11 tw:items-center tw:justify-center tw:gap-2 tw:rounded-xl tw:px-4 tw:text-xs tw:font-bold';
const PRIMARY = `${BTN} tw:bg-blue-600 tw:text-white tw:disabled:opacity-60`;
const SECONDARY = `${BTN} tw:border tw:border-blue-200 tw:bg-white tw:text-blue-700`;
const FIELD = 'tw:grid tw:gap-1.5 tw:text-[13px] tw:font-semibold tw:text-slate-700';

// Số giờ chậm, mốc quyền lợi tham khảo, liên hệ hãng và gửi hồ sơ nhờ Airrest. `f` = kết quả lookupFlight / toFlightView.
export default function FlightRights({ flight: f, onStays, onDone }) {
  const [view, setView] = useState('rights'); // rights | contact | claim
  const [vn, setVn] = useState(null); // mã sân bay Việt Nam, để biết chặng quốc tế
  useEffect(() => { let live = true; listAirports().then((a) => live && setVn(a.map((x) => x.iata))).catch(() => {}); return () => { live = false; }; }, []);

  if (f.status === 'ontime') {
    return <div className="tw:p-5"><p className="tw:text-sm tw:text-slate-600">Chuyến bay đang đúng giờ nên chưa phát sinh mốc quyền lợi nào.</p>{onStays && <button type="button" className={`${SECONDARY} tw:mt-3`} onClick={onStays}><Hotel size={15} /> Tìm khách sạn gần sân bay</button>}</div>;
  }
  const cancelled = f.status === 'cancelled';
  const international = !!(vn && f.dest && !vn.includes(f.dest));
  const comp = vn && f.dest ? compensationFor(f.distanceKm, international) : null;
  const airline = airlineOf(f.code);

  return (
    <div className="tw:space-y-4 tw:p-5" data-testid="flight-rights">
      <div className="tw:rounded-2xl tw:bg-amber-50 tw:p-4 tw:text-center">
        <p className="tw:text-2xl tw:font-extrabold tw:text-amber-900" data-testid="delay-total">{cancelled ? 'Chuyến bay đã bị hủy' : f.delayMinutes != null ? `Trễ ${fmtDuration(f.delayMinutes)}` : 'Trễ, chưa có giờ bay mới'}</p>
        <p className="tw:mt-1 tw:text-xs tw:text-amber-900">
          {!cancelled && f.newTime && `Giờ cũ ${f.schedTime} → giờ mới ${f.newTime} · `}Lý do: {CAUSE[f.cause] ?? CAUSE.UNKNOWN} · Cập nhật lúc {f.updatedAt}
        </p>
      </div>

      {view === 'claim' ? <ClaimForm flight={f} onBack={() => setView('rights')} onDone={onDone} /> : (
        <>
          <div className="tw:flex tw:flex-wrap tw:gap-2">
            {onStays && <button type="button" className={PRIMARY} onClick={() => { setBenefitFlight({ code: f.code, date: f.flightDate }); onStays(); }}><Hotel size={15} /> Tìm nơi nghỉ</button>}
            <button type="button" className={SECONDARY} aria-expanded={view === 'contact'} onClick={() => setView(view === 'contact' ? 'rights' : 'contact')}><Phone size={15} /> Liên hệ hãng</button>
            <button type="button" className={SECONDARY} onClick={() => setView('claim')} data-testid="claim-open"><Send size={15} /> Nhờ Airrest yêu cầu quyền lợi</button>
          </div>

          {view === 'contact' && (
            <div className="tw:rounded-2xl tw:border tw:border-blue-200 tw:bg-blue-50 tw:p-4 tw:text-xs tw:leading-6 tw:text-slate-700" data-testid="airline-contact">
              {airline ? (
                <>
                  <p className="tw:font-bold">{airline.name}: <a className="tw:text-blue-700 tw:underline" href={`tel:${airline.phone.replace(/\s/g, '')}`}>{airline.phone}</a></p>
                  <p><a className="tw:inline-flex tw:items-center tw:gap-1 tw:text-blue-700 tw:underline" href={airline.url} target="_blank" rel="noreferrer noopener">Trang chính thức của hãng <ExternalLink size={12} /></a></p>
                  {!airline.verified && <p className="tw:text-slate-500">Hãy đối chiếu số tổng đài trên trang chính thức trước khi gọi.</p>}
                </>
              ) : <p>Chưa có kênh liên hệ cho hãng này. Hãy tới quầy của hãng tại sân bay.</p>}
              <p>Đang ở sân bay: tới quầy của hãng và giữ lại thẻ lên tàu, hóa đơn ăn ở.</p>
            </div>
          )}

          <ul className="tw:m-0 tw:list-none tw:space-y-2 tw:p-0" aria-label="Quyền lợi theo mốc">
            {rightsRows(f).map((r) => {
              const [label, tone] = STATE[r.state] ?? [];
              return (
                <li key={r.title} data-state={r.state ?? undefined} className={`tw:rounded-xl tw:border tw:p-3 ${r.state === 'reached' ? 'tw:border-emerald-300 tw:bg-emerald-50/50' : 'tw:border-slate-200'}`}>
                  <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2"><strong className="tw:text-xs tw:text-[#062253]">{hoursLabel(r.hours)}{cancelled && r.hours > 0 ? ' chờ tại cảng' : ''}</strong>{label && <span className={`tw:rounded-full tw:px-2.5 tw:py-1 tw:text-[11px] tw:font-bold ${tone}`}>{label}</span>}</div>
                  <p className="tw:mt-1 tw:text-sm tw:text-slate-800">{r.title}</p>
                  <p className="tw:mt-1 tw:text-[11px] tw:text-slate-500">{r.cond ? `${r.cond} ` : ''}({r.cite})</p>
                </li>
              );
            })}
          </ul>

          <div className="tw:rounded-xl tw:bg-slate-50 tw:p-4 tw:text-xs tw:leading-6 tw:text-slate-600">
            {comp && <p data-testid="compensation"><strong>Mức bồi thường ứng trước tham khảo cho chặng này ({international ? 'quốc tế' : 'nội địa'}, {f.distanceKm.toLocaleString('vi-VN')} km): {comp.amount}/khách.</strong> Chỉ áp dụng khi chậm từ 4 giờ hoặc hủy do lỗi hãng.</p>}
            <p>Hạn gửi yêu cầu bồi thường: {claimDeadline(f.flightDate)} ({RIGHTS.deadlines.claimDays} ngày). Hãng xử lý trong {RIGHTS.deadlines.airlineDays} ngày; trả lời khiếu nại trong {RIGHTS.deadlines.complaintDays} ngày.</p>
            {RIGHTS.passengerConditions.map((c) => <p key={c}>{c}</p>)}
            <p>{RIGHTS.exemptionNote}</p>
          </div>

          <p className="tw:text-[11px] tw:leading-5 tw:text-slate-500">
            Thông tin tham khảo, không phải kết luận về quyền lợi của bạn; mức bồi thường quốc tế và các thời hạn cần đối chiếu văn bản gốc. Nguồn:{' '}
            {RIGHTS.sources.map((s, i) => <span key={s.id}>{i > 0 && '; '}<a className="tw:underline" href={s.url} target="_blank" rel="noreferrer noopener">{s.label}</a></span>)}.
          </p>
        </>
      )}
    </div>
  );
}

function ClaimForm({ flight: f, onBack, onDone }) {
  const { state, dispatch } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(null); // { code, phone }

  const submit = async (e) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const d = Object.fromEntries(form.entries());
    const requests = form.getAll('requests');
    if (!requests.length) { setError('Chọn ít nhất một đề nghị.'); return; }
    setBusy(true); setError('');
    try {
      const phone = d.phone.trim();
      const r = await createClaim({ flightCode: f.code, flightDate: f.flightDate, fullName: d.fullName.trim(), phone, email: d.email.trim() || undefined, pnr: d.pnr.trim(), requests, note: d.note.trim() || undefined, consent: d.consent === 'on' });
      setSent({ code: r.code, phone });
    } catch (err) { setError(describeApiError(err)); }
    finally { setBusy(false); }
  };

  const track = () => { setTicketPrefill(sent); onDone?.(); dispatch({ type: 'go', screen: 'support' }); window.scrollTo({ top: 0 }); };

  if (sent) {
    return (
      <div className="tw:rounded-2xl tw:border tw:border-emerald-300 tw:bg-emerald-50 tw:p-5 tw:text-center" role="status" data-testid="claim-sent">
        <Check className="tw:mx-auto tw:text-emerald-600" />
        <p className="tw:mt-2 tw:font-bold">Airrest đã nhận hồ sơ</p>
        <p className="tw:mt-1 tw:text-xl tw:font-extrabold tw:tracking-wider tw:text-blue-700">{sent.code}</p>
        <p className="tw:mt-1 tw:text-xs tw:text-slate-600">Lưu mã này cùng số điện thoại. Hãy tải thêm ảnh thẻ lên tàu để nhân viên gửi hãng.</p>
        <button type="button" className={`${PRIMARY} tw:mx-auto tw:mt-3`} onClick={track}>Theo dõi và tải ảnh vé</button>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="tw:grid tw:gap-3 tw:sm:grid-cols-2" data-testid="claim-form">
      <p className="tw:text-xs tw:leading-5 tw:text-slate-600 tw:sm:col-span-2">Airrest là bên hỗ trợ: nhân viên gửi hồ sơ cho hãng thay bạn và báo lại từng bước. Hãng quyết định kết quả.</p>
      <label className={FIELD}><span>Họ tên trên vé<RequiredMark /></span><input name="fullName" required minLength={2} maxLength={100} defaultValue={state.user?.fullName ?? ''} autoComplete="name" /></label>
      <label className={FIELD}><span>Số điện thoại<RequiredMark /></span><input name="phone" type="tel" required defaultValue={state.user?.phone ?? ''} autoComplete="tel" /></label>
      <label className={FIELD}><span>Mã đặt chỗ (6 ký tự)<RequiredMark /></span><input name="pnr" required pattern="[A-Za-z0-9]{6}" maxLength={6} autoComplete="off" className="tw:uppercase" /></label>
      <label className={FIELD}><span>Email</span><input name="email" type="email" maxLength={200} defaultValue={state.user?.email ?? ''} autoComplete="email" /></label>
      <fieldset className="tw:grid tw:gap-2 tw:text-xs tw:sm:col-span-2 tw:sm:grid-cols-2">
        <legend className="tw:mb-1 tw:text-[13px] tw:font-semibold tw:text-slate-700">Bạn muốn yêu cầu<RequiredMark /></legend>
        {REQUESTS.map(([v, label]) => <label key={v} className="tw:flex tw:items-center tw:gap-2"><input type="checkbox" name="requests" value={v} /> {label}</label>)}
      </fieldset>
      <label className={`${FIELD} tw:sm:col-span-2`}>Ghi chú<textarea name="note" rows={2} maxLength={1000} /></label>
      <label className="tw:flex tw:items-start tw:gap-2 tw:text-xs tw:leading-5 tw:sm:col-span-2"><input type="checkbox" name="consent" required /> <span>Tôi đồng ý ủy quyền cho Airrest liên hệ hãng hàng không về chuyến này và dùng các thông tin trên cho việc đó.<RequiredMark /></span></label>
      {error && <p role="alert" className="tw:rounded-xl tw:bg-rose-50 tw:p-3 tw:text-xs tw:font-semibold tw:text-rose-700 tw:sm:col-span-2">{error}</p>}
      <div className="tw:flex tw:gap-2 tw:sm:col-span-2"><button type="button" className={SECONDARY} onClick={onBack}>Quay lại</button><button disabled={busy} className={`${PRIMARY} tw:flex-1`}><Send size={15} /> {busy ? 'Đang gửi…' : 'Gửi hồ sơ'}</button></div>
    </form>
  );
}
