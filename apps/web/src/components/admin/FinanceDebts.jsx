import React, { useState } from 'react';
import * as F from '../../data/finance';
import { DataTable, ConfirmDialog, ErrorState, Loading, Modal, PageHeader, Tag } from '../ui';
import { Notice } from '../Common';
import Select from '../Select';
import { useApp } from '../../state/store';
import { hasPerm } from '../../lib/access';
import { PERM } from '../../lib/perms';
import { describeError } from '../../lib/api';
import { money } from '../../lib/time';
import { fmtDT, useLoad } from '../hotel/kit';
import { COLLECTION, DIRECTION, DIRECT_NOTE, STATE, checkReport, cleanQuery, financeErr } from '../finance/financeView';

const errText = (e) => financeErr(e) || describeError(e);
const Pair = ({ k, v, strong }) => <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><span>{k}</span>{strong ? <strong>{money(v ?? 0)}</strong> : <span>{money(v ?? 0)}</span>}</div>;
const Card = ({ title, children }) => <section className="card" style={{ flex: '1 1 240px' }}><h3>{title}</h3>{children}</section>;
const St = ({ s }) => <Tag tone={STATE[s]?.[1] || 'neutral'}>{STATE[s]?.[0] || s}</Tag>;

function Summary({ s }) {
  const r = s.receivable; const p = s.payable; const c = s.customerFunds; const d = s.directCollections;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }} data-testid="fin-summary">
      {r && <Card title="Phải thu sân bay / đơn vị chi trả">
        <Pair k="Dự kiến" v={r.expectedVnd} /><Pair k="Chính thức" v={r.recognizedVnd} /><Pair k="Đã thu" v={r.settledVnd} /><Pair k="Còn lại" v={r.outstandingVnd} strong />
      </Card>}
      {p && <Card title="Phải trả khách sạn">
        <Pair k="Dự kiến" v={p.expectedVnd} /><Pair k="Chính thức" v={p.recognizedVnd} /><Pair k="Nguồn tiền đã xác minh" v={p.fundingVerifiedVnd} />
        <Pair k="Đủ điều kiện chi trả" v={p.payoutEligibleVnd} strong /><Pair k="Đã chi" v={p.settledVnd} /><Pair k="Còn lại" v={p.outstandingVnd} />
      </Card>}
      {c && <Card title="Tiền khách">
        <Pair k="Tiền đang giữ" v={c.heldVnd} /><Pair k="Đã hoàn" v={c.refundedVnd} /><Pair k="Khách trả trực tiếp tại KS" v={c.paidDirectToHotelVnd} />
      </Card>}
      {d && <Card title="Thu tiền trực tiếp tại khách sạn">
        <Pair k="Phải thu trực tiếp" v={d.dueVnd} /><Pair k="Khách sạn đã báo" v={d.reportedVnd} /><Pair k="Đã xác minh" v={d.verifiedVnd} /><Pair k="Còn lại" v={d.outstandingVnd} strong />
      </Card>}
    </div>
  );
}

function debtColumns(scope, onTrace) {
  const payer = scope === 'payer';
  return [
    { key: 'code', header: 'Mã đơn', render: (r) => (onTrace ? <button type="button" className="btn btn-sm" onClick={() => onTrace(r)} data-testid="fin-trace">{r.bookingCode}</button> : r.bookingCode) },
    scope === 'hotel' ? null : { key: 'hotel', header: 'Khách sạn', render: (r) => r.hotelName || '—' },
    { key: 'dir', header: 'Loại', render: (r) => (r.direction === 'PAYABLE' ? 'Phải trả' : 'Phải thu') },
    { key: 'cp', header: 'Đối tác', render: (r) => r.counterpartyName || '—' },
    { key: 'state', header: 'Trạng thái', render: (r) => <St s={r.state} /> },
    { key: 'exp', header: 'Dự kiến', align: 'right', render: (r) => money(r.expectedVnd) },
    { key: 'conf', header: 'Chính thức', align: 'right', render: (r) => money(r.confirmedVnd) },
    payer ? null : { key: 'fund', header: 'Nguồn tiền đã xác minh', align: 'right', render: (r) => (r.direction === 'PAYABLE' ? money(r.fundingVerifiedVnd) : '—') },
    { key: 'set', header: 'Đã thu/đã chi', align: 'right', render: (r) => money(r.settledVnd) },
    { key: 'out', header: 'Còn lại', align: 'right', render: (r) => <strong>{money(r.outstandingVnd)}</strong> },
    payer ? null : { key: 'elig', header: 'Đủ điều kiện chi trả', align: 'right', render: (r) => (r.direction === 'PAYABLE' ? money(r.payoutEligibleVnd) : '—') },
  ].filter(Boolean);
}

