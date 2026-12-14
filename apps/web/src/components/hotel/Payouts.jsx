import React, { useEffect, useState } from 'react';
import * as H from '../../data/hotel';
import { DataTable, Loading, Modal, PageHeader, Tag } from '../ui';
import { fmtDT, usePaged } from './kit';
import { money } from '../../lib/time';
import { describeError } from '../../lib/api';

const KIND = { ROOM: 'Tiền phòng', ADJUSTMENT: 'Điều chỉnh' };
const REQUEST_STATUS = {
  REQUESTED: ['Đang chờ duyệt', 'warn'],
  APPROVED: ['Đã duyệt', 'info'],
  REJECTED: ['Đã từ chối', 'error'],
  PAID: ['Đã chi trả', 'ok'],
};

// /api/v1/hotel/payouts: các kỳ chi trả đã khóa/đã trả của khách sạn + dòng chi tiết (chỉ đọc).
export default function Payouts() {
  const list = usePaged((cursor) => H.listPayouts({ cursor }), []);
  const [open, setOpen] = useState(null);
  const [detail, setDetail] = useState(null);
  const [requests, setRequests] = useState([]);
  const [requestErr, setRequestErr] = useState('');
  const [requestBusy, setRequestBusy] = useState(null);
  const [requestDetail, setRequestDetail] = useState(null);
  const loadRequests = async () => {
    try {
      const r = await H.listPayoutRequests();
      setRequests(r.items || []);
      setRequestErr('');
    } catch (e) { setRequestErr(describeError(e)); }
  };
  useEffect(() => { loadRequests(); }, []);
  const toggle = async (id) => {
    setOpen(id); setDetail(null);
    try { setDetail(await H.getPayout(id)); } catch (e) { setDetail({ error: describeError(e) }); }
  };
  const request = async (payoutId) => {
    setRequestBusy(payoutId); setRequestErr('');
    try { await H.requestPayout(payoutId); await loadRequests(); list.reload(); }
    catch (e) { setRequestErr(describeError(e)); }
    finally { setRequestBusy(null); }
  };
  const showRequest = async (id) => {
    setRequestDetail({ loading: true, id });
    try { setRequestDetail({ ...(await H.getPayoutRequest(id)), id }); }
    catch (e) { setRequestDetail({ error: describeError(e), id }); }
  };
  const activeByPayout = new Map(requests.filter((r) => ['REQUESTED', 'APPROVED'].includes(r.status)).map((r) => [r.hotelPayoutId, r]));
  const columns = [
    { key: 'period', header: 'Kỳ', render: (p) => <strong>{p.period}</strong> },
    { key: 'gross', header: 'Giá hợp đồng', align: 'right', render: (p) => money(p.grossVnd) },
    { key: 'comm', header: 'Hoa hồng', align: 'right', render: (p) => money(p.commissionVnd) },
    { key: 'net', header: 'Số nhận', align: 'right', render: (p) => <strong>{money(p.netVnd)}</strong> },
    { key: 'status', header: 'Trạng thái', render: (p) => (p.status === 'PAID' ? <Tag tone="ok">Đã trả</Tag> : <Tag tone="warn">Đã chốt</Tag>) },
    { key: 'paid', header: 'Ngày trả', render: (p) => `${fmtDT(p.paidAt)}${p.paymentRef ? ` (${p.paymentRef})` : ''}` },
    { key: 'act', header: '', render: (p) => (
      <span className="row-actions">
        <button type="button" className="btn btn-sm" onClick={() => toggle(p.id)} data-testid="po-toggle">Chi tiết</button>
        {p.status === 'LOCKED' && p.netVnd > 0 && !activeByPayout.has(p.id) && (
          <button type="button" className="btn btn-sm btn-primary" disabled={requestBusy === p.id} onClick={() => request(p.id)} data-testid="payout-request-create">Yêu cầu chi trả</button>
        )}
        {activeByPayout.has(p.id) && <Tag tone="warn">Đã gửi yêu cầu</Tag>}
      </span>
    ) },
  ];
  const cur = list.items.find((p) => p.id === open);
  return (
    <>
      <PageHeader title="Chi trả" description="Các kỳ Airrest chi trả cho khách sạn (đã chốt). Số nhận = giá hợp đồng trừ hoa hồng." />
      {requestErr && <p className="field-error" role="alert">{requestErr}</p>}
      <DataTable columns={columns} rows={list.items} rowTestid="po-row" loading={list.loading} error={list.err && describeError(list.err)} onRetry={list.reload}
        empty="Chưa có kỳ chi trả nào được chốt." hasMore={list.next != null} onLoadMore={list.loadMore} loadingMore={list.more} />
      <section className="card" data-testid="payout-request-history">
        <h3>Yêu cầu chi trả</h3>
        <DataTable rows={requests} empty="Chưa có yêu cầu chi trả." columns={[
          { key: 'period', header: 'Kỳ', render: (r) => r.period || '—' },
          { key: 'amount', header: 'Số tiền', align: 'right', render: (r) => money(r.amountMinor ?? r.netVnd ?? 0) },
          { key: 'status', header: 'Trạng thái', render: (r) => <Tag tone={REQUEST_STATUS[r.status]?.[1] || 'neutral'}>{REQUEST_STATUS[r.status]?.[0] || r.status}</Tag> },
          { key: 'created', header: 'Ngày yêu cầu', render: (r) => fmtDT(r.createdAt) },
          { key: 'note', header: 'Ghi chú', render: (r) => r.decisionNote || r.paymentRef || '—' },
          { key: 'detail', header: '', render: (r) => <button type="button" className="btn btn-sm" onClick={() => showRequest(r.id)} data-testid="payout-request-detail">Lịch sử</button> },
        ]} />
      </section>
      <Modal open={!!open} onClose={() => setOpen(null)} title={cur ? `Kỳ chi trả ${cur.period}` : 'Chi tiết kỳ chi trả'} size="lg">
        <div data-testid="po-detail">
          {!detail ? <Loading /> : detail.error ? <p className="field-error" role="alert">{detail.error}</p> : (
            <DataTable rows={detail.lines} columns={[
              { key: 'kind', header: 'Loại', render: (l) => KIND[l.kind] || l.kind },
              { key: 'code', header: 'Đơn', render: (l) => l.bookingCode || '' },
              { key: 'gross', header: 'Giá hợp đồng', align: 'right', render: (l) => money(l.grossVnd) },
              { key: 'comm', header: 'Hoa hồng', align: 'right', render: (l) => money(l.commissionVnd) },
              { key: 'net', header: 'Số nhận', align: 'right', render: (l) => money(l.netVnd) },
              { key: 'memo', header: 'Ghi chú', render: (l) => l.memo || '' },
            ]} empty="Kỳ này chưa có dòng chi tiết." />
          )}
        </div>
      </Modal>
      <Modal open={!!requestDetail} onClose={() => setRequestDetail(null)} title="Lịch sử yêu cầu chi trả" size="lg">
        {!requestDetail || requestDetail.loading ? <Loading /> : requestDetail.error ? <p className="field-error" role="alert">{requestDetail.error}</p> : (
          <DataTable rows={requestDetail.history || []} empty="Chưa có lịch sử." columns={[
            { key: 'action', header: 'Trạng thái', render: (r) => REQUEST_STATUS[r.action]?.[0] || r.action },
            { key: 'time', header: 'Thời gian', render: (r) => fmtDT(r.createdAt) },
            { key: 'note', header: 'Ghi chú', render: (r) => r.note || r.paymentRef || '—' },
          ]} />
        )}
      </Modal>
    </>
  );
}
