import { db, type Db, withTransaction } from '../../database/pg';
import { logger } from '../../lib/logger';
import { bookingEvents } from '../events';
import { getConfig } from '../systemConfig';
import { setFinanceLegalEntityContext } from './core';
import { legalEntityId } from './entity';
import { cancelDebt, confirmDebt, createOperationalDebtIn, verifyFunding } from './receivablesPayables';
import { allocateProportional, type SubsidyPlan } from './subsidy';

// Nguồn có thẩm quyền cho công nợ THEO BOOKING = finance_operational_debts với hai source_type dưới đây.
// Các dòng source_type 'HOTEL_PAYOUT_REQUEST' (workflow chi trả 048) là công cụ chi trả, KHÔNG cộng vào số dư công nợ.
export const AP_SOURCE = 'BOOKING_HOTEL_PAYABLE';
export const AR_SOURCE = 'BOOKING_SUBSIDY_RECEIVABLE';
export const BOOKING_DEBT_SOURCES = [AP_SOURCE, AR_SOURCE] as const;
const SYSTEM = { type: 'SYSTEM', ref: 'booking-debts' };
const CANCEL_STATUSES = ['CANCELLED', 'REJECTED', 'EXPIRED', 'NO_SHOW'];

export interface ProjectInput {
  bookingId: string; bookingCode: string; hotelId: string;
  paymentMethod: 'SEPAY' | 'AT_HOTEL' | string;
  roomVnd: number; customerPayableVnd: number;
  subsidyPlan?: SubsidyPlan;
}

/**
 * Công nợ DỰ KIẾN (EXPECTED) của một booking, tạo trong CÙNG transaction với booking:
 *  - Thanh toán online (khách trả AIRREST): AIRREST phải trả khách sạn toàn bộ tiền phòng.
 *  - Thanh toán trực tiếp tại khách sạn: AIRREST chỉ phải trả phần subsidy do sân bay chịu (phần khách trả khách sạn là việc của khách).
 *  - Có subsidy: phải thu từng đơn vị chi trả theo phần quyền lợi của hành khách thuộc đơn vị đó.
 * Đơn PAYER (luồng delay cũ) không đi qua đây: bảng kê payer vẫn là nguồn của nó, tránh ghi nhận trùng.
 */
export async function projectBookingDebts(tx: Db, p: ProjectInput): Promise<void> {
  const subsidy = p.subsidyPlan?.ok ? p.subsidyPlan.subsidyUsedVnd : 0;
  const online = p.paymentMethod === 'SEPAY' && p.customerPayableVnd > 0;
  const payableVnd = online ? p.roomVnd : subsidy;
  if (payableVnd <= 0 && subsidy <= 0) return;
  let entityId: string;
  try { entityId = await legalEntityId(); } catch (e) {
    // Môi trường chưa cấu hình pháp nhân finance: không chặn đặt phòng; booking có subsidy đã bị chặn từ planSubsidy nên chỉ còn đơn thường.
    if ((e as { code?: string }).code === 'FINANCE_ENTITY_NOT_CONFIGURED' && !subsidy) { logger.warn({ bookingId: p.bookingId }, 'Bỏ qua công nợ booking: chưa cấu hình finance legal entity'); return; }
    throw e;
  }
  await setFinanceLegalEntityContext(tx, entityId);
  const base = { legalEntityId: entityId, currency: 'VND', actor: SYSTEM };
  if (payableVnd > 0) {
    await createOperationalDebtIn(tx, {
      ...base, direction: 'PAYABLE', counterpartyType: 'HOTEL', counterpartyRef: p.hotelId, sourceType: AP_SOURCE, sourceRef: p.bookingId, expectedMinor: payableVnd,
      idempotencyKey: `booking-ap:${p.bookingId}`, directCollection: !online, airrestLiabilityExplicit: !online, // trực tiếp: chỉ phần payer chịu, khai báo rõ để qua ràng buộc 047
      metadata: { bookingCode: p.bookingCode, basis: online ? 'ROOM_GROSS_CUSTOMER_PAID_AIRREST' : 'SUBSIDY_PORTION_ONLY', roomVnd: p.roomVnd, subsidyVnd: subsidy, customerPayableVnd: p.customerPayableVnd },
    });
  }
  if (subsidy > 0 && p.subsidyPlan) {
    const byPayer = new Map<string, number>();
    for (const x of p.subsidyPlan.passengers) if (x.payerId) byPayer.set(x.payerId, (byPayer.get(x.payerId) ?? 0) + (x.awardVnd ?? 0));
    const payers = [...byPayer.entries()];
    const shares = allocateProportional(payers.map(([, award], i) => ({ lineNo: i + 1, nightNo: 1, grossVnd: award })), subsidy);
    for (const [i, [payerId]] of payers.entries()) {
      const share = shares[i]!.subsidyVnd;
      if (share <= 0) continue;
      await createOperationalDebtIn(tx, {
        ...base, direction: 'RECEIVABLE', counterpartyType: 'PAYER', counterpartyRef: payerId, sourceType: AR_SOURCE, sourceRef: p.bookingId, expectedMinor: share,
        idempotencyKey: `booking-ar:${p.bookingId}:${payerId}`,
        metadata: { bookingCode: p.bookingCode, subsidyVnd: subsidy, payerAwardVnd: byPayer.get(payerId) },
      });
    }
  }
}

