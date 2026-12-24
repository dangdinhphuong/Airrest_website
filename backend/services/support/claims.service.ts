import type { ClaimStatusBody, CreateClaimBody } from '@airrest/validation';
import { db, withTransaction, type Db } from '../../database/pg';
import type { SupportTicketDoc } from '../../database/types';
import { generateTicketCode } from '../../lib/codes';
import { AppError, isDuplicateKey } from '../../lib/errors';
import type { AuthContext } from '../../lib/jwt';
import { actorOf, writeAudit } from '../audit';

const GUEST = { type: 'GUEST' } as const;

type ClaimStatus = 'RECEIVED' | ClaimStatusBody['status'];
const FINAL: ClaimStatus[] = ['COMPLETED', 'REJECTED'];
const NEXT: Record<ClaimStatus, ClaimStatus[]> = {
  RECEIVED: ['SENT_TO_AIRLINE', 'REJECTED'],
  SENT_TO_AIRLINE: ['AIRLINE_REPLIED', 'REJECTED'],
  AIRLINE_REPLIED: ['COMPLETED', 'REJECTED'],
  COMPLETED: [],
  REJECTED: [],
};
const STATUS_VI: Record<ClaimStatus, string> = {
  RECEIVED: 'Airrest đã nhận hồ sơ', SENT_TO_AIRLINE: 'Đã gửi hãng hàng không', AIRLINE_REPLIED: 'Hãng đã phản hồi',
  COMPLETED: 'Hồ sơ hoàn tất', REJECTED: 'Hồ sơ không được chấp nhận',
};
const REQUEST_VI: Record<CreateClaimBody['requests'][number], string> = {
  COMPENSATION: 'Bồi thường ứng trước', REFUND: 'Hoàn vé', CARE_REIMBURSEMENT: 'Hoàn chi phí ăn uống', ACCOMMODATION: 'Chỗ nghỉ / hoàn chi phí lưu trú',
};

export async function createClaim(input: CreateClaimBody, requestId?: string, accountId?: string): Promise<{ code: string; status: ClaimStatus }> {
  const flight = (await db.query<{ id: string; status: string }>('SELECT id, status FROM flights WHERE code = $1 AND flight_date = $2::date', [input.flightCode, input.flightDate])).rows[0];
  if (!flight) throw new AppError(404, 'FLIGHT_NOT_FOUND', 'Không tìm thấy chuyến bay (dữ liệu mô phỏng)');
  if (flight.status === 'ONTIME') throw new AppError(422, 'FLIGHT_NOT_DISRUPTED', 'Chuyến bay không bị chậm hoặc hủy nên chưa thể gửi yêu cầu quyền lợi');
  const day = input.flightDate.split('-').reverse().join('/');
  const summary = [
    `Chuyến ${input.flightCode} ngày ${day}. Mã đặt chỗ: ${input.pnr}.`,
    `Đề nghị: ${input.requests.map((r) => REQUEST_VI[r]).join('; ')}.`,
    ...(input.note ? [`Ghi chú: ${input.note}`] : []),
    'Tôi đồng ý ủy quyền cho Airrest liên hệ hãng hàng không về hồ sơ này.',
  ].join('\n');
  for (let attempt = 0; attempt < 3; attempt++) {
    const code = generateTicketCode();
    try {
      return await withTransaction(async (tx) => {
        if (input.requests.includes('COMPENSATION')) await assertNotDiscounted(tx, flight.id, input.phone, input.pnr);
        const t = (
          await tx.query<SupportTicketDoc>(
            'INSERT INTO support_tickets (code, contact, subject, account_id) VALUES ($1,$2::jsonb,$3,$4) RETURNING *',
            [code, JSON.stringify({ fullName: input.fullName, phone: input.phone, email: input.email }), `Quyền lợi chuyến ${input.flightCode} ngày ${day}`, accountId ?? null],
          )
        ).rows[0]!;
        await tx.query('INSERT INTO support_messages (ticket_id, author, body) VALUES ($1,$2::jsonb,$3)', [t.id, JSON.stringify({ ...GUEST, name: input.fullName }), summary]);
        await tx.query('INSERT INTO airline_claims (ticket_id, flight_id, phone, pnr, requests, consented_at) VALUES ($1,$2,$3,$4,$5,now())', [t.id, flight.id, input.phone, input.pnr, input.requests]);
        await writeAudit({ actor: GUEST, action: 'CLAIM.CREATE', entity: { type: 'support_ticket', id: t.id }, after: { code, flightCode: input.flightCode, requests: input.requests }, requestId }, tx);
        return { code, status: 'RECEIVED' as const };
      });
    } catch (e) {
      if (!isDuplicateKey(e)) throw e;
      // Trùng hồ sơ đang mở (cùng chuyến + SĐT) khác với trùng mã ticket (thử mã mới).
      const open = await db.query("SELECT 1 FROM airline_claims WHERE flight_id = $1 AND phone = $2 AND status NOT IN ('COMPLETED','REJECTED')", [flight.id, input.phone]);
      if (open.rows[0]) throw new AppError(409, 'CLAIM_EXISTS', 'Bạn đã có hồ sơ đang xử lý cho chuyến bay này');
    }
  }
  throw new AppError(500, 'CODE_GENERATION_FAILED', 'Không tạo được mã hồ sơ');
}

