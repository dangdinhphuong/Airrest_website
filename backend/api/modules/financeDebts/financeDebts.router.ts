import { Router } from 'express';
import { z } from 'zod';
import { PERM } from '../../../config/permissions';
import { db } from '../../../database/pg';
import { AppError } from '../../../lib/errors';
import type { AuthContext } from '../../../lib/jwt';
import { actorOf } from '../../../services/audit';
import { decideDirectCollection, listDirectCollections, reportDirectCollection } from '../../../services/finance/directCollections';
import { bookingTrace, debtSummary, listDebts } from '../../../services/finance/debtViews';
import { hotelScope } from '../../../services/scope';
import { authenticate, requirePermission } from '../../middleware/auth';
import { idempotent } from '../../middleware/idempotency';
import { validate } from '../../middleware/validate';

const A = (req: { auth?: unknown }) => req.auth as AuthContext;
const idParams = z.object({ id: z.string().uuid() }).strict();
const listQuery = z.object({
  direction: z.enum(['RECEIVABLE', 'PAYABLE']).optional(),
  state: z.enum(['EXPECTED', 'CONFIRMED', 'CANCELLED']).optional(),
  q: z.string().trim().max(40).optional(),
  limit: z.coerce.number().int().min(1).max(300).default(100),
}).strict();
type ListQuery = z.infer<typeof listQuery>;

// ---------------- AIRREST Admin ----------------
export const adminFinanceRouter = Router();
adminFinanceRouter.use(authenticate);

adminFinanceRouter.get('/summary', requirePermission(PERM.ADMIN_PAYMENT_READ), async (_req, res) => { res.json(await debtSummary({})); });
adminFinanceRouter.get('/debts', requirePermission(PERM.ADMIN_PAYMENT_READ), validate({ query: listQuery }), async (req, res) => {
  res.json({ items: await listDebts(req.valid.query as ListQuery) });
});
adminFinanceRouter.get('/bookings/:id/trace', requirePermission(PERM.ADMIN_PAYMENT_READ), validate({ params: idParams }), async (req, res) => {
  res.json(await bookingTrace((req.valid.params as { id: string }).id));
});
adminFinanceRouter.get('/direct-collections', requirePermission(PERM.ADMIN_PAYMENT_READ), validate({ query: z.object({ status: z.enum(['REPORTED', 'VERIFIED', 'REJECTED']).optional() }).strict() }), async (req, res) => {
  res.json({ items: await listDirectCollections({ status: (req.valid.query as { status?: string }).status }) });
});
const decideBody = z.object({ note: z.string().trim().max(500).optional() }).strict();
for (const [path, decision] of [['verify', 'VERIFIED'], ['reject', 'REJECTED']] as const) {
  adminFinanceRouter.post(`/direct-collections/:id/${path}`, requirePermission(PERM.ADMIN_PAYMENT_MANAGE), validate({ params: idParams, body: decideBody }), idempotent(`direct-collection.${path}`), async (req, res) => {
    const auth = A(req);
    res.json(await decideDirectCollection({ id: (req.valid.params as { id: string }).id, decision, note: (req.valid.body as { note?: string }).note, actor: actorOf(auth), decidedBy: auth.sub, requestId: String(req.id) }));
  });
}

// ---------------- Khách sạn (khóa theo hotelId trong token) ----------------
export const hotelFinanceRouter = Router();
hotelFinanceRouter.use(authenticate);

// Khách sạn chỉ thấy khoản AIRREST PHẢI TRẢ mình; không thấy công nợ phải thu của đơn vị chi trả.
hotelFinanceRouter.get('/summary', requirePermission(PERM.HOTEL_FINANCE_READ), async (req, res) => {
  const s = await debtSummary({ hotelId: hotelScope(A(req)).hotelId });
  const { receivable: _r, ...rest } = s;
  res.json(rest);
});
hotelFinanceRouter.get('/debts', requirePermission(PERM.HOTEL_FINANCE_READ), validate({ query: listQuery }), async (req, res) => {
  res.json({ items: await listDebts({ ...(req.valid.query as ListQuery), direction: 'PAYABLE', hotelId: hotelScope(A(req)).hotelId }) });
});
hotelFinanceRouter.get('/bookings/:id/trace', requirePermission(PERM.HOTEL_FINANCE_READ), validate({ params: idParams }), async (req, res) => {
  const t = await bookingTrace((req.valid.params as { id: string }).id, hotelScope(A(req)));
  res.json({ ...t, debts: t.debts.filter((d) => d.direction === 'PAYABLE') }); // không lộ công nợ payer
});
hotelFinanceRouter.get('/direct-collections', requirePermission(PERM.HOTEL_FINANCE_READ), validate({ query: z.object({ status: z.enum(['REPORTED', 'VERIFIED', 'REJECTED']).optional() }).strict() }), async (req, res) => {
  res.json({ items: await listDirectCollections({ hotelId: hotelScope(A(req)).hotelId, status: (req.valid.query as { status?: string }).status }) });
});
const reportBody = z.object({ bookingId: z.string().uuid(), amountVnd: z.number().int().min(1).max(1_000_000_000), reference: z.string().trim().max(200).optional(), note: z.string().trim().max(500).optional() }).strict();
hotelFinanceRouter.post('/direct-collections', requirePermission(PERM.BOOKING_CHECKIN), validate({ body: reportBody }), idempotent('direct-collection.report'), async (req, res) => {
  const auth = A(req);
  const hotelId = hotelScope(auth).hotelId;
  if (!hotelId) throw new AppError(403, 'FORBIDDEN', 'Chỉ dành cho tài khoản khách sạn');
  const b = req.valid.body as z.infer<typeof reportBody>;
  res.status(201).json(await reportDirectCollection({ ...b, hotelId, actor: actorOf(auth), reportedBy: auth.sub, requestId: String(req.id) }));
});

// ---------------- Đơn vị chi trả / sân bay ----------------
export const payerFinanceRouter = Router();
payerFinanceRouter.use(authenticate);

// Tài khoản khóa theo một trạm chỉ thấy công nợ của booking có chuyến bay xuất phát từ sân bay của trạm đó.
async function payerScope(auth: AuthContext) {
  if (!auth.payerId) throw new AppError(403, 'FORBIDDEN', 'Chỉ dành cho tài khoản đơn vị chi trả');
  const airports = auth.payerStationId
    ? (await db.query<{ airportIata: string }>('SELECT airport_iata FROM payer_stations WHERE id = $1 AND payer_id = $2', [auth.payerStationId, auth.payerId])).rows.map((r) => r.airportIata.trim())
    : undefined;
  return { payerId: auth.payerId, ...(airports && { airports }) };
}
payerFinanceRouter.get('/summary', requirePermission(PERM.PAYER_FINANCE_READ), async (req, res) => {
  const { receivable } = await debtSummary(await payerScope(A(req)));
  res.json({ receivable });
});
payerFinanceRouter.get('/receivables', requirePermission(PERM.PAYER_FINANCE_READ), validate({ query: listQuery }), async (req, res) => {
  const items = await listDebts({ ...(req.valid.query as ListQuery), direction: 'RECEIVABLE', ...(await payerScope(A(req))) });
  res.json({ items: items.map(({ hotelId: _h, ...d }) => d) });
});
