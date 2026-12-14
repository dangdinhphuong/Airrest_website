import { db, withTransaction, type Db } from '../../database/pg';
import { AppError } from '../../lib/errors';
import { directSummary, listDirectCollections } from './directCollections';
import { AP_SOURCE, AR_SOURCE, BOOKING_DEBT_SOURCES, syncPendingBookingDebts } from './bookingDebts';
import { setFinanceLegalEntityContext } from './core';
import { legalEntityId } from './entity';
import { getBookingSubsidy } from './subsidy';

export interface DebtScope { hotelId?: string; payerId?: string; airports?: string[] }
export interface DebtFilters extends DebtScope { direction?: 'RECEIVABLE' | 'PAYABLE'; state?: string; q?: string; limit?: number }

async function inCtx<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
  const entityId = await legalEntityId();
  return withTransaction(async (tx) => { await setFinanceLegalEntityContext(tx, entityId); return fn(tx); });
}

// WHERE chung cho danh sách/tổng hợp. Phạm vi (hotel/payer/sân bay của trạm) luôn do server áp, không tin tham số client.
function where(f: DebtFilters) {
  const p: unknown[] = [[...BOOKING_DEBT_SOURCES]];
  const w = ['d.source_type = ANY($1::text[])'];
  const add = (sql: string, v: unknown) => w.push(sql.replace('?', `$${p.push(v)}`));
  if (f.hotelId) add('b.hotel_id = ?', f.hotelId);
  if (f.payerId) { w.push("d.counterparty_type = 'PAYER'"); add('d.counterparty_ref = ?', f.payerId); }
  if (f.airports) add('EXISTS (SELECT 1 FROM booking_subsidies bs JOIN flights fl ON fl.id = bs.flight_id WHERE bs.booking_id = b.id AND fl.origin = ANY(?::text[]))', f.airports);
  if (f.direction) add('d.direction = ?', f.direction);
  if (f.state) add('d.debt_state = ?', f.state);
  if (f.q) add("(b.code ILIKE ? || '%')", f.q.replace(/[%_\\]/g, '\\$&'));
  return { sql: w.join(' AND '), p };
}
const FROM = `FROM finance_operational_debts d JOIN bookings b ON b.id::text = d.source_ref JOIN hotels h ON h.id = b.hotel_id LEFT JOIN payers pa ON d.counterparty_type = 'PAYER' AND pa.id::text = d.counterparty_ref`;

export interface DebtItem {
  id: string; direction: 'RECEIVABLE' | 'PAYABLE'; state: string; collectionStatus: string; bookingId: string; bookingCode: string; bookingStatus: string;
  hotelId: string; hotelName: string; counterpartyType: string; counterpartyName: string;
  expectedVnd: number; confirmedVnd: number; fundingVerifiedVnd: number; settledVnd: number; outstandingVnd: number; payoutEligibleVnd: number;
  basis?: string; createdAt: Date;
}

