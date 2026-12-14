import { Router } from 'express';
import { z } from 'zod';
import { PERM } from '../../../config/permissions';
import { db } from '../../../database/pg';
import { actorOf } from '../../../services/audit';
import type { AuthContext } from '../../../lib/jwt';
import { idParams, limitQuery, seqCursor, uuid } from '../../../lib/zod';
import { requirePermission } from '../../middleware/auth';
import { idempotent } from '../../middleware/idempotency';
import { validate } from '../../middleware/validate';
import { confirmHotelDirectCash, confirmManualTransfer, markRefundDone, markRefundUnknown, reconcilePayments, resolveUnknownRefund, retryRefund } from '../../../services/payments/payments.service';

// Admin: xem giao dịch cổng thanh toán / lệnh hoàn, đối soát gọi tay, thử lại hoàn. Quyền kiểm ở từng route.
export const adminPaymentsRouter = Router();

const listQuery = z.object({
  status: z.string().max(30).optional(),
  bookingId: uuid.optional(),
  method: z.enum(['SEPAY', 'MANUAL_TRANSFER', 'AT_HOTEL_CASH']).optional(),
  anomaly: z.enum(['true']).optional(), // chỉ giao dịch bất thường
  limit: limitQuery,
  cursor: seqCursor.optional(),
});
type ListQuery = z.infer<typeof listQuery>;

async function list(table: 'payments' | 'refunds', q: ListQuery) {
  const where: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, v: unknown) => where.push(sql.replace('?', `$${params.push(v)}`));
  if (q.status) add('status = ?', q.status);
  if (q.bookingId) add('booking_id = ?', q.bookingId);
  if (q.method) add('method = ?', q.method);
  if (q.anomaly && table === 'payments') where.push('anomaly IS NOT NULL');
  if (q.cursor !== undefined) add('seq < ?', q.cursor);
  const rows = (await db.query<{ seq: number }>(`SELECT * FROM ${table} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY seq DESC LIMIT ${q.limit + 1}`, params)).rows;
  const items = rows.slice(0, q.limit);
  return { items, nextCursor: rows.length > q.limit ? items[items.length - 1]!.seq : null };
}

adminPaymentsRouter.get('/payments', requirePermission(PERM.ADMIN_PAYMENT_READ), validate({ query: listQuery }), async (req, res) => {
  res.json(await list('payments', req.valid.query as ListQuery));
});

adminPaymentsRouter.get('/refunds', requirePermission(PERM.ADMIN_PAYMENT_READ), validate({ query: listQuery }), async (req, res) => {
  res.json(await list('refunds', req.valid.query as ListQuery));
});

adminPaymentsRouter.post('/payments/reconcile', requirePermission(PERM.ADMIN_PAYMENT_MANAGE), async (req, res) => {
  res.json(await reconcilePayments(actorOf(req.auth as AuthContext), String(req.id)));
});

const manualCollectionBody = z.object({
  bookingId: uuid,
  amountVnd: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  reference: z.string().trim().min(3).max(200),
  receivedAt: z.coerce.date().optional(),
  note: z.string().trim().max(500).optional(),
}).strict();

adminPaymentsRouter.post('/payments/manual-transfer/confirm', requirePermission(PERM.ADMIN_PAYMENT_MANAGE), validate({ body: manualCollectionBody }), idempotent('payment-manual-transfer-confirm'), async (req, res) => {
  res.json({ payment: await confirmManualTransfer(req.valid.body as z.infer<typeof manualCollectionBody>, actorOf(req.auth as AuthContext), String(req.id)) });
});

adminPaymentsRouter.post('/payments/direct-cash/confirm', requirePermission(PERM.ADMIN_PAYMENT_MANAGE), validate({ body: manualCollectionBody }), idempotent('payment-direct-cash-confirm'), async (req, res) => {
  res.json({ payment: await confirmHotelDirectCash(req.valid.body as z.infer<typeof manualCollectionBody>, actorOf(req.auth as AuthContext), String(req.id)) });
});

// Kế toán đã hoàn tay (SePay không có API hoàn): đánh dấu REFUNDED + ghi sổ cái.
adminPaymentsRouter.post('/refunds/:id/mark-refunded', requirePermission(PERM.ADMIN_PAYMENT_MANAGE), validate({ params: idParams }), async (req, res) => {
  const { id } = req.valid.params as { id: string };
  res.json({ refund: await markRefundDone(id, actorOf(req.auth as AuthContext), String(req.id)) });
});

adminPaymentsRouter.post('/refunds/:id/retry', requirePermission(PERM.ADMIN_PAYMENT_MANAGE), validate({ params: idParams }), async (req, res) => {
  const { id } = req.valid.params as { id: string };
  res.json({ refund: await retryRefund(id, actorOf(req.auth as AuthContext), String(req.id)) });
});

const unknownBody = z.object({
  reference: z.string().trim().min(3).max(200).optional(),
  note: z.string().trim().max(500).optional(),
}).strict();

adminPaymentsRouter.post('/refunds/:id/mark-unknown', requirePermission(PERM.ADMIN_PAYMENT_MANAGE), validate({ params: idParams, body: unknownBody }), idempotent('refund-mark-unknown'), async (req, res) => {
  const { id } = req.valid.params as { id: string };
  res.json({ refund: await markRefundUnknown(id, actorOf(req.auth as AuthContext), req.valid.body as z.infer<typeof unknownBody>, String(req.id)) });
});

const resolveUnknownBody = unknownBody.extend({ outcome: z.enum(['REFUNDED', 'FAILED']) });

adminPaymentsRouter.post('/refunds/:id/resolve-unknown', requirePermission(PERM.ADMIN_PAYMENT_MANAGE), validate({ params: idParams, body: resolveUnknownBody }), idempotent('refund-resolve-unknown'), async (req, res) => {
  const { id } = req.valid.params as { id: string };
  const body = req.valid.body as z.infer<typeof resolveUnknownBody>;
  res.json({ refund: await resolveUnknownRefund(id, body.outcome, actorOf(req.auth as AuthContext), body, String(req.id)) });
});
