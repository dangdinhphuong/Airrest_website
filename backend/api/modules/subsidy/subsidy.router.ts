import { Router } from 'express';
import { z } from 'zod';
import { PERM } from '../../../config/permissions';
import { actorOf, writeAudit } from '../../../services/audit';
import { awardRulesSchema, benefitRequestSchema, getBenefit, getBookingSubsidy, listPolicies, planSubsidy, publicPlan, upsertPolicyDraft } from '../../../services/finance/subsidy';
import { db } from '../../../database/pg';
import { AppError } from '../../../lib/errors';
import type { AuthContext } from '../../../lib/jwt';
import { AIRPORTS } from '../../../data/airports';
import { authenticate, requirePermission } from '../../middleware/auth';
import { strictRateLimit } from '../../middleware/rateLimit';
import { validate } from '../../middleware/validate';

// ---- Công khai (modal quyền lợi, khách vãng lai) ----
export const subsidyRouter = Router();

const benefitQuery = z.object({ flightCode: z.string().trim().toUpperCase().regex(/^[A-Z]{2}[0-9]{1,4}$/), flightDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).strict();

// Quyền lợi theo chuyến bay (trạng thái, delay, khoảng cách, chính sách sân bay). Không trả luật chi tiết ngoài mức người lớn/trẻ em.
subsidyRouter.get('/benefit', strictRateLimit, validate({ query: benefitQuery }), async (req, res) => {
  const q = req.valid.query as z.infer<typeof benefitQuery>;
  const { _rules, _flight, _policyRow, ...info } = await getBenefit({ code: q.flightCode, date: q.flightDate });
  res.json({ benefit: info });
});

// Đối chiếu hành khách với dữ liệu sân bay (không giữ chỗ, không ghi). Trả người/trường sai, không bao giờ trả giá trị gốc của sân bay.
subsidyRouter.post('/verify', strictRateLimit, validate({ body: benefitRequestSchema }), async (req, res) => {
  const b = req.valid.body as z.infer<typeof benefitRequestSchema>;
  res.json({ subsidy: publicPlan(await planSubsidy(db, b, [{ lineNo: 1, nightNo: 1, grossVnd: 1_000_000_000_000 }])) });
});

// ---- Quản trị chính sách ưu đãi của sân bay ----
export const adminSubsidyPoliciesRouter = Router();
adminSubsidyPoliciesRouter.use(authenticate);

adminSubsidyPoliciesRouter.get('/', requirePermission(PERM.ADMIN_PAYER_READ), async (_req, res) => {
  res.json({ items: await listPolicies() });
});

// Snapshot subsidy của một booking (người hưởng theo loại, phân bổ phòng/đêm, trạng thái giữ/dùng/nhả) cho Admin.
adminSubsidyPoliciesRouter.get('/bookings/:bookingId', requirePermission(PERM.ADMIN_PAYER_READ), validate({ params: z.object({ bookingId: z.string().uuid() }).strict() }), async (req, res) => {
  const { bookingId } = req.valid.params as { bookingId: string };
  res.json({ subsidy: (await getBookingSubsidy(bookingId)) ?? null });
});

const policyBody = z.object({
  airportCode: z.string().trim().regex(/^[A-Za-z0-9]{3,8}$/),
  policyCode: z.string().trim().min(1).max(120).default('AIRPORT_DISRUPTION_SUBSIDY'),
  effectiveFrom: z.coerce.date(),
  effectiveTo: z.coerce.date().optional(),
  awardRules: awardRulesSchema,
  activate: z.boolean().default(false),
}).strict();

// Mỗi lần lưu tạo PHIÊN BẢN mới (version_no tăng); kích hoạt thì phiên bản ACTIVE cũ cùng (sân bay, mã chính sách) được RETIRED. Booking cũ giữ snapshot luật.
adminSubsidyPoliciesRouter.post('/', requirePermission(PERM.ADMIN_PAYER_MANAGE), validate({ body: policyBody }), async (req, res) => {
  const b = req.valid.body as z.infer<typeof policyBody>;
  const actor = actorOf(req.auth);
  const row = await upsertPolicyDraft({ ...b, actorRef: `${actor.type}:${actor.id ?? 'unknown'}` });
  await writeAudit({ actor, action: b.activate ? 'SUBSIDY_POLICY.ACTIVATE' : 'SUBSIDY_POLICY.CREATE', entity: { type: 'subsidy_policy', id: row.id }, after: { airportCode: b.airportCode, versionNo: row.versionNo, status: b.activate ? 'ACTIVE' : 'DRAFT' }, requestId: String(req.id) });
  res.status(201).json({ policy: row });
});

// ---- Đơn vị chi trả / sân bay tự quản lý chính sách của sân bay thuộc trạm mình ----
export const payerSubsidyPoliciesRouter = Router();
payerSubsidyPoliciesRouter.use(authenticate);

// Sân bay được phép = trạm đang hoạt động của đơn vị; tài khoản khóa theo một trạm chỉ thấy/sửa sân bay của trạm đó.
async function allowedAirports(auth: AuthContext): Promise<string[]> {
  if (!auth.payerId) throw new AppError(403, 'FORBIDDEN', 'Chỉ dành cho tài khoản đơn vị chi trả');
  const rows = (await db.query<{ airportIata: string }>('SELECT airport_iata FROM payer_stations WHERE payer_id = $1 AND active AND ($2::uuid IS NULL OR id = $2) ORDER BY airport_iata', [auth.payerId, auth.payerStationId ?? null])).rows;
  return rows.map((r) => r.airportIata.trim());
}

// Danh mục sân bay chọn được ở form (đã giao với trạm của tài khoản).
payerSubsidyPoliciesRouter.get('/airports', requirePermission(PERM.PAYER_SUBSIDY_READ), async (req, res) => {
  const mine = await allowedAirports(req.auth as AuthContext);
  res.json({ items: AIRPORTS.filter((a) => mine.includes(a.iata)).map((a) => ({ iata: a.iata, name: a.name, city: a.city })) });
});

payerSubsidyPoliciesRouter.get('/', requirePermission(PERM.PAYER_SUBSIDY_READ), async (req, res) => {
  res.json({ items: await listPolicies(await allowedAirports(req.auth as AuthContext)) });
});

payerSubsidyPoliciesRouter.post('/', requirePermission(PERM.PAYER_SUBSIDY_MANAGE), validate({ body: policyBody }), async (req, res) => {
  const auth = req.auth as AuthContext;
  const b = req.valid.body as z.infer<typeof policyBody>;
  if (!(await allowedAirports(auth)).includes(b.airportCode.toUpperCase())) throw new AppError(403, 'AIRPORT_NOT_ALLOWED', 'Sân bay này không thuộc trạm của tài khoản');
  const actor = actorOf(auth);
  const row = await upsertPolicyDraft({ ...b, actorRef: `PAYER:${auth.sub}`, provenance: { source: 'PAYER_UI', payerId: auth.payerId } });
  await writeAudit({ actor, action: b.activate ? 'SUBSIDY_POLICY.ACTIVATE' : 'SUBSIDY_POLICY.CREATE', entity: { type: 'subsidy_policy', id: row.id }, after: { airportCode: b.airportCode, versionNo: row.versionNo, status: b.activate ? 'ACTIVE' : 'DRAFT', payerId: auth.payerId }, requestId: String(req.id) });
  res.status(201).json({ policy: row });
});

// Admin: danh mục sân bay (toàn bộ) cho form chọn thay vì gõ tay.
adminSubsidyPoliciesRouter.get('/airports', requirePermission(PERM.ADMIN_PAYER_READ), async (_req, res) => {
  res.json({ items: AIRPORTS.map((a) => ({ iata: a.iata, name: a.name, city: a.city })) });
});
