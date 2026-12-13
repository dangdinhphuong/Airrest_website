import { Router } from 'express';
import { z } from 'zod';
import { PERM } from '../../../config/permissions';
import { db } from '../../../database/pg';
import { limitQuery, seqCursor, uuid } from '../../../lib/zod';
import { requirePermission } from '../../middleware/auth';
import { validate } from '../../middleware/validate';

// FR-ADM-09: tra cứu nhật ký. Chỉ đọc — không có API sửa/xóa nhật ký.
export const auditRouter = Router();

const auditQuery = z
  .object({
    entityType: z.string().min(1).max(50).optional(),
    entityId: z.string().min(1).max(50).optional(),
    actorId: z.string().min(1).max(50).optional(),
    action: z.string().min(1).max(80).optional(),
    hotelId: uuid.optional(),
    bookingId: uuid.optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
    limit: limitQuery,
    cursor: seqCursor.optional(), // id của dòng cuối trang trước (mới nhất trước: lấy dòng có id nhỏ hơn)
  })
  .refine((q) => !q.entityId || q.entityType, { message: 'entityId cần đi kèm entityType', path: ['entityType'] });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTOR_TYPE_LABELS: Record<string, string> = {
  GUEST: 'Khách vãng lai',
  USER: 'Người dùng',
  HOTEL: 'Nhân viên khách sạn',
  ADMIN: 'Quản trị viên',
  DRIVER: 'Tài xế',
  PASSENGER: 'Khách hàng',
  PAYER: 'Đơn vị chi trả',
  SYSTEM: 'Hệ thống',
};

auditRouter.get('/audit-logs', requirePermission(PERM.AUDIT_READ), validate({ query: auditQuery }), async (req, res) => {
  const q = req.valid.query as z.infer<typeof auditQuery>;
  const where: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, v: unknown) => where.push(sql.replace('?', `$${params.push(v)}`));
  if (q.entityType) add('entity_type = ?', q.entityType);
  if (q.entityId) add('entity_id = ?', q.entityId);
  if (q.actorId) add("actor->>'id' = ?", q.actorId);
  if (q.action) add('action = ?', q.action);
  if (q.hotelId) add('hotel_id = ?', q.hotelId);
  if (q.bookingId) add('booking_id = ?', q.bookingId);
  if (q.from) add('ts >= ?', q.from);
  if (q.to) add('ts < ?', q.to);
  if (q.cursor !== undefined) add('id < ?', q.cursor);

  const rows = (
    await db.query<{
      id: number;
      entityType: string;
      entityId: string;
      actor?: { type?: string; id?: string; [key: string]: unknown };
    }>(
      `SELECT * FROM audit_logs ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY id DESC LIMIT ${q.limit + 1}`,
      params,
    )
  ).rows;
  const page = rows.slice(0, q.limit);
  const actorIds = [...new Set(page
    .map((row) => row.actor?.id)
    .filter((id): id is string => !!id && UUID_RE.test(id)))];
  const profiles = actorIds.length
    ? (await db.query<{
      id: string;
      fullName: string;
      email?: string;
      adminRole?: string;
      roleNames: string[];
    }>(
      `SELECT a.id, a.full_name, a.email, a.admin_role,
        COALESCE(array_agg(DISTINCT r.name) FILTER (WHERE r.name IS NOT NULL), ARRAY[]::text[]) AS role_names
       FROM accounts a
       LEFT JOIN roles r ON r.id = ANY(a.role_ids)
       WHERE a.id = ANY($1::uuid[])
       GROUP BY a.id`,
      [actorIds],
    )).rows
    : [];
  const profilesById = new Map(profiles.map((profile) => [profile.id, profile]));
  const items = page.map(({ entityType, entityId, ...row }) => {
    const actor = row.actor || {};
    const profile = actor.id ? profilesById.get(actor.id) : undefined;
    const fallback = ACTOR_TYPE_LABELS[actor.type || ''] || 'Không rõ tài khoản';
    const roleNames = profile?.roleNames || [];
    return {
      ...row,
      actor: {
        ...actor,
        name: profile?.fullName || fallback,
        fullName: profile?.fullName || fallback,
        email: profile?.email,
        roleName: roleNames.join(', ') || profile?.adminRole || fallback,
        profileIsCurrent: !!profile,
      },
      entity: { type: entityType, id: entityId },
    };
  });
  res.json({ items, nextCursor: rows.length > q.limit ? items[items.length - 1]!.id : null });
});
