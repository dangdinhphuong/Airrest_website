import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../api/app';
import { signAccountToken } from '../lib/jwt';
import { sepayRefund } from '../lib/sepay';
import { closeDb, count, db, freshDb, mkAccount, mkHotel, mkRoomType, one, systemRoleId } from './support/db';

const run = process.env.RUN_DB_TESTS ? describe : describe.skip;

run('Finance MVP use case 2', () => {
  const app = createApp();
  let hotelId = '';
  let roomTypeId = '';
  let token = '';
  let seq = 0;
  const day = 86_400_000;
  const auth = () => ({ Authorization: `Bearer ${token}` });
  const idem = () => `mvp-pay-${Date.now()}-${++seq}`;

  beforeAll(async () => {
    await freshDb({ roles: true });
    hotelId = await mkHotel({ code: 'PMV', name: 'KS Payment MVP' });
    roomTypeId = await mkRoomType(hotelId, 8, 200_000);
    const id = await mkAccount({ type: 'ADMIN', email: 'finance-mvp@airrest.vn', roleIds: [await systemRoleId('FINANCE')], adminRole: 'FINANCE' });
    token = signAccountToken({ sub: id, accountType: 'ADMIN' });
  });

  afterAll(async () => closeDb());

  const bookAtHotel = async () => {
    const off = 4 + seq;
    return request(app).post('/api/v1/bookings').set('Idempotency-Key', idem()).send({
      hotelId,
      roomTypeId,
      paymentMethod: 'AT_HOTEL',
      from: new Date(Date.now() + off * day).toISOString(),
      to: new Date(Date.now() + (off + 1) * day).toISOString(),
      guest: { fullName: 'Khách MVP', phone: '0912345678' },
    });
  };

  it('confirms a manual transfer once, holds AIRREST funds and writes ledger entries', async () => {
    const b = await bookAtHotel();
    const id = (await one<{ id: string }>('SELECT id FROM bookings WHERE code=$1', [b.body.booking.code]))!.id;
    const amount = b.body.booking.pricing.totalVnd as number;
    const body = { bookingId: id, amountVnd: amount, reference: `BANK-${Date.now()}` };
    const key = idem();
    const first = await request(app).post('/api/v1/admin/payments/manual-transfer/confirm').set(auth()).set('Idempotency-Key', key).send(body);
    expect(first.status).toBe(200);
    expect(first.body.payment).toMatchObject({ method: 'MANUAL_TRANSFER', fundsStatus: 'HELD' });

    const replay = await request(app).post('/api/v1/admin/payments/manual-transfer/confirm').set(auth()).set('Idempotency-Key', key).send(body);
    expect(replay.status).toBe(200);
    expect(replay.headers['idempotent-replay']).toBe('true');
    expect(await count('payments', "booking_id=$1 AND method='MANUAL_TRANSFER'", [id])).toBe(1);
    expect((await one<any>('SELECT payment_status, paid_vnd FROM bookings WHERE id=$1', [id]))).toMatchObject({ paymentStatus: 'PAID', paidVnd: amount });
    expect((await one<any>('SELECT source_kind, holder, state FROM payment_funds_controls WHERE booking_id=$1', [id]))).toMatchObject({ sourceKind: 'AIRREST_COLLECTED', holder: 'AIRREST', state: 'HELD' });
    expect(await count('ledger_entries', 'booking_id=$1', [id])).toBe(3);
  });

  it('records direct hotel cash without creating AIRREST ledger liability', async () => {
    const b = await bookAtHotel();
    const id = (await one<{ id: string }>('SELECT id FROM bookings WHERE code=$1', [b.body.booking.code]))!.id;
    const amount = b.body.booking.pricing.totalVnd as number;
    const r = await request(app).post('/api/v1/admin/payments/direct-cash/confirm').set(auth()).set('Idempotency-Key', idem()).send({ bookingId: id, amountVnd: amount, reference: `CASH-${Date.now()}` });
    expect(r.status).toBe(200);
    expect(r.body.payment).toMatchObject({ method: 'AT_HOTEL_CASH', fundsStatus: 'EXTERNAL_COLLECTED' });
    expect((await one<any>('SELECT source_kind, holder, state FROM payment_funds_controls WHERE booking_id=$1', [id]))).toMatchObject({ sourceKind: 'HOTEL_DIRECT', holder: 'HOTEL', state: 'EXTERNAL_COLLECTED' });
    expect(await count('ledger_entries', 'booking_id=$1', [id])).toBe(0);
  });

  it('serializes concurrent manual confirmations and prevents double collection', async () => {
    const b = await bookAtHotel();
    const id = (await one<{ id: string }>('SELECT id FROM bookings WHERE code=$1', [b.body.booking.code]))!.id;
    const amount = b.body.booking.pricing.totalVnd as number;
    const [a, c] = await Promise.all([
      request(app).post('/api/v1/admin/payments/manual-transfer/confirm').set(auth()).set('Idempotency-Key', idem()).send({ bookingId: id, amountVnd: amount, reference: `R1-${Date.now()}` }),
      request(app).post('/api/v1/admin/payments/manual-transfer/confirm').set(auth()).set('Idempotency-Key', idem()).send({ bookingId: id, amountVnd: amount, reference: `R2-${Date.now()}` }),
    ]);
    expect([a.status, c.status].sort()).toEqual([200, 409]);
    expect(await count('payments', "booking_id=$1 AND method='MANUAL_TRANSFER'", [id])).toBe(1);
  });

  it('moves an uncertain refund to UNKNOWN and blocks retry until status resolution', async () => {
    const b = await request(app).post('/api/v1/bookings').set('Idempotency-Key', idem()).send({
      hotelId,
      roomTypeId,
      paymentMethod: 'SEPAY',
      from: new Date(Date.now() + 20 * day).toISOString(),
      to: new Date(Date.now() + 21 * day).toISOString(),
      guest: { fullName: 'Khách Refund', phone: '0912345678' },
    });
    expect(b.status).toBe(201);
    const bookingId = (await one<{ id: string }>('SELECT id FROM bookings WHERE code=$1', [b.body.booking.code]))!.id;
    const payment = (await one<any>('SELECT * FROM payments WHERE booking_id=$1', [bookingId]))!;
    await db.query("UPDATE bookings SET expires_at=now()-interval '1 second' WHERE id=$1", [bookingId]);
    vi.spyOn(sepayRefund, 'refund').mockRejectedValueOnce(new Error('timeout after submit'));
    const sim = await request(app).post('/api/v1/payments/sepay/dev-simulate').send({ orderId: payment.gateway.orderId });
    expect(sim.status).toBe(200);
    const refund = (await one<any>('SELECT * FROM refunds WHERE booking_id=$1', [bookingId]))!;
    expect(refund.status).toBe('UNKNOWN');
    expect((await one<any>('SELECT source_kind, holder, state FROM payment_funds_controls WHERE payment_id=$1', [payment.id]))).toMatchObject({ sourceKind: 'AIRREST_COLLECTED', holder: 'AIRREST', state: 'HELD' });

    const retry = await request(app).post(`/api/v1/admin/refunds/${refund.id}/retry`).set(auth());
    expect(retry.status).toBe(409);

    const resolved = await request(app).post(`/api/v1/admin/refunds/${refund.id}/resolve-unknown`).set(auth()).set('Idempotency-Key', idem()).send({ outcome: 'FAILED', reference: 'BANK-CHECK-1', note: 'Ngân hàng xác nhận chưa chuyển' });
    expect(resolved.status).toBe(200);
    expect(resolved.body.refund.status).toBe('MANUAL_REQUIRED');
    vi.restoreAllMocks();
  });
});