export async function listDebts(f: DebtFilters): Promise<DebtItem[]> {
  await syncPendingBookingDebts().catch(() => 0);
  const { sql, p } = where(f);
  return inCtx(async (tx) => (await tx.query<any>(
    `SELECT d.id, d.direction, d.debt_state, d.collection_status, d.expected_minor, d.confirmed_minor, d.funding_verified_minor, d.settled_minor, d.metadata, d.created_at,
            d.counterparty_type, b.id AS booking_id, b.code AS booking_code, b.status AS booking_status, h.id AS hotel_id, h.name AS hotel_name,
            CASE WHEN d.counterparty_type = 'HOTEL' THEN h.name ELSE COALESCE(pa.name, d.counterparty_ref) END AS counterparty_name
       ${FROM} WHERE ${sql} ORDER BY d.created_at DESC, d.id LIMIT ${Math.min(f.limit ?? 100, 300)}`, p)).rows.map((r): DebtItem => {
    const confirmed = r.debtState === 'CONFIRMED' ? r.confirmedMinor : 0;
    return {
      id: r.id, direction: r.direction, state: r.debtState, collectionStatus: r.collectionStatus, bookingId: r.bookingId, bookingCode: r.bookingCode, bookingStatus: r.bookingStatus,
      hotelId: r.hotelId, hotelName: r.hotelName, counterpartyType: r.counterpartyType, counterpartyName: r.counterpartyName,
      expectedVnd: r.expectedMinor, confirmedVnd: confirmed, fundingVerifiedVnd: r.fundingVerifiedMinor ?? 0, settledVnd: r.settledMinor ?? 0, outstandingVnd: Math.max(0, confirmed - (r.settledMinor ?? 0)),
      // Đủ điều kiện chi trả (FUNDED_PAYOUT): khoản phải trả đã ghi nhận CHÍNH THỨC và nguồn tiền đã xác minh phủ toàn bộ
      payoutEligibleVnd: r.direction === 'PAYABLE' && r.debtState === 'CONFIRMED' && (r.fundingVerifiedMinor ?? 0) >= r.confirmedMinor ? Math.max(0, r.confirmedMinor - (r.settledMinor ?? 0)) : 0,
      basis: r.metadata?.basis, createdAt: r.createdAt,
    };
  }));
}

export async function debtSummary(f: DebtScope) {
  await syncPendingBookingDebts().catch(() => 0);
  const { sql, p } = where(f);
  const rows = await inCtx(async (tx) => (await tx.query<any>(
    `SELECT d.direction, d.debt_state, COUNT(*) AS n, COALESCE(SUM(d.expected_minor),0) AS expected, COALESCE(SUM(d.confirmed_minor),0) AS confirmed, COALESCE(SUM(d.settled_minor),0) AS settled,
            COALESCE(SUM(d.funding_verified_minor),0) AS funded,
            COALESCE(SUM(CASE WHEN d.direction='PAYABLE' AND d.debt_state='CONFIRMED' AND d.funding_verified_minor >= d.confirmed_minor THEN d.confirmed_minor - d.settled_minor ELSE 0 END),0) AS eligible
       ${FROM} WHERE ${sql} GROUP BY d.direction, d.debt_state`, p)).rows);
  const g = (dir: string, st: string, k: string) => Number(rows.find((r: any) => r.direction === dir && r.debtState === st)?.[k] ?? 0);
  const side = (dir: 'RECEIVABLE' | 'PAYABLE') => ({
    expectedVnd: g(dir, 'EXPECTED', 'expected'), // dự kiến (chưa ghi nhận)
    recognizedVnd: g(dir, 'CONFIRMED', 'confirmed'), // chính thức
    settledVnd: g(dir, 'CONFIRMED', 'settled'), // đã thu / đã chi
    outstandingVnd: g(dir, 'CONFIRMED', 'confirmed') - g(dir, 'CONFIRMED', 'settled'),
    cancelledVnd: g(dir, 'CANCELLED', 'expected'),
    ...(dir === 'PAYABLE' && { fundingVerifiedVnd: g(dir, 'CONFIRMED', 'funded'), payoutEligibleVnd: g(dir, 'CONFIRMED', 'eligible') }),
  });
  // Tiền khách đã trả AIRREST: đang giữ / đã hoàn; và tiền khách trả trực tiếp tại khách sạn (không phải tiền AIRREST).
  const fp: unknown[] = [];
  const fw: string[] = [];
  if (f.hotelId) fw.push(`c.hotel_id = $${fp.push(f.hotelId)}`);
  const funds = f.payerId ? undefined : (await db.query<any>(
    `SELECT COALESCE(SUM(received_vnd - refunded_vnd) FILTER (WHERE c.source_kind='AIRREST_COLLECTED' AND c.state IN ('HELD','PARTIALLY_REFUNDED')),0) AS held,
            COALESCE(SUM(refunded_vnd) FILTER (WHERE c.source_kind='AIRREST_COLLECTED'),0) AS refunded,
            COALESCE(SUM(received_vnd) FILTER (WHERE c.source_kind='HOTEL_DIRECT'),0) AS hotel_direct
       FROM payment_funds_controls c ${fw.length ? `WHERE ${fw.join(' AND ')}` : ''}`, fp)).rows[0];
  const dp: unknown[] = [];
  const dw = f.hotelId ? `AND b.hotel_id = $${dp.push(f.hotelId)}` : '';
  const direct = f.payerId ? undefined : (await db.query<any>(
    `SELECT COALESCE(SUM((b.pricing->>'totalVnd')::bigint),0) AS due,
            COALESCE((SELECT SUM(c.amount_vnd) FROM booking_direct_collections c JOIN bookings b2 ON b2.id = c.booking_id WHERE c.status = 'VERIFIED' ${f.hotelId ? 'AND b2.hotel_id = $1' : ''}),0) AS verified,
            COALESCE((SELECT SUM(c.amount_vnd) FROM booking_direct_collections c JOIN bookings b2 ON b2.id = c.booking_id WHERE c.status = 'REPORTED' ${f.hotelId ? 'AND b2.hotel_id = $1' : ''}),0) AS reported
       FROM bookings b WHERE b.payment_method = 'AT_HOTEL' AND b.status NOT IN ('CANCELLED','REJECTED','EXPIRED','NO_SHOW','PENDING_PAYMENT') AND b.pricing->>'totalVnd' IS NOT NULL ${dw}`, dp)).rows[0];
  return {
    receivable: side('RECEIVABLE'), payable: side('PAYABLE'),
    ...(funds && { customerFunds: { heldVnd: Number(funds.held), refundedVnd: Number(funds.refunded), paidDirectToHotelVnd: Number(funds.hotelDirect) } }),
    ...(direct && { directCollections: { dueVnd: Number(direct.due), verifiedVnd: Number(direct.verified), reportedVnd: Number(direct.reported), outstandingVnd: Math.max(0, Number(direct.due) - Number(direct.verified) - Number(direct.reported)) } }),
  };
}

