import { createHash } from 'node:crypto';
import { env } from '../../config/env';
import { db, json, withTransaction, type Db } from '../../database/pg';
import { AppError } from '../../lib/errors';
import type { AuthContext } from '../../lib/jwt';
import { actorOf, writeAudit } from '../audit';
import { notify } from '../notifications';
import { setFinanceLegalEntityContext, sha256, writeFinanceAudit } from '../finance/core';

type Ctx = { auth: AuthContext; requestId: string };
type WorkflowStatus = 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'PAID';

const requestNotFound = () => new AppError(404, 'PAYOUT_REQUEST_NOT_FOUND', 'Không tìm thấy yêu cầu chi trả');
const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');

async function legalEntityId(): Promise<string> {
  if (env.FINANCE_LEGAL_ENTITY_ID) {
    const found = (await db.query<{ id: string }>('SELECT id FROM finance_legal_entities WHERE id = $1', [env.FINANCE_LEGAL_ENTITY_ID])).rows[0];
    if (!found) throw new AppError(503, 'FINANCE_ENTITY_NOT_CONFIGURED', 'FINANCE_LEGAL_ENTITY_ID không tồn tại');
    return found.id;
  }
  const rows = (await db.query<{ id: string }>('SELECT id FROM finance_legal_entities ORDER BY created_at, id LIMIT 2')).rows;
  if (rows.length !== 1) throw new AppError(503, 'FINANCE_ENTITY_NOT_CONFIGURED', 'Cần cấu hình FINANCE_LEGAL_ENTITY_ID khi hệ thống không có đúng một finance legal entity');
  return rows[0]!.id;
}

const workflowSelect = `SELECT w.*, p.period, p.net_vnd, p.status AS hotel_payout_status, h.name AS hotel_name
  FROM finance_hotel_payout_request_workflows w
  JOIN hotel_payouts p ON p.id = w.hotel_payout_id
  JOIN hotels h ON h.id = w.hotel_id`;

async function history(tx: Db, workflowId: string, action: WorkflowStatus, actorId: string, note?: string, paymentRef?: string) {
  await tx.query(
    'INSERT INTO finance_hotel_payout_request_history (workflow_id, action, actor_id, note, payment_ref) VALUES ($1,$2,$3,$4,$5)',
    [workflowId, action, actorId, note ?? null, paymentRef ?? null],
  );
}

