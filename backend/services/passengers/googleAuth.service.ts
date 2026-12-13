import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { lookupBody } from '@airrest/validation';
import { env } from '../../config/env';
import { db, withTransaction, type Db } from '../../database/pg';
import type { AccountDoc } from '../../database/types';
import { AppError, isDuplicateKey } from '../../lib/errors';
import { signAccountToken } from '../../lib/jwt';
import { hashPassword, verifyPassword } from '../../lib/password';
import { passengerView } from './passengers.service';

export const googleExchangeBody = z.object({ accessToken: z.string().min(20).max(8192) }).strict();
export const googleLinkBody = googleExchangeBody.extend({
  username: z.string().trim().min(1).max(50),
  password: z.string().min(1).max(200),
}).strict();
export const claimBookingBody = lookupBody.strict();

type SupabaseUser = {
  id?: string;
  email?: string;
  email_confirmed_at?: string;
  user_metadata?: { full_name?: string; name?: string };
  identities?: Array<{ provider?: string; identity_data?: { email?: string; email_verified?: boolean } }>;
};

const signIn = (account: AccountDoc) => ({
  token: signAccountToken({ sub: account.id, accountType: 'PASSENGER' }),
  user: passengerView(account),
});

async function attachBookingsByVerifiedEmail(tx: Db, accountId: string, email: string) {
  await tx.query(
    `UPDATE bookings
     SET account_id = $1, updated_at = now()
     WHERE account_id IS NULL
       AND lower(COALESCE(guest->>'email', '')) = $2`,
    [accountId, email],
  );
}

export async function verifyGoogleSession(accessToken: string) {
  const publicKey = env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY;
  if (!env.SUPABASE_URL || !publicKey) {
    throw new AppError(503, 'GOOGLE_AUTH_UNCONFIGURED', 'Đăng nhập Google chưa được cấu hình trên máy chủ.');
  }
  let response: Response;
  try {
    response = await fetch(`${env.SUPABASE_URL.replace(/\/+$/, '')}/auth/v1/user`, {
      headers: { apikey: publicKey, Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new AppError(503, 'AUTH_PROVIDER_UNAVAILABLE', 'Không thể xác minh Google lúc này.');
  }
  if (!response.ok) throw new AppError(401, 'INVALID_GOOGLE_SESSION', 'Phiên Google không hợp lệ hoặc đã hết hạn.');
  const user = (await response.json()) as SupabaseUser;
  const google = user.identities?.find((i) => i.provider === 'google');
  const email = user.email?.normalize('NFC').trim().toLowerCase();
  if (!user.id || !/^[0-9a-f-]{36}$/i.test(user.id) || !email || !z.string().email().safeParse(email).success ||
      !user.email_confirmed_at || !google || google.identity_data?.email_verified !== true ||
      google.identity_data?.email?.toLowerCase() !== email) {
    throw new AppError(403, 'GOOGLE_IDENTITY_UNVERIFIED', 'Danh tính Google chưa được xác minh.');
  }
  const fullName = String(user.user_metadata?.full_name || user.user_metadata?.name || email.split('@')[0]).trim().slice(0, 100);
  return { subject: user.id, email, fullName };
}

export async function exchangeGoogleSession(accessToken: string) {
  const google = await verifyGoogleSession(accessToken);
  // Random password cannot be used for the existing username/password login flow.
  const randomPasswordHash = await hashPassword(randomUUID() + randomUUID());
  try {
    const account = await withTransaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))', ['google', google.subject]);
      const linked = (await tx.query<AccountDoc>(
        `SELECT a.* FROM passenger_oauth_identities i JOIN accounts a ON a.id = i.account_id
         WHERE i.provider = 'google' AND i.supabase_user_id = $1`, [google.subject],
      )).rows[0];
      if (linked) {
        if (linked.type !== 'PASSENGER' || linked.status !== 'ACTIVE') throw new AppError(403, 'ACCOUNT_INACTIVE', 'Tài khoản không hoạt động.');
        await attachBookingsByVerifiedEmail(tx, linked.id, google.email);
        return linked;
      }
      const emailUsed = (await tx.query<AccountDoc>(
        'SELECT * FROM accounts WHERE lower(COALESCE(contact_email, email)) = $1 LIMIT 1', [google.email],
      )).rows[0];
      if (emailUsed) {
        if (emailUsed.type !== 'PASSENGER' || emailUsed.status !== 'ACTIVE') {
          throw emailUsed.type === 'PASSENGER'
            ? new AppError(403, 'ACCOUNT_INACTIVE', 'Tài khoản không hoạt động.')
            : new AppError(409, 'GOOGLE_LINK_REQUIRED', 'Email đã có tài khoản. Vui lòng xác minh mật khẩu để liên kết Google.');
        }
        if (!emailUsed.username?.startsWith('booking_')) {
          throw new AppError(409, 'GOOGLE_LINK_REQUIRED', 'Email đã có tài khoản. Vui lòng xác minh mật khẩu để liên kết Google.');
        }
        await tx.query(
          `INSERT INTO passenger_oauth_identities (provider, supabase_user_id, account_id) VALUES ('google', $1, $2)
           ON CONFLICT (provider, supabase_user_id) DO UPDATE SET account_id = EXCLUDED.account_id`,
          [google.subject, emailUsed.id],
        );
        const account = emailUsed.fullName !== google.fullName
          ? (await tx.query<AccountDoc>('UPDATE accounts SET full_name = $2, updated_at = now() WHERE id = $1 AND type = \'PASSENGER\' AND status = \'ACTIVE\' RETURNING *', [emailUsed.id, google.fullName])).rows[0]!
          : emailUsed;
        await attachBookingsByVerifiedEmail(tx, account.id, google.email);
        return account;
      }
      const username = `google_${randomUUID().replace(/-/g, '')}`;
      const created = (await tx.query<AccountDoc>(
        `INSERT INTO accounts (type, username, contact_email, password_hash, full_name, status, role_ids)
         VALUES ('PASSENGER', $1, $2, $3, $4, 'ACTIVE', '{}'::uuid[]) RETURNING *`,
        [username, google.email, randomPasswordHash, google.fullName],
      )).rows[0]!;
      await tx.query(
        `INSERT INTO passenger_oauth_identities (provider, supabase_user_id, account_id) VALUES ('google', $1, $2)`,
        [google.subject, created.id],
      );
      await attachBookingsByVerifiedEmail(tx, created.id, google.email);
      return created;
    });
    return signIn(account);
  } catch (error) {
    if (isDuplicateKey(error)) throw new AppError(409, 'GOOGLE_LINK_REQUIRED', 'Danh tính đã tồn tại. Vui lòng thử lại hoặc liên kết tài khoản hiện có.');
    throw error;
  }
}