type DebtRow = { id: string; direction: 'RECEIVABLE' | 'PAYABLE'; debtState: 'EXPECTED' | 'CONFIRMED' | 'CANCELLED'; expectedMinor: number; confirmedMinor: number; settledMinor: number; fundingVerifiedMinor: number; sourceType: string };

async function reached(): Promise<string[]> {
  const m = (await getConfig('finance.debtRecognition')).value.milestone;
  return m === 'CHECKED_IN' ? ['CHECKED_IN', 'CHECKED_OUT'] : ['CHECKED_OUT'];
}

/** Tiền khách đã trả cho AIRREST và đang giữ của booking (chưa hoàn). */
export async function customerFundsHeld(q: Db, bookingId: string): Promise<number> {
  return Number((await q.query<{ s: number }>(
    `SELECT COALESCE(SUM(received_vnd - refunded_vnd),0) AS s FROM payment_funds_controls WHERE booking_id = $1 AND source_kind = 'AIRREST_COLLECTED' AND state IN ('HELD','PARTIALLY_REFUNDED')`, [bookingId])).rows[0]!.s);
}

/**
 * Đưa công nợ của một booking về đúng trạng thái theo trạng thái booking, idempotent (gọi lặp an toàn):
 *  EXPECTED -> CANCELLED khi hủy/từ chối/hết hạn/no-show trước khi ghi nhận;
 *  EXPECTED -> CONFIRMED khi booking đạt mốc ghi nhận (cấu hình `finance.debtRecognition`);
 *  nguồn tiền của khoản phải trả khách sạn = tiền khách đã trả AIRREST (đang giữ) + phần phải thu sân bay đã thu của booking đó.
 * Mốc dùng ưu đãi (CHECKED_IN), ghi nhận công nợ và đủ điều kiện chi trả (đã có nguồn tiền) là ba mốc tách biệt.
 */