export async function createHotelPayoutRequest(c: Ctx, hotelId: string, hotelPayoutId: string, idempotencyKey: string) {
  const entityId = await legalEntityId();
  const result = await withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, entityId);
    const payout = (await tx.query<{ id: string; status: string; netVnd: number; period: string }>(
      'SELECT id, status, net_vnd, period FROM hotel_payouts WHERE id=$1 AND hotel_id=$2 FOR UPDATE', [hotelPayoutId, hotelId],
    )).rows[0];
    if (!payout) throw new AppError(404, 'PAYOUT_NOT_FOUND', 'Không tìm thấy bảng chi trả');
    if (payout.status !== 'LOCKED') throw new AppError(409, 'PAYOUT_NOT_REQUESTABLE', 'Chỉ yêu cầu chi trả cho bảng đã khóa và chưa trả');
    if (payout.netVnd <= 0) throw new AppError(409, 'PAYOUT_NOT_PAYABLE', 'Số tiền chi trả phải lớn hơn 0');

    const immutable = { hotelId, hotelPayoutId, amountMinor: payout.netVnd, currency: 'VND' };
    const payloadHash = sha256(immutable);
    const existing = (await tx.query<{ id: string; payloadHash: string }>(
      'SELECT id, payload_hash FROM finance_payout_requests WHERE legal_entity_id=$1 AND idempotency_key=$2 FOR UPDATE', [entityId, idempotencyKey],
    )).rows[0];
    if (existing) {
      if (existing.payloadHash !== payloadHash) throw new AppError(422, 'IDEMPOTENCY_KEY_REUSED', 'Idempotency-Key đã dùng cho yêu cầu khác');
      const workflow = (await tx.query(`${workflowSelect} WHERE w.payout_request_id=$1`, [existing.id])).rows[0];
      if (!workflow) throw new AppError(409, 'IDEMPOTENCY_EFFECT_MISMATCH', 'Yêu cầu cũ thiếu trạng thái nghiệp vụ');
      return { workflow, duplicate: true };
    }

    const active = (await tx.query<{ id: string }>(
      "SELECT id FROM finance_hotel_payout_request_workflows WHERE hotel_payout_id=$1 AND status IN ('REQUESTED','APPROVED') FOR UPDATE", [hotelPayoutId],
    )).rows[0];
    if (active) throw new AppError(409, 'PAYOUT_REQUEST_ALREADY_ACTIVE', 'Bảng chi trả này đã có yêu cầu đang xử lý');

    const requestRef = `hotel-payout:${hotelPayoutId}:${idempotencyKey}`;
    const reqRow = (await tx.query<{ id: string }>(
      `INSERT INTO finance_payout_requests
       (legal_entity_id,request_ref,hotel_ref,source_type,source_ref,trigger_type,requested_at,idempotency_key,payload_hash,metadata)
       VALUES ($1,$2,$3,'HOTEL_PAYOUT',$4,'ON_DEMAND',now(),$5,$6,$7::jsonb) RETURNING id`,
      [entityId, requestRef.slice(0, 200), hotelId, hotelPayoutId, idempotencyKey, payloadHash, json({ amountMinor: payout.netVnd, currency: 'VND', period: payout.period })],
    )).rows[0]!;
    const workflow = (await tx.query(
      `INSERT INTO finance_hotel_payout_request_workflows
       (legal_entity_id,payout_request_id,hotel_payout_id,hotel_id,amount_minor,currency,requested_by)
       VALUES ($1,$2,$3,$4,$5,'VND',$6) RETURNING *`,
      [entityId, reqRow.id, hotelPayoutId, hotelId, payout.netVnd, c.auth.sub],
    )).rows[0]!;
    await history(tx, workflow.id, 'REQUESTED', c.auth.sub);
    await writeFinanceAudit(tx, { legalEntityId: entityId, actor: { type: 'USER', ref: c.auth.sub }, action: 'FINANCE.PAYOUT.REQUESTED', entityType: 'PAYOUT_REQUEST', entityId: reqRow.id, after: immutable, requestId: c.requestId });
    await writeAudit({ actor: actorOf(c.auth), action: 'HOTEL_PAYOUT.REQUEST', entity: { type: 'hotel_payout_request', id: workflow.id }, hotelId, after: immutable, requestId: c.requestId }, tx);
    return { workflow: { ...workflow, period: payout.period, netVnd: payout.netVnd, hotelPayoutStatus: payout.status }, duplicate: false };
  });
  return result;
}

export async function listOwnHotelPayoutRequests(hotelId: string, limit: number) {
  const entityId = await legalEntityId();
  return withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, entityId);
    const rows = (await tx.query(`${workflowSelect} WHERE w.legal_entity_id=$1 AND w.hotel_id=$2 ORDER BY w.created_at DESC LIMIT $3`, [entityId, hotelId, limit])).rows;
    return { items: rows };
  });
}

export async function listAdminHotelPayoutRequests(q: { status?: WorkflowStatus; hotelId?: string; limit: number }) {
  const entityId = await legalEntityId();
  return withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, entityId);
    const rows = (await tx.query(`${workflowSelect} WHERE w.legal_entity_id=$1 AND ($2::text IS NULL OR w.status=$2) AND ($3::uuid IS NULL OR w.hotel_id=$3) ORDER BY w.created_at DESC LIMIT $4`, [entityId, q.status ?? null, q.hotelId ?? null, q.limit])).rows;
    return { items: rows };
  });
}

export async function getHotelPayoutRequest(id: string, hotelId?: string) {
  const entityId = await legalEntityId();
  return withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, entityId);
    const row = (await tx.query(`${workflowSelect} WHERE w.id=$1 AND w.legal_entity_id=$2 AND ($3::uuid IS NULL OR w.hotel_id=$3)`, [id, entityId, hotelId ?? null])).rows[0];
    if (!row) throw requestNotFound();
    const events = (await tx.query('SELECT id, action, actor_id, note, payment_ref, created_at FROM finance_hotel_payout_request_history WHERE workflow_id=$1 ORDER BY created_at,id', [id])).rows;
    return { request: row, history: events };
  });
}