function Debts({ scope, onTrace, refreshKey }) {
  const [f, setF] = useState({ direction: '', state: '', q: '' });
  const [applied, setApplied] = useState({});
  const l = useLoad(() => F.listDebts(scope, { limit: 100, ...cleanQuery(applied) }), [scope, refreshKey, JSON.stringify(applied)]);
  return (
    <section data-testid="fin-debts">
      <h3>Danh sách công nợ</h3>
      <form className="row-actions" onSubmit={(e) => { e.preventDefault(); setApplied(cleanQuery({ ...f, ...(scope === 'hotel' || scope === 'payer' ? { direction: '' } : {}) })); }}>
        {scope === 'admin' && <Select aria-label="Loại công nợ" value={f.direction} onChange={(e) => setF({ ...f, direction: e.target.value })}><option value="">Tất cả loại</option><option value="RECEIVABLE">Phải thu</option><option value="PAYABLE">Phải trả</option></Select>}
        <Select aria-label="Trạng thái" value={f.state} onChange={(e) => setF({ ...f, state: e.target.value })}><option value="">Mọi trạng thái</option>{Object.entries(STATE).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</Select>
        <input aria-label="Mã đơn" placeholder="Mã đơn (đầu mã)" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} data-testid="fin-q" />
        <button type="submit" className="btn btn-sm btn-primary">Lọc</button>
      </form>
      <DataTable columns={debtColumns(scope, onTrace)} rows={l.data?.items || []} loading={l.loading} error={l.err && errText(l.err)} onRetry={l.reload} rowTestid="fin-row" empty="Chưa có công nợ nào." />
    </section>
  );
}