// Đã được trừ tiền bồi thường vào đơn phòng (cùng chuyến, theo SĐT đặt phòng hoặc mã đặt chỗ) thì không đòi bồi thường lần nữa.
async function assertNotDiscounted(q: Db, flightId: string, phone: string, pnr: string) {
  const r = await q.query<{ code: string }>(
    `SELECT b.code FROM booking_subsidies s JOIN bookings b ON b.id = s.booking_id
      WHERE s.flight_id = $1 AND s.status <> 'RELEASED'
        AND (b.guest->>'phone' = $2 OR EXISTS (SELECT 1 FROM booking_subsidy_passengers sp JOIN delay_flight_pax p ON p.id = sp.pax_id
                                                 WHERE sp.booking_subsidy_id = s.id AND sp.active AND upper(p.pnr) = $3))
      LIMIT 1`,
    [flightId, phone, pnr],
  );
  if (r.rows[0]) throw new AppError(409, 'ALREADY_DISCOUNTED', 'Tiền bồi thường của chuyến này đã được trừ vào đơn đặt phòng nên không gửi yêu cầu bồi thường thêm. Bạn vẫn gửi được yêu cầu khác (hoàn vé, chi phí ăn uống…).');
}

/** Thông tin hồ sơ của một ticket (null nếu là ticket thường). */
export async function claimOfTicket(ticketId: string, q: Db = db) {
  const c = (
    await q.query<{ status: ClaimStatus; pnr: string; requests: string[]; flightCode: string; flightDate: string; consentedAt: Date; updatedAt: Date }>(
      `SELECT c.status, c.pnr, c.requests, c.consented_at, c.updated_at, f.code AS flight_code, to_char(f.flight_date, 'YYYY-MM-DD') AS flight_date
       FROM airline_claims c JOIN flights f ON f.id = c.flight_id WHERE c.ticket_id = $1`,
      [ticketId],
    )
  ).rows[0];
  return c ? { ...c, statusLabel: STATUS_VI[c.status], open: !FINAL.includes(c.status) } : null;
}

// Nhân viên chuyển bước hồ sơ: ghi tin nhắn công khai cho khách và đồng bộ trạng thái ticket.
export async function updateClaimStatus(auth: AuthContext, ticketId: string, input: ClaimStatusBody, requestId?: string) {
  return withTransaction(async (tx) => {
    const c = (await tx.query<{ status: ClaimStatus }>('SELECT status FROM airline_claims WHERE ticket_id = $1 FOR UPDATE', [ticketId])).rows[0];
    if (!c) throw new AppError(404, 'CLAIM_NOT_FOUND', 'Ticket này không có hồ sơ quyền lợi');
    if (!NEXT[c.status].includes(input.status)) throw new AppError(409, 'INVALID_TRANSITION', `Không thể chuyển ${c.status} -> ${input.status}`);
    const done = FINAL.includes(input.status);
    await tx.query('UPDATE airline_claims SET status = $2, updated_at = now() WHERE ticket_id = $1', [ticketId, input.status]);
    await tx.query(
      `UPDATE support_tickets SET status = $2, assignee_id = COALESCE(assignee_id, $3), resolved_at = CASE WHEN $2 = 'RESOLVED' THEN now() ELSE resolved_at END, updated_at = now() WHERE id = $1`,
      [ticketId, done ? 'RESOLVED' : 'IN_PROGRESS', auth.sub],
    );
    const body = input.message ? `${STATUS_VI[input.status]}. ${input.message}` : `${STATUS_VI[input.status]}.`;
    await tx.query('INSERT INTO support_messages (ticket_id, author, body) VALUES ($1,$2::jsonb,$3)', [ticketId, JSON.stringify(actorOf(auth)), body]);
    await writeAudit({ actor: actorOf(auth), action: 'CLAIM.STATUS', entity: { type: 'support_ticket', id: ticketId }, before: { status: c.status }, after: { status: input.status }, requestId }, tx);
    return claimOfTicket(ticketId, tx);
  });
}
