import { db, withTransaction } from '../../database/pg';
import { bookingFromRow, type Actor } from '../../database/types';
import { AppError } from '../../lib/errors';
import { writeAudit } from '../audit';

const NOT_COLLECTABLE = ['CANCELLED', 'REJECTED', 'EXPIRED', 'NO_SHOW', 'PENDING_PAYMENT'];

export interface DirectSummary { dueVnd: number; reportedVnd: number; verifiedVnd: number; outstandingVnd: number }

/** Phần khách phải trả TRỰC TIẾP cho khách sạn của một booking (thanh toán AT_HOTEL) và đã ghi nhận/xác minh bao nhiêu. Không ảnh hưởng nghĩa vụ AIRREST. */
export async function directSummary(bookingId: string): Promise<DirectSummary> {
  const b = (await db.query<{ pricing: { totalVnd: number }; paymentMethod: string }>('SELECT pricing, payment_method FROM bookings WHERE id = $1', [bookingId])).rows[0];
  const due = b && b.paymentMethod === 'AT_HOTEL' ? b.pricing.totalVnd : 0;
  const r = (await db.query<{ rep: number; ver: number }>(
    `SELECT COALESCE(SUM(amount_vnd) FILTER (WHERE status = 'REPORTED'),0) AS rep, COALESCE(SUM(amount_vnd) FILTER (WHERE status = 'VERIFIED'),0) AS ver FROM booking_direct_collections WHERE booking_id = $1`, [bookingId])).rows[0]!;
  return { dueVnd: due, reportedVnd: Number(r.rep), verifiedVnd: Number(r.ver), outstandingVnd: Math.max(0, due - Number(r.rep) - Number(r.ver)) };
}

/** Khách sạn ghi nhận số tiền khách đã trả trực tiếp (có thể từng phần). Admin xác minh sau; chưa xác minh thì chưa tính là đã thu. */
export async function reportDirectCollection(i: { bookingId: string; hotelId: string; amountVnd: number; reference?: string; note?: string; actor: Actor; reportedBy: string; requestId?: string }) {
  if (!Number.isSafeInteger(i.amountVnd) || i.amountVnd <= 0) throw new AppError(422, 'INVALID_AMOUNT', 'Số tiền phải là số nguyên dương');
  return withTransaction(async (tx) => {
    const raw = (await tx.query('SELECT * FROM bookings WHERE id = $1 AND hotel_id = $2 FOR UPDATE', [i.bookingId, i.hotelId])).rows[0];
    const b = raw && bookingFromRow(raw);
    if (!b) throw new AppError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy booking');
    if (b.payment.method !== 'AT_HOTEL') throw new AppError(409, 'NOT_DIRECT_PAYMENT', 'Booking này không thanh toán trực tiếp tại khách sạn');
    if (NOT_COLLECTABLE.includes(b.status)) throw new AppError(409, 'BOOKING_NOT_COLLECTABLE', 'Booking ở trạng thái không thể ghi nhận thu tiền');
    const used = Number((await tx.query<{ s: number }>(`SELECT COALESCE(SUM(amount_vnd),0) AS s FROM booking_direct_collections WHERE booking_id = $1 AND status IN ('REPORTED','VERIFIED')`, [b.id])).rows[0]!.s);
    if (used + i.amountVnd > b.pricing.totalVnd) throw new AppError(422, 'DIRECT_COLLECTION_EXCEEDS_DUE', 'Tổng số tiền ghi nhận vượt phần khách phải trả', { dueVnd: b.pricing.totalVnd, recordedVnd: used });
    const row = (await tx.query<{ id: string }>(
      `INSERT INTO booking_direct_collections (booking_id, hotel_id, amount_vnd, reference, note, reported_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [b.id, i.hotelId, i.amountVnd, i.reference ?? null, i.note ?? null, i.reportedBy])).rows[0]!;
    await writeAudit({ actor: i.actor, action: 'DIRECT_COLLECTION.REPORT', entity: { type: 'direct_collection', id: row.id }, hotelId: i.hotelId, bookingId: b.id, after: { amountVnd: i.amountVnd, reference: i.reference }, requestId: i.requestId }, tx);
    return { id: row.id };
  });
}

export async function decideDirectCollection(i: { id: string; decision: 'VERIFIED' | 'REJECTED'; note?: string; actor: Actor; decidedBy: string; requestId?: string }) {
  return withTransaction(async (tx) => {
    const c = (await tx.query<{ id: string; status: string; bookingId: string; hotelId: string; amountVnd: number }>('SELECT * FROM booking_direct_collections WHERE id = $1 FOR UPDATE', [i.id])).rows[0];
    if (!c) throw new AppError(404, 'DIRECT_COLLECTION_NOT_FOUND', 'Không tìm thấy bản ghi thu tiền trực tiếp');
    if (c.status !== 'REPORTED') throw new AppError(409, 'DIRECT_COLLECTION_ALREADY_DECIDED', 'Bản ghi đã được xử lý');
    await tx.query('UPDATE booking_direct_collections SET status = $2, decided_by = $3, decided_at = now(), decision_note = $4 WHERE id = $1', [c.id, i.decision, i.decidedBy, i.note ?? null]);
    await writeAudit({ actor: i.actor, action: `DIRECT_COLLECTION.${i.decision}`, entity: { type: 'direct_collection', id: c.id }, hotelId: c.hotelId, bookingId: c.bookingId, before: { status: 'REPORTED' }, after: { status: i.decision, amountVnd: c.amountVnd }, reasonNote: i.note, requestId: i.requestId }, tx);
    return { id: c.id, status: i.decision };
  });
}

export async function listDirectCollections(f: { hotelId?: string; status?: string; limit?: number }) {
  return (await db.query(
    `SELECT c.id, c.booking_id, b.code AS booking_code, c.hotel_id, h.name AS hotel_name, c.amount_vnd, c.status, c.source, c.reference, c.note, c.decision_note, c.created_at, c.decided_at, (b.pricing->>'totalVnd')::bigint AS due_vnd
       FROM booking_direct_collections c JOIN bookings b ON b.id = c.booking_id JOIN hotels h ON h.id = c.hotel_id
      WHERE ($1::uuid IS NULL OR c.hotel_id = $1) AND ($2::text IS NULL OR c.status = $2) ORDER BY c.created_at DESC LIMIT $3`, [f.hotelId ?? null, f.status ?? null, Math.min(f.limit ?? 50, 200)])).rows;
}