function Trace({ scope, bookingId, onClose }) {
  const t = useLoad(() => F.getTrace(scope, bookingId), [scope, bookingId]);
  const d = t.data;
  return (
    <Modal open onClose={onClose} title="Truy vết Booking → Payment → Subsidy → Debt" size="lg" testid="fin-trace-modal">
      {t.loading && <Loading />}
      {t.err && <ErrorState onRetry={t.reload}>{errText(t.err)}</ErrorState>}
      {d && (
        <div style={{ display: 'grid', gap: 12 }}>
          <div><h4>Booking</h4>
            <p><strong>{d.booking.code}</strong> · {d.booking.hotelName} · {d.booking.status} · {d.booking.paymentMethod} / {d.booking.paymentStatus}</p>
            {d.booking.pricing && <p>Tiền phòng {money(d.booking.pricing.roomVnd)} · Phí dịch vụ {money(d.booking.pricing.serviceFeeVnd)} · Giảm {money(d.booking.pricing.discountVnd)} · Tổng {money(d.booking.pricing.totalVnd)} · Khách đã trả {money(d.booking.paidVnd ?? 0)}</p>}
          </div>
          <div><h4>Payment</h4>
            <DataTable rows={d.payments || []} empty="Chưa có thanh toán." columns={[
              { key: 'm', header: 'Phương thức', render: (r) => r.method }, { key: 's', header: 'Trạng thái', render: (r) => r.status },
              { key: 'a', header: 'Số tiền', align: 'right', render: (r) => money(r.amountVnd) }, { key: 'r', header: 'Mã giao dịch', render: (r) => r.txnRef || '—' }, { key: 'p', header: 'Thời điểm', render: (r) => fmtDT(r.paidAt) || '—' }]} />
            <DataTable rows={d.funds || []} rowKey={(r, i) => i} empty="Chưa có nguồn tiền." columns={[
              { key: 'k', header: 'Nguồn tiền', render: (r) => r.sourceKind }, { key: 'h', header: 'Đang giữ bởi', render: (r) => r.holder }, { key: 's', header: 'Trạng thái', render: (r) => r.state },
              { key: 'a', header: 'Đã nhận', align: 'right', render: (r) => money(r.receivedVnd) }, { key: 'f', header: 'Đã hoàn', align: 'right', render: (r) => money(r.refundedVnd) }]} />
          </div>
          <div><h4>Subsidy</h4>
            {d.subsidy ? (<>
              <p>{d.subsidy.status} · Tổng ưu đãi {money(d.subsidy.awardTotalVnd)} · Tiền phòng đủ điều kiện {money(d.subsidy.roomEligibleVnd)} · Ưu đãi áp dụng {money(d.subsidy.subsidyUsedVnd)} · Khách phải trả {money(d.subsidy.customerPayableVnd)}</p>
              <p>Hành khách: {(d.subsidy.passengers || []).map((p) => `${p.passengerType} ${money(p.awardVnd)}${p.active === false ? ' (không áp dụng)' : ''}`).join('; ') || '—'}</p>
            </>) : <p>Đơn không có ưu đãi.</p>}
          </div>
          <div><h4>Debt</h4>
            <DataTable rows={d.debts || []} empty="Chưa có công nợ." columns={debtColumns(scope === 'hotel' ? 'hotel' : 'admin', () => {}).filter((c) => !['code', 'hotel'].includes(c.key))} />
            <p className="muted">{DIRECT_NOTE}</p>
          </div>
          <div><h4>Thu tiền trực tiếp</h4>
            {d.directCollections?.summary && <p>Phải thu {money(d.directCollections.summary.dueVnd)} · Đã báo {money(d.directCollections.summary.reportedVnd)} · Đã xác minh {money(d.directCollections.summary.verifiedVnd)} · Còn lại {money(d.directCollections.summary.outstandingVnd)}</p>}
            <DataTable rows={d.directCollections?.items || []} empty="Chưa có khoản thu trực tiếp." columns={[
              { key: 'a', header: 'Số tiền', align: 'right', render: (r) => money(r.amountVnd) }, { key: 's', header: 'Trạng thái', render: (r) => COLLECTION[r.status]?.[0] || r.status }, { key: 'c', header: 'Ngày báo', render: (r) => fmtDT(r.createdAt) }]} />
          </div>
          <p><strong>Chi trả:</strong> giai đoạn sau</p>
        </div>
      )}
    </Modal>
  );
}

function CollectionActions({ item, onDone }) {
  const [dlg, setDlg] = useState(null);
  const [err, setErr] = useState('');
  return (
    <span className="row-actions">
      <button type="button" className="btn btn-sm btn-primary" onClick={() => { setErr(''); setDlg('verify'); }} data-testid="dc-verify">Xác minh</button>
      <button type="button" className="btn btn-sm btn-danger" onClick={() => { setErr(''); setDlg('reject'); }} data-testid="dc-reject">Từ chối</button>
      <ConfirmDialog open={!!dlg} onClose={() => setDlg(null)} title={dlg === 'verify' ? 'Xác minh khoản thu trực tiếp' : 'Từ chối khoản thu trực tiếp'}
        description={<>{item.bookingCode}: {money(item.amountVnd)}. {err && <span className="field-error" role="alert">{err}</span>}</>}
        confirmLabel={dlg === 'verify' ? 'Xác minh' : 'Từ chối'} variant={dlg === 'reject' ? 'danger' : 'info'} testid="dc-dlg"
        reason={dlg === 'reject' ? { label: 'Lý do', minLength: 3 } : undefined}
        onConfirm={async (why) => {
          try { await F.decideCollection(item.id, dlg, why); onDone(); } catch (e) { setErr(errText(e)); if (e?.code === 'DIRECT_COLLECTION_ALREADY_DECIDED') onDone(); throw e; }
        }} />
    </span>
  );
}