/** Truy vết một booking: tiền khách -> subsidy -> công nợ -> thu trực tiếp (-> chi trả ở Giai đoạn 3). scope.hotelId khóa theo khách sạn. */
export async function bookingTrace(bookingId: string, scope: { hotelId?: string } = {}) {
  await syncPendingBookingDebts().catch(() => 0);
  const b = (await db.query<any>(`SELECT b.id, b.code, b.status, b.hotel_id, h.name AS hotel_name, b.pricing, b.payment_method, b.payment_status, b.paid_vnd, b.refunded_vnd, b.stay FROM bookings b JOIN hotels h ON h.id = b.hotel_id WHERE b.id = $1 AND ($2::uuid IS NULL OR b.hotel_id = $2)`, [bookingId, scope.hotelId ?? null])).rows[0];
  if (!b) throw new AppError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy booking');
  const payments = (await db.query('SELECT id, method, status, amount_vnd, txn_ref, paid_at FROM payments WHERE booking_id = $1 ORDER BY created_at', [bookingId])).rows;
  const funds = (await db.query('SELECT payment_id, source_kind, holder, state, received_vnd, refunded_vnd FROM payment_funds_controls WHERE booking_id = $1', [bookingId])).rows;
  const subsidy = await getBookingSubsidy(bookingId);
  const debts = (await listDebts({ hotelId: scope.hotelId, limit: 300 })).filter((d) => d.bookingId === bookingId);
  const direct = { summary: await directSummary(bookingId), items: (await listDirectCollections({ hotelId: scope.hotelId, limit: 200 })).filter((c: any) => c.bookingId === bookingId) };
  return { booking: b, payments, funds, subsidy: subsidy ?? null, debts, directCollections: direct };
}

export const AP_SOURCE_TYPE = AP_SOURCE;
export const AR_SOURCE_TYPE = AR_SOURCE;
