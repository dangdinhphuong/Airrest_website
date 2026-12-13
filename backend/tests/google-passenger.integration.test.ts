import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../api/app';
import { env } from '../config/env';
import { closeDb, count, db, freshDb, mkHotel, mkRoomType, mkStaff, one } from './support/db';
import { createBookingVia } from './support/flows';

const run = process.env.RUN_DB_TESTS ? describe : describe.skip;
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const identity = (email: string) => ({
  id: randomUUID(), email, email_confirmed_at: new Date().toISOString(),
  user_metadata: { full_name: 'Google Passenger' },
  identities: [{ provider: 'google', identity_data: { email, email_verified: true } }],
});

run('Google passenger API with isolated PostgreSQL and mocked Supabase', () => {
  const app = createApp();
  const users = new Map<string, ReturnType<typeof identity>>();
  const config = { url: env.SUPABASE_URL, key: env.SUPABASE_ANON_KEY, publishableKey: env.SUPABASE_PUBLISHABLE_KEY };
  let hotelId: string;
  let roomTypeId: string;
  let ip = 0;
  const post = (path: string, body: object, token?: string) => request(app).post(path)
    .set({ 'X-Forwarded-For': `10.88.0.${++ip}`, ...(token ? bearer(token) : {}) }).send(body);
  const exchange = (token: string) => post('/api/v1/auth/passenger/google', { accessToken: token });
  const makeIdentity = (email: string) => {
    const token = randomUUID();
    users.set(token, identity(email));
    return token;
  };

  beforeAll(async () => {
    await freshDb({ roles: true });
    hotelId = await mkHotel();
    roomTypeId = await mkRoomType(hotelId, 30);
    env.SUPABASE_URL = 'https://mock.supabase.test';
    env.SUPABASE_PUBLISHABLE_KEY = 'test-public-key';
    env.SUPABASE_ANON_KEY = 'test-public-key';
    vi.stubGlobal('fetch', vi.fn(async (url: string, options?: RequestInit) => {
      if (url !== 'https://mock.supabase.test/auth/v1/user') throw new Error(`Unexpected fetch: ${url}`);
      const user = users.get(new Headers(options?.headers).get('Authorization')?.replace('Bearer ', '') ?? '');
      return user ? Response.json(user) : Response.json({}, { status: 401 });
    }));
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    env.SUPABASE_URL = config.url;
    env.SUPABASE_PUBLISHABLE_KEY = config.publishableKey;
    env.SUPABASE_ANON_KEY = config.key;
    await closeDb();
  });

  it('creates one passenger for concurrent exchanges, with no staff privileges', async () => {
    const token = makeIdentity('parallel@example.com');
    const results = await Promise.all([exchange(token), exchange(token), exchange(token)]);
    for (const result of results) {
      expect(result.status, JSON.stringify(result.body)).toBe(200);
      expect(result.body.user).toMatchObject({ id: results[0]!.body.user.id, type: 'PASSENGER', permissions: [] });
    }
    expect(await count('accounts', 'contact_email = $1', ['parallel@example.com'])).toBe(1);
    expect(await count('passenger_oauth_identities', 'supabase_user_id = $1', [users.get(token)!.id])).toBe(1);
    const auth = bearer(results[0]!.body.token);
    for (const path of ['/api/v1/admin/accounts', '/api/v1/hotel/bookings']) {
      expect((await request(app).get(path).set(auth)).status).toBe(403);
    }
    expect((await request(app).get('/api/v1/auth/me').set(auth)).status).toBe(200);
    expect((await exchange(randomUUID())).status).toBe(401);
  });

  it('requires password proof for existing email and rejects locked accounts', async () => {
    const email = 'existing-google@example.com';
    const registered = await post('/api/v1/auth/passenger/register', { username: 'Existing Google', email, password: 'MatKhau123', fullName: 'Existing' });
    expect(registered.status).toBe(201);
    const accessToken = makeIdentity(email);
    const duplicate = await exchange(accessToken);
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('GOOGLE_LINK_REQUIRED');
    const link = (password: string) => post('/api/v1/auth/passenger/google/link', { accessToken, username: 'Existing Google', password });
    expect((await link('Wrong123')).status).toBe(401);
    const linked = await link('MatKhau123');
    expect(linked.status).toBe(200);
    expect(linked.body.user.id).toBe(registered.body.user.id);
    expect((await exchange(accessToken)).body.user.id).toBe(registered.body.user.id);
    expect(await count('accounts', 'contact_email = $1', [email])).toBe(1);
    await db.query("UPDATE accounts SET status = 'LOCKED' WHERE id = $1", [registered.body.user.id]);
    expect((await exchange(accessToken)).status).toBe(403);
    expect((await link('MatKhau123')).status).toBe(401);
  });

  it('liên kết Google tự động với tài khoản được tạo khi đặt phòng bằng cùng Email', async () => {
    const email = 'guest-paid@example.com';
    const booking = await request(app)
      .post('/api/v1/bookings')
      .set({ 'X-Forwarded-For': '10.88.77.1', 'Idempotency-Key': randomUUID() })
      .send({
        hotelId, roomTypeId,
        from: new Date(Date.now() + 2 * 86400_000).toISOString(),
        to: new Date(Date.now() + 3 * 86400_000).toISOString(),
        guest: { fullName: 'Khách Đặt Phòng', phone: '0912345678', email },
      });
    expect(booking.status).toBe(201);
    const accountBefore = await one<{ id: string; contactEmail: string }>(
      `SELECT id, contact_email FROM accounts WHERE lower(contact_email) = $1 AND type = 'PASSENGER'`,
      [email],
    );
    expect(accountBefore).toMatchObject({ contactEmail: email });
    const linked = await exchange(makeIdentity(email));
    expect(linked.status, JSON.stringify(linked.body)).toBe(200);
    expect(linked.body.user.id).toBe(accountBefore!.id);
    const auth = bearer(linked.body.token);
    const bookings = await request(app).get('/api/v1/me/bookings').set(auth);
    expect(bookings.status).toBe(200);
    expect(bookings.body.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: booking.body.booking.code }),
    ]));
  });

  it('gắn đơn vãng lai cũ chưa account_id vào tài khoản Google khi Email trùng', async () => {
    const email = 'legacy-guest@example.com';
    const booking = await request(app)
      .post('/api/v1/bookings')
      .set({ 'X-Forwarded-For': '10.88.77.2', 'Idempotency-Key': randomUUID() })
      .send({
        hotelId, roomTypeId,
        from: new Date(Date.now() + 4 * 86400_000).toISOString(),
        to: new Date(Date.now() + 5 * 86400_000).toISOString(),
        guest: { fullName: 'Khách Cũ', phone: '0987654321', email },
      });
    expect(booking.status).toBe(201);
    await db.query('UPDATE bookings SET account_id = NULL WHERE code = $1', [booking.body.booking.code]);

    const linked = await exchange(makeIdentity(email));
    expect(linked.status, JSON.stringify(linked.body)).toBe(200);
    const bookings = await request(app).get('/api/v1/me/bookings').set(bearer(linked.body.token));
    expect(bookings.status).toBe(200);
    expect(bookings.body.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: booking.body.booking.code }),
    ]));
  });

  it('preserves guest booking ownership with normalized phone and idempotent claims', async () => {
    const booking = await createBookingVia(app, { hotelId, roomTypeId });
    const first = await exchange(makeIdentity('booking-owner@example.com'));
    const second = await exchange(makeIdentity('other-owner@example.com'));
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    const claim = (token: string, phone: string, code = booking.code) => post('/api/v1/me/bookings/claim', { code, phone }, token);
    expect((await claim(first.body.token, '0987654321')).status).toBe(404);
    expect((await claim(first.body.token, booking.phone, booking.code.toLowerCase())).body).toEqual({ claimed: true });
    expect((await claim(first.body.token, '+84912345678')).body).toEqual({ claimed: false });
    expect((await claim(second.body.token, booking.phone)).status).toBe(409);
    const staff = await mkStaff(hotelId, []);
    expect((await claim(staff.token, booking.phone)).status).toBe(403);
    expect((await one<{ accountId: string }>('SELECT account_id FROM bookings WHERE id = $1', [booking.id]))?.accountId).toBe(first.body.user.id);
    const bookings = await request(app).get('/api/v1/me/bookings').set(bearer(first.body.token));
    expect(bookings.body.items).toEqual(expect.arrayContaining([expect.objectContaining({ code: booking.code })]));
  });
});