function Collections({ scope, canManage, onTrace, refreshKey, onChanged }) {
  const [status, setStatus] = useState('REPORTED');
  const l = useLoad(() => F.listCollections(scope, cleanQuery({ status })), [scope, status, refreshKey]);
  const cols = [
    { key: 'code', header: 'Mã đơn', render: (r) => <button type="button" className="btn btn-sm" onClick={() => onTrace(r)}>{r.bookingCode}</button> },
    scope === 'admin' ? { key: 'h', header: 'Khách sạn', render: (r) => r.hotelName } : null,
    { key: 'a', header: 'Số tiền báo thu', align: 'right', render: (r) => money(r.amountVnd) },
    { key: 'due', header: 'Phải thu trực tiếp', align: 'right', render: (r) => (r.dueVnd != null ? money(r.dueVnd) : '—') },
    { key: 's', header: 'Trạng thái', render: (r) => <Tag tone={COLLECTION[r.status]?.[1]}>{COLLECTION[r.status]?.[0] || r.status}</Tag> },
    { key: 'ref', header: 'Tham chiếu / ghi chú', render: (r) => [r.reference, r.note, r.decisionNote].filter(Boolean).join(' · ') || '—' },
    { key: 'c', header: 'Ngày báo', render: (r) => fmtDT(r.createdAt) },
    scope === 'admin' && canManage ? { key: 'act', header: '', render: (r) => (r.status === 'REPORTED' ? <CollectionActions item={r} onDone={onChanged} /> : null) } : null,
  ].filter(Boolean);
  return (
    <section data-testid="fin-collections">
      <h3>Thu tiền trực tiếp</h3>
      <Select aria-label="Trạng thái thu trực tiếp" value={status} onChange={(e) => setStatus(e.target.value)}>
        <option value="">Tất cả</option>{Object.entries(COLLECTION).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}
      </Select>
      <DataTable columns={cols} rows={l.data?.items || []} loading={l.loading} error={l.err && errText(l.err)} onRetry={l.reload} rowTestid="dc-row" empty="Không có khoản thu trực tiếp." />
    </section>
  );
}