export async function approveHotelPayoutRequest(c: Ctx, id: string, note?: string) {
  const entityId = await legalEntityId();
  const result = await withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, entityId);
    const row = (await tx.query<any>('SELECT * FROM finance_hotel_payout_request_workflows WHERE id=$1 AND legal_entity_id=$2 FOR UPDATE', [id, entityId])).rows[0];
    if (!row) throw requestNotFound();
    if (row.status !== 'REQUESTED') throw new AppError(409, 'PAYOUT_REQUEST_NOT_PENDING', 'Yêu cầu không còn ở trạng thái chờ duyệt');
    const debtPayload = { direction: 'PAYABLE', counterpartyType: 'HOTEL', counterpartyRef: row.hotelId, sourceType: 'HOTEL_PAYOUT_REQUEST', sourceRef: id, currency: row.currency, expectedMinor: row.amountMinor };
    const debt = (await tx.query<{ id: string }>(
      `INSERT INTO finance_operational_debts
       (legal_entity_id,direction,counterparty_type,counterparty_ref,source_type,source_ref,currency,expected_minor,confirmed_minor,debt_state,collection_status,idempotency_key,payload_hash,metadata)
       VALUES ($1,'PAYABLE','HOTEL',$2,'HOTEL_PAYOUT_REQUEST',$3,$4,$5,$5,'CONFIRMED','OPEN',$6,$7,$8::jsonb)
       RETURNING id`,
      [entityId, row.hotelId, id, row.currency, row.amountMinor, `hotel-payout-approve:${id}`, hash(debtPayload), json({ hotelPayoutId: row.hotelPayoutId })],
    )).rows[0]!;
    const next = (await tx.query(
      `UPDATE finance_hotel_payout_request_workflows SET status='APPROVED',decided_by=$3,decided_at=now(),decision_note=$4,operational_debt_id=$5,updated_at=now()
       WHERE id=$1 AND legal_entity_id=$2 RETURNING *`, [id, entityId, c.auth.sub, note ?? null, debt.id],
    )).rows[0]!;
    await history(tx, id, 'APPROVED', c.auth.sub, note);
    await writeFinanceAudit(tx, { legalEntityId: entityId, actor: { type: 'USER', ref: c.auth.sub }, action: 'OPERATIONAL_DEBT_CREATED_CONFIRMED', entityType: 'FINANCE_OPERATIONAL_DEBT', entityId: debt.id, after: debtPayload, requestId: c.requestId });
    await writeAudit({ actor: actorOf(c.auth), action: 'HOTEL_PAYOUT_REQUEST.APPROVE', entity: { type: 'hotel_payout_request', id }, hotelId: row.hotelId, before: { status: row.status }, after: { status: next.status, operationalDebtId: debt.id }, reasonNote: note, requestId: c.requestId }, tx);
    return { ...next, hotelId: row.hotelId };
  });
  await notify(result.hotelId, 'PAYOUT_REQUEST_UPDATE', { title: 'Yêu cầu chi trả đã được duyệt', refCode: id, dedupeKey: `PAYOUT_REQUEST_APPROVED:${id}` });
  return result;
}

export async function rejectHotelPayoutRequest(c: Ctx, id: string, note: string) {
  const entityId = await legalEntityId();
  const result = await withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, entityId);
    const row = (await tx.query<any>('SELECT * FROM finance_hotel_payout_request_workflows WHERE id=$1 AND legal_entity_id=$2 FOR UPDATE', [id, entityId])).rows[0];
    if (!row) throw requestNotFound();
    if (row.status !== 'REQUESTED') throw new AppError(409, 'PAYOUT_REQUEST_NOT_PENDING', 'Yêu cầu không còn ở trạng thái chờ duyệt');
    const next = (await tx.query("UPDATE finance_hotel_payout_request_workflows SET status='REJECTED',decided_by=$3,decided_at=now(),decision_note=$4,updated_at=now() WHERE id=$1 AND legal_entity_id=$2 RETURNING *", [id, entityId, c.auth.sub, note])).rows[0]!;
    await history(tx, id, 'REJECTED', c.auth.sub, note);
    await writeAudit({ actor: actorOf(c.auth), action: 'HOTEL_PAYOUT_REQUEST.REJECT', entity: { type: 'hotel_payout_request', id }, hotelId: row.hotelId, before: { status: row.status }, after: { status: next.status }, reasonNote: note, requestId: c.requestId }, tx);
    return { ...next, hotelId: row.hotelId };
  });
  await notify(result.hotelId, 'PAYOUT_REQUEST_UPDATE', { title: 'Yêu cầu chi trả đã bị từ chối', body: note, refCode: id, dedupeKey: `PAYOUT_REQUEST_REJECTED:${id}` });
  return result;
}