export async function linkGoogleToPasswordAccount(input: z.infer<typeof googleLinkBody>) {
  const google = await verifyGoogleSession(input.accessToken);
  const account = (await db.query<AccountDoc>(
    `SELECT * FROM accounts WHERE type = 'PASSENGER' AND lower(username) = lower($1)`, [input.username],
  )).rows[0];
  // Reject staff identities, unverified emails and mismatched account ownership.
  if (!account || account.status !== 'ACTIVE' || account.contactEmail?.toLowerCase() !== google.email ||
      !(await verifyPassword(input.password, account.passwordHash))) {
    throw new AppError(401, 'INVALID_LINK_CREDENTIALS', 'Không thể xác minh tài khoản hành khách và email tương ứng.');
  }
  try {
    await withTransaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))', ['google', google.subject]);
      // Lock and revalidate the account in the same transaction that links it.
      // Password validation above stays outside the lock to keep it short.
      const current = (await tx.query<AccountDoc>(
        'SELECT * FROM accounts WHERE id = $1 FOR UPDATE', [account.id],
      )).rows[0];
      if (!current || current.type !== 'PASSENGER' || current.status !== 'ACTIVE' ||
          current.contactEmail?.toLowerCase() !== google.email || current.passwordHash !== account.passwordHash) {
        throw new AppError(401, 'INVALID_LINK_CREDENTIALS', 'Tài khoản đã thay đổi. Vui lòng đăng nhập lại để liên kết Google.');
      }
      const linked = (await tx.query<{ accountId: string }>(
        `SELECT account_id FROM passenger_oauth_identities WHERE provider = 'google' AND supabase_user_id = $1`,
        [google.subject],
      )).rows[0];
      if (linked && linked.accountId !== account.id) throw new AppError(409, 'GOOGLE_ALREADY_LINKED', 'Google đã liên kết với tài khoản khác.');
      if (!linked) await tx.query(
        `INSERT INTO passenger_oauth_identities (provider, supabase_user_id, account_id) VALUES ('google', $1, $2)`,
        [google.subject, account.id],
      );
      await attachBookingsByVerifiedEmail(tx, account.id, google.email);
    });
  } catch (error) {
    if (isDuplicateKey(error)) throw new AppError(409, 'GOOGLE_ALREADY_LINKED', 'Tài khoản đã liên kết với Google khác.');
    throw error;
  }
  return signIn(account);
}

export async function claimVerifiedGuestBooking(accountId: string, input: z.infer<typeof claimBookingBody>) {
  // Existing guest lookup proof is a booking code plus its exact recorded phone.
  const result = await db.query(
    `UPDATE bookings SET account_id = $1 WHERE code = $2 AND guest->>'phone' = $3 AND account_id IS NULL RETURNING id`,
    [accountId, input.code, input.phone],
  );
  if (result.rowCount) return { claimed: true };
  const existing = (await db.query<{ accountId?: string }>(
    `SELECT account_id FROM bookings WHERE code = $1 AND guest->>'phone' = $2`, [input.code, input.phone],
  )).rows[0];
  if (!existing) throw new AppError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy đơn với mã và số điện thoại đã nhập.');
  if (existing.accountId !== accountId) throw new AppError(409, 'BOOKING_OWNED', 'Đơn đã gắn với tài khoản khác.');
  return { claimed: false };
}