// Khách sạn báo số tiền khách đã trả trực tiếp: tìm đơn theo mã (từ công nợ của khách sạn), xem phải thu/đã ghi nhận/còn lại rồi mới gửi.
function ReportForm({ onDone }) {
  const [code, setCode] = useState('');
  const [cands, setCands] = useState(null);
  const [sel, setSel] = useState('');
  const [trace, setTrace] = useState(null);
  const [f, setF] = useState({ amount: '', reference: '', note: '' });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const fail = (e) => setMsg({ tone: 'error', text: errText(e) });
  const search = async () => {
    setMsg(null); setSel(''); setTrace(null);
    try {
      const r = await F.listDebts('hotel', cleanQuery({ q: code, limit: 20 }));
      const seen = new Map((r.items || []).map((x) => [x.bookingId, x.bookingCode]));
      setCands([...seen]);
      if (!seen.size) setMsg({ tone: 'info', text: 'Không tìm thấy đơn nào với mã này.' });
    } catch (e) { fail(e); }
  };
  const pick = async (id) => {
    setSel(id); setTrace(null); setMsg(null);
    if (!id) return;
    try { setTrace(await F.getTrace('hotel', id)); } catch (e) { fail(e); }
  };
  const sum = trace?.directCollections?.summary;
  const submit = async (e) => {
    e.preventDefault();
    const c = checkReport({ bookingId: sel, ...f });
    if (!c.ok) { setMsg({ tone: 'error', text: c.error }); return; }
    setBusy(true); setMsg(null);
    try { await F.reportCollection(c.body); setF({ amount: '', reference: '', note: '' }); await pick(sel); setMsg({ tone: 'ok', text: 'Đã gửi báo thu, chờ AIRREST xác minh.' }); onDone(); }
    catch (er) { fail(er); } finally { setBusy(false); }
  };
  return (
    <section className="card" data-testid="fin-report">
      <h3>Báo khoản khách đã trả trực tiếp</h3>
      <div className="row-actions">
        <input aria-label="Mã đơn" placeholder="Mã đơn (đầu mã)" value={code} onChange={(e) => setCode(e.target.value)} data-testid="rp-code" />
        <button type="button" className="btn btn-sm" onClick={search} data-testid="rp-search">Tìm đơn</button>
        {cands?.length > 0 && <Select aria-label="Chọn đơn" value={sel} onChange={(e) => pick(e.target.value)} data-testid="rp-select"><option value="">— Chọn đơn —</option>{cands.map(([id, c]) => <option key={id} value={id}>{c}</option>)}</Select>}
      </div>
      {sum && <p data-testid="rp-summary">Phải thu trực tiếp {money(sum.dueVnd)} · Đã báo {money(sum.reportedVnd)} · Đã xác minh {money(sum.verifiedVnd)} · Còn lại {money(sum.outstandingVnd)}</p>}
      {trace && (
        <form onSubmit={submit} className="row-actions">
          <input aria-label="Số tiền (đ)" inputMode="numeric" placeholder="Số tiền (đ)" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} data-testid="rp-amount" />
          <input aria-label="Tham chiếu" placeholder="Tham chiếu (tùy chọn)" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} />
          <input aria-label="Ghi chú" placeholder="Ghi chú (tùy chọn)" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
          <button type="submit" className="btn btn-sm btn-primary" disabled={busy} data-testid="rp-submit">Gửi báo thu</button>
        </form>
      )}
      {msg && <Notice tone={msg.tone} onClose={() => setMsg(null)}>{msg.text}</Notice>}
    </section>
  );
}

const TITLE = {
  admin: ['Công nợ & dòng tiền', 'Phải thu từ đơn vị chi trả, phải trả khách sạn và dòng tiền của khách. Số liệu do máy chủ tính.'],
  hotel: ['Công nợ AIRREST phải trả', 'Các khoản AIRREST phải trả khách sạn. Dự kiến: chưa ghi nhận; Chính thức: đã ghi nhận (mặc định sau check-out).'],
  payer: ['Công nợ subsidy phải trả', 'Các khoản subsidy đơn vị chi trả phải trả AIRREST (chỉ xem).'],
};

// scope: admin | hotel | payer (cùng một màn, khác API và cột hiển thị).
export default function FinanceDebts({ scope = 'admin' }) {
  const { state } = useApp();
  const [trace, setTrace] = useState(null);
  const [key, setKey] = useState(0);
  const sum = useLoad(() => F.getSummary(scope), [scope, key]);
  const canManage = hasPerm(state.session, PERM.ADMIN_PAYMENT_MANAGE);
  const canReport = scope === 'hotel' && hasPerm(state.session, PERM.BOOKING_CHECKIN);
  const bump = () => setKey((k) => k + 1);
  return (
    <>
      <PageHeader title={TITLE[scope][0]} description={TITLE[scope][1]} />
      {sum.loading && !sum.data && <Loading />}
      {sum.err && <ErrorState onRetry={sum.reload}>{errText(sum.err)}</ErrorState>}
      {sum.data && <Summary s={sum.data} />}
      {scope !== 'payer' && <p className="muted" data-testid="fin-note">{DIRECT_NOTE}</p>}
      <Debts scope={scope} refreshKey={key} onTrace={scope === 'payer' ? null : (r) => setTrace(r.bookingId)} />
      {scope !== 'payer' && <Collections scope={scope} canManage={canManage} refreshKey={key} onTrace={(r) => setTrace(r.bookingId)} onChanged={bump} />}
      {canReport && <ReportForm onDone={bump} />}
      {trace && <Trace scope={scope} bookingId={trace} onClose={() => setTrace(null)} />}
    </>
  );
}