export async function confirmHotelPayoutPaid(c: Ctx, id: string, paymentRef: string) {
  const entityId = await legalEntityId();
  const result = await withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, entityId);
    const row = (await tx.query<any>('SELECT * FROM finance_hotel_payout_request_workflows WHERE id=$1 AND legal_entity_id=$2 FOR UPDATE', [id, entityId])).rows[0];
    if (!row) throw requestNotFound();
    if (row.status !== 'APPROVED') throw new AppError(409, 'PAYOUT_REQUEST_NOT_APPROVED', 'Chỉ xác nhận đã trả cho yêu cầu đã được duyệt');
    const debt = (await tx.query<any>('SELECT * FROM finance_operational_debts WHERE id=$1 AND legal_entity_id=$2 FOR UPDATE', [row.operationalDebtId, entityId])).rows[0];
    if (!debt || debt.debtState !== 'CONFIRMED' || debt.collectionStatus === 'SETTLED') throw new AppError(409, 'PAYOUT_DEBT_STATE_INVALID', 'Khoản phải trả không ở trạng thái có thể xác nhận thanh toán');
    await tx.query(`UPDATE finance_operational_debts SET funding_verified_minor=confirmed_minor,settled_minor=confirmed_minor,collection_status='SETTLED',version=version+1,updated_at=now() WHERE id=$1 AND legal_entity_id=$2`, [debt.id, entityId]);
    const payout = (await tx.query<any>('SELECT * FROM hotel_payouts WHERE id=$1 AND hotel_id=$2 FOR UPDATE', [row.hotelPayoutId, row.hotelId])).rows[0];
    if (!payout || payout.status !== 'LOCKED') throw new AppError(409, 'PAYOUT_NOT_LOCKED', 'Bảng chi trả không còn ở trạng thái đã khóa');
    await tx.query("UPDATE hotel_payouts SET status='PAID',paid_at=now(),paid_by=$2,payment_ref=$3,version=version+1,updated_at=now() WHERE id=$1", [payout.id, c.auth.sub, paymentRef]);
    const next = (await tx.query("UPDATE finance_hotel_payout_request_workflows SET status='PAID',payment_ref=$3,paid_by=$4,paid_at=now(),updated_at=now() WHERE id=$1 AND legal_entity_id=$2 RETURNING *", [id, entityId, paymentRef, c.auth.sub])).rows[0]!;
    await history(tx, id, 'PAID', c.auth.sub, undefined, paymentRef);
    await writeFinanceAudit(tx, { legalEntityId: entityId, actor: { type: 'USER', ref: c.auth.sub }, action: 'OPERATIONAL_DEBT_SETTLED_MANUAL', entityType: 'FINANCE_OPERATIONAL_DEBT', entityId: debt.id, before: debt, after: { settledMinor: debt.confirmedMinor, collectionStatus: 'SETTLED' }, requestId: c.requestId });
    await writeAudit({ actor: actorOf(c.auth), action: 'HOTEL_PAYOUT_REQUEST.PAID', entity: { type: 'hotel_payout_request', id }, hotelId: row.hotelId, before: { status: row.status }, after: { status: next.status, paymentRef }, requestId: c.requestId }, tx);
    return { ...next, hotelId: row.hotelId };
  });
  await notify(result.hotelId, 'PAYOUT_REQUEST_UPDATE', { title: 'Khoản chi trả đã được xác nhận', body: `Mã thanh toán: ${paymentRef}`, refCode: id, dedupeKey: `PAYOUT_REQUEST_PAID:${id}` });
  return result;
}