export async function syncBookingDebts(bookingId: string): Promise<void> {
  const entityId = await legalEntityId();
  const b = (await db.query<{ status: string }>('SELECT status FROM bookings WHERE id = $1', [bookingId])).rows[0];
  if (!b) return;
  const read = () => withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, entityId);
    return (await tx.query<DebtRow>(`SELECT id, direction, debt_state, expected_minor, confirmed_minor, settled_minor, funding_verified_minor, source_type FROM finance_operational_debts WHERE source_ref = $1 AND source_type = ANY($2::text[])`, [bookingId, [...BOOKING_DEBT_SOURCES]])).rows;
  });
  let debts = await read();
  if (!debts.length) return;
  const milestone = await reached();
  for (const d of debts.filter((x) => x.debtState === 'EXPECTED')) {
    if (CANCEL_STATUSES.includes(b.status)) await cancelDebt({ legalEntityId: entityId, debtId: d.id, amountMinor: d.expectedMinor, idempotencyKey: `booking-debt-cancel:${d.id}`, actor: SYSTEM });
    else if (milestone.includes(b.status)) await confirmDebt({ legalEntityId: entityId, debtId: d.id, confirmedMinor: d.expectedMinor, idempotencyKey: `booking-debt-confirm:${d.id}`, actor: SYSTEM });
  }
  debts = await read();
  const ap = debts.find((x) => x.sourceType === AP_SOURCE && x.debtState === 'CONFIRMED');
  if (ap) {
    const held = await customerFundsHeld(db, bookingId);
    const arSettled = debts.filter((x) => x.sourceType === AR_SOURCE).reduce((s, x) => s + x.settledMinor, 0);
    const target = Math.min(ap.confirmedMinor, held + arSettled);
    if (target > ap.fundingVerifiedMinor) {
      await verifyFunding({ legalEntityId: entityId, debtId: ap.id, amountMinor: target - ap.fundingVerifiedMinor, idempotencyKey: `booking-funding:${ap.id}:${target}`, actor: SYSTEM });
    }
  }
}

/** Gọi sau khi trạng thái booking/thanh toán đổi; lỗi chỉ ghi log (sweep sẽ đồng bộ lại), không làm hỏng thao tác chính. */
export async function syncBookingDebtsSafe(bookingId: string): Promise<void> {
  try { await syncBookingDebts(bookingId); } catch (e) { logger.error({ err: e, bookingId }, 'Đồng bộ công nợ booking lỗi, sweep sẽ thử lại'); }
}

/** Quét các booking có công nợ lệch trạng thái (phòng khi có đường đổi trạng thái không gọi hook): chạy định kỳ và trước khi đọc báo cáo. */
export async function syncPendingBookingDebts(limit = 200): Promise<number> {
  const entityId = await legalEntityId();
  const milestone = await reached();
  const ids = await withTransaction(async (tx) => {
    await setFinanceLegalEntityContext(tx, entityId);
    return (await tx.query<{ id: string }>(
      `SELECT DISTINCT d.source_ref AS id FROM finance_operational_debts d JOIN bookings b ON b.id::text = d.source_ref
        WHERE d.source_type = ANY($1::text[]) AND (
          (d.debt_state = 'EXPECTED' AND b.status = ANY($2::text[]))
          OR (d.debt_state = 'CONFIRMED' AND d.direction = 'PAYABLE' AND d.funding_verified_minor < d.confirmed_minor))
        LIMIT $3`, [[...BOOKING_DEBT_SOURCES], [...CANCEL_STATUSES, ...milestone], limit])).rows.map((r) => r.id);
  });
  for (const id of ids) await syncBookingDebtsSafe(id);
  return ids.length;
}

/** Đồng bộ công nợ theo sự kiện booking (phát sau commit, kể cả thanh toán thành công) + sweep dự phòng. Trả hàm dừng. */
export function startBookingDebtSync(intervalSec = 30): () => void {
  const onChange = (c: { code: string }) => void (async () => {
    const row = (await db.query<{ id: string }>('SELECT id FROM bookings WHERE code = $1', [c.code])).rows[0];
    if (row) await syncBookingDebtsSafe(row.id);
  })().catch((err) => logger.error({ err, code: c.code }, 'Hook công nợ booking lỗi'));
  bookingEvents.on('change', onChange);
  const timer = intervalSec > 0 ? setInterval(() => void syncPendingBookingDebts().catch((err) => logger.error({ err }, 'Sweep công nợ booking lỗi')), intervalSec * 1000) : undefined;
  return () => { bookingEvents.off('change', onChange); if (timer) clearInterval(timer); };
}
