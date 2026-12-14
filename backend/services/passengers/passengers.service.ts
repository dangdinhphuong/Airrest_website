import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AIRPORTS } from '../../data/airports';
import { db, withTransaction } from '../../database/pg';
import { bookingFromRow, type AccountDoc, type BookingStatus } from '../../database/types';
import { AppError, isDuplicateKey } from '../../lib/errors';
import { signAccountToken, signGuestToken } from '../../lib/jwt';
import { hashPassword, verifyPassword } from '../../lib/password';
import { getDecision, lookupBooking, toGuestView } from '../bookings/bookings.service';
import { guestShuttleState } from '../shuttle/guestView';
import { syncSepayPayment } from '../payments/payments.service';
import { writeAudit } from '../audit';

// Luật tên đăng nhập khớp mock FE (apps/web/src/mock/users.js): tối đa 50 ký tự, không giống email/SĐT (BR-002: không chứa "@" hoặc dãy ≥ 6 chữ số).
export const USERNAME_MAX = 50;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

export const usernameSchema = z
  .string()
  .transform((s) => s.normalize('NFC').trim())
  .pipe(
    z
      .string()
      .min(1, 'Nhập tên đăng nhập.')
      .max(USERNAME_MAX, `Tên đăng nhập tối đa ${USERNAME_MAX} ký tự.`)
      .refine((s) => !/[\u0000-\u001f\u007f<>&"'`\\]/.test(s), 'Tên đăng nhập chứa ký tự không hợp lệ.')
      .refine((s) => !/@|\d{6,}/.test(s), 'Không nhập email hoặc số điện thoại. Airrest không thu thông tin liên hệ (BR-002).'),
  );
export const passengerPassword = z.string().min(PASSWORD_MIN, `Mật khẩu tối thiểu ${PASSWORD_MIN} ký tự.`).max(PASSWORD_MAX);

export const registerBody = z.object({
  email: z.string().trim().toLowerCase().email('Email không hợp lệ.').max(200),
  username: usernameSchema,
  password: passengerPassword,
  fullName: z.string().trim().max(100).optional(),
});
export const loginBody = z.object({ username: z.string().max(200), password: z.string().min(1).max(PASSWORD_MAX) });
export const changePasswordBody = z.object({ currentPassword: z.string().min(1).max(PASSWORD_MAX), newPassword: passengerPassword });
// Cấu hình cá nhân: thay nguyên khối khi gửi (không trộn từng trường). Không có SĐT/email (BR-002).
export const preferencesSchema = z
  .object({
    airport: z.string().length(3).transform((s) => s.toUpperCase()).refine((c) => AIRPORTS.some((a) => a.iata === c), 'Sân bay không hợp lệ.').optional(),
    adults: z.number().int().min(1).max(30).optional(),
    children: z.number().int().min(0).max(29).optional(),
    rooms: z.number().int().min(1).max(5).optional(),
    paymentMethod: z.enum(['AT_HOTEL', 'SEPAY']).optional(),
  })
  .strict()
  .refine((p) => (p.adults ?? 1) + (p.children ?? 0) <= 30, { message: 'Tổng số khách tối đa 30.', path: ['children'] });
export const patchProfileBody = z
  .object({ fullName: z.string().trim().min(1, 'Nhập họ và tên.').max(100).optional(), preferences: preferencesSchema.optional() })
  .refine((b) => b.fullName !== undefined || b.preferences !== undefined, { message: 'Không có gì để cập nhật.' });
export const meTicketsQuery = z.object({ limit: z.coerce.number().int().min(1).max(100).default(20), cursor: z.coerce.number().int().min(0).optional() });
export const meBookingsQuery = z.object({
  status: z.enum(['PENDING_PAYMENT', 'PENDING', 'CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED', 'REJECTED', 'EXPIRED', 'NO_SHOW']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.coerce.number().int().min(0).optional(),
});

// Băm giả (tính một lần) để đăng nhập tên không tồn tại tốn thời gian tương đương -> không dò được username qua độ trễ.
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= hashPassword(randomUUID()));

export const passengerView = (a: Pick<AccountDoc, 'id' | 'username' | 'fullName' | 'preferences' | 'contactEmail'>) => ({
  id: a.id,
  type: 'PASSENGER' as const,
  username: a.username,
  fullName: a.fullName,
  email: a.contactEmail ?? null,
  preferences: a.preferences ?? {},
  permissions: [] as string[],
});

export async function registerPassenger(input: z.infer<typeof registerBody>, requestId?: string) {
  const fullName = input.fullName?.trim() || input.username;
  const passwordHash = await hashPassword(input.password);
  let acc: AccountDoc;
  try {
    acc = await withTransaction(async (tx) => {
      const created = (
        await tx.query<AccountDoc>(
          `INSERT INTO accounts (type, username, contact_email, password_hash, full_name, status, role_ids) VALUES ('PASSENGER', $1, $2, $3, $4, 'ACTIVE', '{}'::uuid[]) RETURNING *`,
          [input.username, input.email, passwordHash, fullName],
        )
      ).rows[0]!;
      await writeAudit({ actor: { type: 'PASSENGER', id: created.id }, action: 'PASSENGER.REGISTER', entity: { type: 'account', id: created.id }, requestId }, tx);
      return created;
    });
  } catch (e) {
    if (isDuplicateKey(e)) {
      const emailDup = /contact_email/.test(String((e as { constraint?: string; detail?: string }).constraint ?? (e as { detail?: string }).detail ?? ''));
      throw emailDup ? new AppError(409, 'EMAIL_TAKEN', 'Email này đã được dùng cho một tài khoản khác.') : new AppError(409, 'USERNAME_TAKEN', 'Tên đăng nhập này đã được dùng. Chọn tên khác.');
    }
    throw e;
  }
  return { token: signAccountToken({ sub: acc.id, accountType: 'PASSENGER' }), user: passengerView(acc) };
}

export async function loginPassenger(input: z.infer<typeof loginBody>) {
  const acc = (await db.query<AccountDoc>("SELECT * FROM accounts WHERE type = 'PASSENGER' AND lower(username) = lower($1)", [input.username.normalize('NFC').trim()])).rows[0];
  const ok = await verifyPassword(input.password, acc?.passwordHash ?? (await getDummyHash()));
  // Cùng một lỗi cho "không có tài khoản", "sai mật khẩu" và "tài khoản bị khóa" để không lộ username nào tồn tại.
  if (!acc || !ok || acc.status !== 'ACTIVE') throw new AppError(401, 'INVALID_CREDENTIALS', 'Sai tên đăng nhập hoặc mật khẩu.');
  return { token: signAccountToken({ sub: acc.id, accountType: 'PASSENGER' }), user: passengerView(acc) };
}

export async function changePassengerPassword(accountId: string, input: z.infer<typeof changePasswordBody>, requestId?: string) {
  const acc = (await db.query<AccountDoc>("SELECT * FROM accounts WHERE id = $1 AND type = 'PASSENGER'", [accountId])).rows[0];
  if (!acc) throw new AppError(401, 'ACCOUNT_INACTIVE', 'Tài khoản không tồn tại hoặc đã bị khóa');
  if (!(await verifyPassword(input.currentPassword, acc.passwordHash))) throw new AppError(400, 'WRONG_CURRENT_PASSWORD', 'Mật khẩu hiện tại không đúng.');
  if (input.newPassword === input.currentPassword) throw new AppError(422, 'SAME_PASSWORD', 'Mật khẩu mới phải khác mật khẩu hiện tại.');
  const passwordHash = await hashPassword(input.newPassword);
  await withTransaction(async (tx) => {
    await tx.query('UPDATE accounts SET password_hash = $2, updated_at = now() WHERE id = $1', [accountId, passwordHash]);
    // Không ghi mật khẩu vào nhật ký.
    await writeAudit({ actor: { type: 'PASSENGER', id: accountId }, action: 'PASSENGER.CHANGE_PASSWORD', entity: { type: 'account', id: accountId }, requestId }, tx);
  });
}

// Đơn của chính người gọi (account_id = sub). Keyset theo seq giảm dần, nextCursor = seq cuối của trang. Chỉ trả trường khách được phép thấy.
export async function listPassengerBookings(accountId: string, q: z.infer<typeof meBookingsQuery>) {
  // Đơn SePay còn chờ thanh toán của tôi: hỏi SePay trước khi liệt kê để trạng thái đúng ngay cả khi IPN chưa tới.
  const waiting = (await db.query<{ id: string }>("SELECT id FROM bookings WHERE account_id = $1 AND status = 'PENDING_PAYMENT' AND payment_method = 'SEPAY' ORDER BY seq DESC LIMIT 3", [accountId])).rows;
  for (const w of waiting) await syncSepayPayment(w.id);
  const params: unknown[] = [accountId];
  const where = ['account_id = $1'];
  if (q.status) where.push(`status = $${params.push(q.status as BookingStatus)}`);
  if (q.cursor !== undefined) where.push(`seq < $${params.push(q.cursor)}`);
  const rows = (await db.query(`SELECT * FROM bookings WHERE ${where.join(' AND ')} ORDER BY seq DESC LIMIT ${q.limit + 1}`, params)).rows.map(bookingFromRow);
  const page = rows.slice(0, q.limit);
  return {
    items: page.map((b) => ({ ...toGuestView(b), guest: { fullName: b.guest.fullName, phone: b.guest.phone }, createdAt: b.createdAt })),
    nextCursor: rows.length > q.limit ? page[page.length - 1]?.seq : null,
  };
}

export const meBookingCodeParams = z.object({ code: z.string().trim().toUpperCase().regex(/^AR-[0-9A-Z]{8}$/, 'Mã đặt phòng không hợp lệ') });

// Chi tiết MỘT đơn của chính tài khoản (cùng dạng với /bookings/lookup có SĐT). Đơn của người khác hoặc chưa liên kết: cùng một 404, không lộ đơn có tồn tại.
export async function getPassengerBooking(accountId: string, code: string) {
  const own = (await db.query<{ phone: string }>("SELECT guest->>'phone' AS phone FROM bookings WHERE code = $1 AND account_id = $2", [code, accountId])).rows[0];
  if (!own) throw new AppError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy đơn trong tài khoản của bạn');
  let booking = await lookupBooking(code, own.phone);
  if (booking.status === 'PENDING_PAYMENT' && booking.payment.method === 'SEPAY' && (await syncSepayPayment(booking.id))) booking = await lookupBooking(code, own.phone);
  const decision = await getDecision(booking.id);
  const state = await guestShuttleState(booking);
  return { booking: { ...toGuestView(booking, decision), hotel: state.hotel, guest: { fullName: booking.guest.fullName, phone: booking.guest.phone } }, guestToken: signGuestToken(booking.code), ...state };
}

// Sửa họ tên và/hoặc cấu hình cá nhân của chính người gọi; preferences (nếu gửi) thay nguyên khối.
export async function updatePassengerProfile(accountId: string, input: z.infer<typeof patchProfileBody>, requestId?: string) {
  return withTransaction(async (tx) => {
    const acc = (
      await tx.query<AccountDoc>(
        "UPDATE accounts SET full_name = COALESCE($2, full_name), preferences = COALESCE($3::jsonb, preferences), updated_at = now() WHERE id = $1 AND type = 'PASSENGER' AND status = 'ACTIVE' RETURNING *",
        [accountId, input.fullName ?? null, input.preferences ? JSON.stringify(input.preferences) : null],
      )
    ).rows[0];
    if (!acc) throw new AppError(401, 'ACCOUNT_INACTIVE', 'Tài khoản không tồn tại hoặc đã bị khóa');
    await writeAudit({ actor: { type: 'PASSENGER', id: accountId }, action: 'PASSENGER.UPDATE_PROFILE', entity: { type: 'account', id: accountId }, after: { fullName: input.fullName, preferences: input.preferences }, requestId }, tx);
    return passengerView(acc);
  });
}

// Ticket hỗ trợ gắn với tài khoản (gửi lúc đang đăng nhập). phone là SĐT khách đã nhập ở ticket đó, để mở lại ticket mà không phải gõ lại.
export async function listPassengerTickets(accountId: string, q: z.infer<typeof meTicketsQuery>) {
  const params: unknown[] = [accountId];
  const where = ['account_id = $1'];
  if (q.cursor !== undefined) where.push(`seq < $${params.push(q.cursor)}`);
  const rows = (
    await db.query<{ seq: number; code: string; subject: string; status: string; createdAt: Date; updatedAt: Date; phone: string }>(
      `SELECT seq, code, subject, status, created_at, updated_at, contact->>'phone' AS phone FROM support_tickets WHERE ${where.join(' AND ')} ORDER BY seq DESC LIMIT ${q.limit + 1}`,
      params,
    )
  ).rows;
  const page = rows.slice(0, q.limit);
  return { items: page.map(({ seq: _seq, ...t }) => t), nextCursor: rows.length > q.limit ? page[page.length - 1]?.seq : null };
}

