import React, { useState } from 'react';
import { DataTable, FormField as Field, Modal, PageHeader, StatusBadge, Tabs, Tag, Toolbar } from '../ui';
import { Notice } from '../Common';
import { money } from '../../lib/time';
import { useApp } from '../../state/store';
import { hasPerm } from '../../lib/access';
import { PERM } from '../../lib/perms';
import { confirmDirectCash, confirmManualTransfer, reconcile, retryRefund } from '../../data/admin';
import { Act, cols, dt, pagedProps, shortId, useRun, usePaged } from './kit';
import Select from '../Select';
import { checkManualPayment, paymentSummary } from './paymentsMvp';

const TONE = { SUCCEEDED: 'ok', COMPLETED: 'ok', PENDING: 'warn', FAILED: 'error', MANUAL_REQUIRED: 'error' };
const GATE = { SEPAY: 'SePay' };
const MAP = Object.fromEntries(Object.entries(TONE).map(([k, t]) => [k, [k, t]]));
const St = ({ s }) => <StatusBadge status={s} map={MAP} />;

export default function Payments() {
  const { state } = useApp();
  const canManage = hasPerm(state.session, PERM.ADMIN_PAYMENT_MANAGE);
  const [tab, setTab] = useState('payments');
  const [result, setResult] = useState(null);
  const path = tab === 'refunds' ? '/refunds' : '/payments';
  const [gate, setGate] = useState('');
  const [manualOpen, setManualOpen] = useState(false);
  const [manualType, setManualType] = useState('MANUAL_TRANSFER');
  const [manual, setManual] = useState({ bookingId: '', amountVnd: '', reference: '', note: '' });
  const [manualError, setManualError] = useState('');
  const p = usePaged(path, { ...(tab === 'anomaly' && { anomaly: 'true' }), ...(gate && { method: gate }) });
  const { run, node } = useRun();
  const doReconcile = async () => { const r = await run(reconcile, 'Đã chạy đối soát.'); if (r.ok) { setResult(r.r); p.reload(); } return r; };
  const doRetry = async (id) => { const r = await run(() => retryRefund(id), 'Đã gửi thử lại lệnh hoàn.'); if (r.ok) p.reload(); return r; };
  const summary = paymentSummary(tab === 'refunds' ? [] : p.items);
  const submitManual = async () => {
    const c = checkManualPayment(manual);
    if (!c.ok) { setManualError(c.error); return; }
    setManualError('');
    const fn = manualType === 'AT_HOTEL_CASH' ? confirmDirectCash : confirmManualTransfer;
    const r = await run(() => fn(c.body), 'Đã xác nhận thanh toán thủ công.');
    if (r.ok) { setManualOpen(false); setManual({ bookingId: '', amountVnd: '', reference: '', note: '' }); p.reload(); }
  };
  return (
    <>
      <PageHeader title="Thanh toán" description="Giao dịch cổng thanh toán và lệnh hoàn"
        actions={canManage && <span className="row-actions"><button type="button" className="btn" onClick={() => setManualOpen(true)} data-testid="manual-payment-open">Xác nhận thu thủ công</button><Act label="Đối soát ngay" confirm="Chạy đối soát: truy vấn giao dịch treo, hết hạn đơn chưa trả, xử lý lệnh hoàn đến hạn?" onDo={doReconcile} testid="reconcile" /></span>}>
        <Tabs label="Loại" value={tab} onChange={setTab} tabs={[{ id: 'payments', label: 'Giao dịch' }, { id: 'anomaly', label: 'Bất thường' }, { id: 'refunds', label: 'Lệnh hoàn' }]} />
      </PageHeader>
      <Toolbar label="Lọc"><label>Cổng <Select value={gate} onChange={(e) => setGate(e.target.value)} data-testid="gate-filter"><option value="">Tất cả</option><option value="SEPAY">SePay</option></Select></label></Toolbar>
      {tab !== 'refunds' && <section className="card" data-testid="payment-summary"><strong>Tổng quan dữ liệu đang tải</strong><p className="muted">{summary.total} giao dịch · {summary.paid} đã thanh toán · {summary.pending} đang chờ · {summary.attention} cần kiểm tra · tổng giá trị {money(summary.amountVnd)}</p></section>}
      {result && <p className="muted" data-testid="reconcile-result">Kết quả: truy vấn {result.queried}, ghi nhận thành công {result.settled}, thất bại {result.failed}, đơn hết hạn {result.expiredBookings}, lệnh hoàn xử lý {result.refundsProcessed}.</p>}
      {node}
      <Modal open={manualOpen} onClose={() => setManualOpen(false)} title="Xác nhận thanh toán thủ công" size="sm"
        footer={<><button type="button" className="btn btn-sm" onClick={() => setManualOpen(false)}>Huỷ</button><button type="button" className="btn btn-sm btn-primary" onClick={submitManual} data-testid="manual-payment-confirm">Xác nhận</button></>}>
        {manualError && <Notice tone="error">{manualError}</Notice>}
        <Field id="manual-type" label="Hình thức" required><Select id="manual-type" value={manualType} onChange={(e) => setManualType(e.target.value)}><option value="MANUAL_TRANSFER">Chuyển khoản thủ công</option><option value="AT_HOTEL_CASH">Tiền mặt tại khách sạn</option></Select></Field>
        <Field id="manual-booking" label="Booking ID" required><input id="manual-booking" value={manual.bookingId} onChange={(e) => setManual({ ...manual, bookingId: e.target.value })} placeholder="UUID booking" /></Field>
        <Field id="manual-amount" label="Số tiền (VND)" required><input id="manual-amount" inputMode="numeric" value={manual.amountVnd} onChange={(e) => setManual({ ...manual, amountVnd: e.target.value })} /></Field>
        <Field id="manual-ref" label="Mã tham chiếu" required><input id="manual-ref" value={manual.reference} onChange={(e) => setManual({ ...manual, reference: e.target.value })} maxLength={200} /></Field>
        <Field id="manual-note" label="Ghi chú"><input id="manual-note" value={manual.note} onChange={(e) => setManual({ ...manual, note: e.target.value })} maxLength={500} /></Field>
      </Modal>
      <DataTable empty={tab === 'anomaly' ? 'Không có giao dịch bất thường.' : 'Chưa có dữ liệu.'} {...pagedProps(p)}
        columns={tab === 'refunds'
          ? cols([['Mã', (r) => shortId(r.id)], ['Đơn', (r) => shortId(r.bookingId)], ['Cổng', (r) => GATE[r.method] ?? r.method ?? '—'], ['Số tiền', (r) => money(r.amountVnd)], ['Lý do', (r) => r.reasonCode], ['Trạng thái', (r) => <St s={r.status} />], ['Lần thử', (r) => r.attempts?.length ?? 0], ['Hạn thử kế', (r) => dt(r.dueAt)],
            ['', (r) => r.status === 'MANUAL_REQUIRED' && canManage ? <Act label="Thử lại" confirm="Thử lại hoàn tiền?" onDo={() => doRetry(r.id)} testid="retry" /> : null]])
          : cols([['Mã', (r) => shortId(r.id)], ['Đơn', (r) => shortId(r.bookingId)], ['Cổng', (r) => GATE[r.method] ?? r.method], ['Số tiền', (r) => money(r.amountVnd)], ['Trạng thái', (r) => <St s={r.status} />], ['Bất thường', (r) => r.anomaly ? <Tag tone="error">{r.anomaly.kind}</Tag> : '—'], ['Thanh toán lúc', (r) => dt(r.paidAt)], ['Tạo lúc', (r) => dt(r.createdAt)]])} />
    </>
  );
}
