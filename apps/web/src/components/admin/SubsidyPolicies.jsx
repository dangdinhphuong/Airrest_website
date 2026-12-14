import React, { useState } from 'react';
import { Notice } from '../Common';
import { ConfirmDialog, DataTable, FormField as Field, Modal, PageHeader, StatusBadge } from '../ui';
import { useApp } from '../../state/store';
import { hasPerm } from '../../lib/access';
import { PERM } from '../../lib/perms';
import { money } from '../../lib/time';
import { createSubsidyPolicy, getBookingSubsidy, listPolicyAirports, listSubsidyPolicies } from '../../data/subsidyPolicies';
import { LoadView, cols, d, errText, useRun } from './kit';
import { POLICY_STATUS, SUBSIDY_STATUS, ageLabels, airportOption, checkPolicyForm, emptyTier, groupByAirport, summarizeSubsidy } from './subsidyPolicies';

const TIER_COLS = cols([['Chậm từ (phút)', (t) => t.minDelayMinutes], ['Quãng đường từ (km)', (t) => t.minDistanceKm ?? 0], ['Người lớn', (t) => money(t.adultVnd)], ['Trẻ em', (t) => money(t.childVnd)], ['Em bé', (t) => money(t.infantVnd ?? 0)]]);
const TIERS = ['minDelayMinutes', 'minDistanceKm', 'adultVnd', 'childVnd', 'infantVnd'];
const TIER_LABEL = ['Chậm từ (phút)', 'Từ (km)', 'Người lớn (VND)', 'Trẻ em (VND)', 'Em bé (VND)'];

function PolicyCard({ p }) {
  const r = p.awardRules || {};
  return (
    <section className="card" data-testid="policy-version">
      <h4>{p.policyCode} · v{p.versionNo} <StatusBadge status={p.status} map={POLICY_STATUS} /></h4>
      <p><small>Hiệu lực {d(p.effectiveFrom)} – {p.effectiveTo ? d(p.effectiveTo) : 'không thời hạn'}</small></p>
      <DataTable rowKey={(t, i) => i} rows={r.tiers || []} empty="Không có mức." columns={TIER_COLS} />
      <dl className="breakdown">
        <div><dt>Nhóm tuổi</dt><dd>{(({ infant, child, adult }) => `${adult}; ${child}; ${infant}`)(ageLabels(r))}</dd></div>
        <div><dt>Được hưởng</dt><dd>Người lớn{r.childEligible !== false ? ', trẻ em' : ''}{r.infantEligible ? ', em bé' : ''}</dd></div>
        <div><dt>Trần mỗi đơn</dt><dd>{r.bookingCapVnd == null ? 'Không giới hạn' : money(r.bookingCapVnd)}</dd></div>
        <div><dt>Ngân sách</dt><dd>{r.budgetVnd == null ? 'Không giới hạn' : money(r.budgetVnd)}</dd></div>
        <div><dt>Tính cả chuyến hủy</dt><dd>{r.allowCancelled ? 'Có' : 'Không'}</dd></div>
        <div><dt>Miễn phí dịch vụ AIRREST</dt><dd>{r.waiveServiceFee ? 'Có (tạm miễn phí dịch vụ trong MVP, chờ Owner xác nhận)' : 'Không'}</dd></div>
      </dl>
    </section>
  );
}

function CreateForm({ onDone, onClose, scope }) {
  const [f, setF] = useState({ airportCode: '', effectiveFrom: '', effectiveTo: '', tiers: [emptyTier()], infantMaxAge: '1', childMaxAge: '11', childEligible: true, infantEligible: false, allowCancelled: false, bookingCapVnd: '', budgetVnd: '', waiveServiceFee: false, activate: false });
  const [bad, setBad] = useState(null);
  const [ask, setAsk] = useState(null);
  const { run, busy, node } = useRun();
  const [ap, setAp] = useState({ items: [], err: null });
  React.useEffect(() => { listPolicyAirports(scope).then((items) => setAp({ items, err: null }), (e) => setAp({ items: [], err: errText(e) })); }, [scope]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const setTier = (i, k, v) => setF({ ...f, tiers: f.tiers.map((t, j) => (j === i ? { ...t, [k]: v } : t)) });
  const save = async (body) => {
    const x = await run(() => createSubsidyPolicy(body, scope), body.activate ? 'Đã tạo và kích hoạt phiên bản mới.' : 'Đã lưu phiên bản mới (chưa kích hoạt).');
    if (x.ok) { onDone(); onClose(); }
    return x;
  };
  const submit = (e) => {
    e.preventDefault();
    const c = checkPolicyForm(f);
    if (!c.ok) { setBad(c.error); return; }
    setBad(null);
    if (c.body.activate) setAsk(c.body); else save(c.body);
  };
  return (
    <Modal open onClose={onClose} title="Tạo phiên bản chính sách" size="lg">
      <form onSubmit={submit} noValidate data-testid="subsidy-create">
        {node}{bad && <Notice tone="error">{bad}</Notice>}
        <div className="grid-2">
          <Field id="sp-ap" label="Sân bay" required>
            <select id="sp-ap" value={f.airportCode} onChange={set('airportCode')}><option value="">Chọn sân bay</option>{ap.items.map((a) => <option key={a.iata} value={a.iata}>{airportOption(a)}</option>)}</select>
          </Field>
          {ap.err ? <Notice tone="error">{ap.err}</Notice> : <span />}
          <Field id="sp-inf" label="Em bé: tuổi tối đa (0–5)"><input id="sp-inf" inputMode="numeric" value={f.infantMaxAge} onChange={set('infantMaxAge')} /></Field>
          <Field id="sp-chd" label="Trẻ em: tuổi tối đa (1–17, lớn hơn tuổi em bé)"><input id="sp-chd" inputMode="numeric" value={f.childMaxAge} onChange={set('childMaxAge')} /></Field>
          <Field id="sp-from" label="Hiệu lực từ" required><input id="sp-from" type="date" value={f.effectiveFrom} onChange={set('effectiveFrom')} /></Field>
          <Field id="sp-to" label="Đến (tùy chọn)"><input id="sp-to" type="date" value={f.effectiveTo} onChange={set('effectiveTo')} /></Field>
          <Field id="sp-cap" label="Trần mỗi đơn (VND, trống = không giới hạn)"><input id="sp-cap" inputMode="numeric" value={f.bookingCapVnd} onChange={set('bookingCapVnd')} /></Field>
          <Field id="sp-bud" label="Ngân sách phiên bản (VND, trống = không giới hạn)"><input id="sp-bud" inputMode="numeric" value={f.budgetVnd} onChange={set('budgetVnd')} /></Field>
        </div>
        <h4>Các mức ưu đãi</h4>
        <p><small>Áp dụng mức người lớn cao nhất mà chuyến bay đạt cả ngưỡng chậm và quãng đường.</small></p>
        {f.tiers.map((t, i) => (
          <div className="grid-2" key={i} data-testid="tier-row">
            {TIERS.map((k, j) => <Field key={k} id={`sp-t${i}-${k}`} label={`Mức ${i + 1}: ${TIER_LABEL[j]}`}><input id={`sp-t${i}-${k}`} inputMode="numeric" value={t[k]} onChange={(e) => setTier(i, k, e.target.value)} /></Field>)}
            <button type="button" className="btn btn-sm" disabled={f.tiers.length <= 1} onClick={() => setF({ ...f, tiers: f.tiers.filter((_, j) => j !== i) })}>Xóa mức {i + 1}</button>
          </div>
        ))}
        <button type="button" className="btn btn-sm" disabled={f.tiers.length >= 20} onClick={() => setF({ ...f, tiers: [...f.tiers, emptyTier()] })} data-testid="tier-add">Thêm mức</button>
        <div>
          <label><input type="checkbox" checked={f.childEligible} onChange={set('childEligible')} /> Trẻ em được hưởng ưu đãi</label><br />
          <label><input type="checkbox" checked={f.infantEligible} onChange={set('infantEligible')} /> Em bé được hưởng ưu đãi</label><br />
          <label><input type="checkbox" checked={f.allowCancelled} onChange={set('allowCancelled')} /> Chuyến bị hủy được tính là đạt mọi ngưỡng chậm</label><br />
          <label><input type="checkbox" checked={f.waiveServiceFee} onChange={set('waiveServiceFee')} /> Miễn phí dịch vụ AIRREST cho đơn có ưu đãi (tạm miễn phí dịch vụ trong MVP, chờ Owner xác nhận)</label><br />
          <label><input type="checkbox" checked={f.activate} onChange={set('activate')} /> Kích hoạt ngay (thay thế phiên bản đang áp dụng)</label>
        </div>
        <button className="btn btn-primary" disabled={busy} data-testid="subsidy-create-submit">{f.activate ? 'Lưu và kích hoạt' : 'Lưu nháp'}</button>
      </form>
      <ConfirmDialog open={!!ask} onClose={() => setAsk(null)} title="Kích hoạt chính sách" variant="warning" confirmLabel="Kích hoạt"
        description={`Phiên bản đang áp dụng của ${ask?.airportCode} sẽ bị thay thế. Đơn đã đặt vẫn giữ quy tắc cũ. Tiếp tục?`}
        onConfirm={async () => { const x = await save(ask); setAsk(null); if (!x.ok) throw new Error('failed'); }} />
    </Modal>
  );
}

export default function SubsidyPolicies({ scope = 'admin' }) {
  const { session } = useApp().state;
  const manage = hasPerm(session, scope === 'payer' ? PERM.PAYER_SUBSIDY_MANAGE : PERM.ADMIN_PAYER_MANAGE);
  const [r, setR] = useState({ n: 0 });
  const [open, setOpen] = useState(false);
  const [state, setState] = useState({ data: null, err: null });
  const load = React.useCallback(() => listSubsidyPolicies(scope).then((items) => setState({ data: { items }, err: null }), (e) => setState((s) => ({ ...s, err: errText(e) }))), [scope]);
  React.useEffect(() => { load(); }, [load, r.n]);
  const lv = { ...state, loading: !state.data && !state.err, reload: () => setR({ n: r.n + 1 }) };
  return (
    <LoadView r={lv} head={<PageHeader title="Chính sách ưu đãi" />}>{({ items }) => (
      <div data-testid="subsidy-policies">
        <PageHeader title="Chính sách ưu đãi" description="Mỗi lần lưu tạo một phiên bản mới; đơn cũ giữ nguyên quy tắc lúc đặt."
          actions={manage ? <button className="btn btn-primary" onClick={() => setOpen(true)} data-testid="subsidy-new">Tạo phiên bản</button> : null} />
        {!items.length && <Notice tone="info">Chưa có chính sách nào.</Notice>}
        {groupByAirport(items).map((g) => (<div key={g.airportCode}><h3>{g.airportCode}</h3>{g.rows.map((p) => <PolicyCard key={p.id} p={p} />)}</div>))}
        {open && <CreateForm scope={scope} onDone={lv.reload} onClose={() => setOpen(false)} />}
      </div>
    )}</LoadView>
  );
}

// Panel chỉ đọc trong chi tiết đơn đặt phòng. Không có dữ liệu cá nhân trong payload.
export function BookingSubsidyPanel({ bookingId }) {
  const [s, setS] = useState({ loading: true, err: null, sub: null });
  React.useEffect(() => {
    let live = true;
    getBookingSubsidy(bookingId).then((sub) => live && setS({ loading: false, err: null, sub }), (e) => live && setS({ loading: false, err: errText(e), sub: null }));
    return () => { live = false; };
  }, [bookingId]);
  const sub = s.sub;
  const sum = sub && summarizeSubsidy(sub);
  return (
    <section data-testid="booking-subsidy">
      <h3>Ưu đãi sân bay</h3>
      {s.loading && <p>Đang tải…</p>}
      {s.err && <Notice tone="error">{s.err}</Notice>}
      {!s.loading && !s.err && !sub && <p>Đơn này không có ưu đãi sân bay.</p>}
      {sub && (
        <>
          <p><StatusBadge status={sub.status} map={SUBSIDY_STATUS} /> <small>Chậm {sub.delayMinutes ?? 0} phút · {sub.distanceKm ?? 0} km</small></p>
          <dl className="breakdown">
            <div><dt>Ưu đãi được cấp</dt><dd>{money(sum.award)}</dd></div>
            <div><dt>Tiền phòng đủ điều kiện</dt><dd>{money(sub.roomEligibleVnd ?? 0)}</dd></div>
            <div><dt>Ưu đãi đã dùng</dt><dd>{money(sum.used)}</dd></div>
            <div><dt>Khách phải trả</dt><dd>{money(sum.payable)}</dd></div>
            <div><dt>Người hưởng</dt><dd>{sum.adults} người lớn, {sum.children} trẻ em</dd></div>
          </dl>
          <DataTable rowKey={(l) => `${l.lineNo}-${l.nightNo}`} rows={sub.lines || []} empty="Chưa phân bổ." columns={cols([['Dòng phòng', (l) => l.lineNo], ['Đêm', (l) => l.nightNo], ['Giá phòng', (l) => money(l.grossVnd)], ['Ưu đãi', (l) => money(l.subsidyVnd)]])} />
        </>
      )}
    </section>
  );
}
