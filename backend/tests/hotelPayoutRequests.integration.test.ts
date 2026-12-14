import { randomUUID } from 'node:crypto';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adminHotelPayoutsRouter } from '../api/modules/adminSettlements/adminHotelPayouts.router';
import { hotelPayoutsRouter } from '../api/modules/hotelPayouts/hotelPayouts.router';
import { errorHandler } from '../api/middleware/errorHandler';
import { PERM } from '../config/permissions';
import { closeDb, db, freshDb, mkAdmin, mkHotel, mkStaff, one } from './support/db';

const run = process.env.RUN_DB_TESTS ? describe : describe.skip;
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const idem = () => `idem-${randomUUID()}`;

run('Hotel request payout MVP end-to-end', () => {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/hotel/payouts', hotelPayoutsRouter);
  app.use('/api/v1/admin/hotel-payouts', adminHotelPayoutsRouter);
  app.use(errorHandler);

  let hotelId = '';
  let hotelToken = '';
  let noFinanceToken = '';
  let adminToken = '';
  let readAdminToken = '';
  let payoutId = '';
  let rejectPayoutId = '';

  const mkLocked = async (period: string, netVnd: number) => (await one<{ id: string }>(
    `INSERT INTO hotel_payouts (hotel_id,period,status,gross_vnd,commission_vnd,net_vnd,line_count,locked_at,locked_by)
     VALUES ($1,$2,'LOCKED',$3,0,$3,1,now(),(SELECT id FROM accounts LIMIT 1)) RETURNING id`,
    [hotelId, period, netVnd],
  ))!.id;

  beforeAll(async () => {
    await freshDb({ roles: true });
    await db.query("INSERT INTO finance_legal_entities (id,entity_ref,display_name) VALUES ($1,'AIRREST-MVP-TEST','AIRREST MVP Test')", [randomUUID()]);
    hotelId = await mkHotel({ code: 'PRQ' });
    hotelToken = (await mkStaff(hotelId, [PERM.HOTEL_FINANCE_READ])).token;
    noFinanceToken = (await mkStaff(hotelId, [PERM.BOOKING_READ])).token;
    adminToken = (await mkAdmin([PERM.ADMIN_PAYMENT_READ, PERM.ADMIN_PAYMENT_MANAGE])).token;
    readAdminToken = (await mkAdmin([PERM.ADMIN_PAYMENT_READ])).token;
    payoutId = await mkLocked('2026-10', 900_000);
    rejectPayoutId = await mkLocked('2026-11', 400_000);
  });
  afterAll(closeDb);

  it('hotel requests a locked payout, gets history, and duplicate active request is blocked', async () => {
    const key = idem();
    const first = await request(app).post('/api/v1/hotel/payouts/requests').set(bearer(hotelToken)).set('Idempotency-Key', key).send({ payoutId });
    expect(first.status).toBe(201);
    expect(first.body.workflow.status).toBe('REQUESTED');
    expect(first.body.workflow.amountMinor).toBe(900_000);

    const replay = await request(app).post('/api/v1/hotel/payouts/requests').set(bearer(hotelToken)).set('Idempotency-Key', key).send({ payoutId });
    expect(replay.status).toBe(201);
    expect(replay.headers['idempotent-replay']).toBe('true');

    const duplicate = await request(app).post('/api/v1/hotel/payouts/requests').set(bearer(hotelToken)).set('Idempotency-Key', idem()).send({ payoutId });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('PAYOUT_REQUEST_ALREADY_ACTIVE');

    const own = await request(app).get('/api/v1/hotel/payouts/requests').set(bearer(hotelToken));
    expect(own.status).toBe(200);
    expect(own.body.items).toHaveLength(1);
    expect(own.body.items[0].hotelId).toBe(hotelId);
  });

  it('enforces hotel/admin permissions', async () => {
    expect((await request(app).post('/api/v1/hotel/payouts/requests').set(bearer(noFinanceToken)).set('Idempotency-Key', idem()).send({ payoutId: rejectPayoutId })).status).toBe(403);
    const list = await request(app).get('/api/v1/admin/hotel-payouts/requests').set(bearer(readAdminToken));
    expect(list.status).toBe(200);
    const requestId = list.body.items[0].id;
    expect((await request(app).post(`/api/v1/admin/hotel-payouts/requests/${requestId}/approve`).set(bearer(readAdminToken)).set('Idempotency-Key', idem()).send({})).status).toBe(403);
  });

  it('admin approves then manually confirms paid and operational debt becomes settled', async () => {
    const list = await request(app).get('/api/v1/admin/hotel-payouts/requests?status=REQUESTED').set(bearer(adminToken));
    const requestId = list.body.items.find((x: any) => x.hotelPayoutId === payoutId).id;
    const approved = await request(app).post(`/api/v1/admin/hotel-payouts/requests/${requestId}/approve`).set(bearer(adminToken)).set('Idempotency-Key', idem()).send({ note: 'Đã đối chiếu' });
    expect(approved.status).toBe(200);
    expect(approved.body.request.status).toBe('APPROVED');

    const debt = (await one<any>('SELECT * FROM finance_operational_debts WHERE id=$1', [approved.body.request.operationalDebtId]))!;
    expect(debt.direction).toBe('PAYABLE');
    expect(debt.debtState).toBe('CONFIRMED');
    expect(debt.collectionStatus).toBe('OPEN');
    expect(debt.confirmedMinor).toBe(900_000);

    const paid = await request(app).post(`/api/v1/admin/hotel-payouts/requests/${requestId}/paid`).set(bearer(adminToken)).set('Idempotency-Key', idem()).send({ paymentRef: 'BANK-2026-001' });
    expect(paid.status).toBe(200);
    expect(paid.body.request.status).toBe('PAID');
    const debtAfter = (await one<any>('SELECT * FROM finance_operational_debts WHERE id=$1', [debt.id]))!;
    expect(debtAfter.collectionStatus).toBe('SETTLED');
    expect(debtAfter.settledMinor).toBe(900_000);
    const payout = (await one<any>('SELECT status,payment_ref FROM hotel_payouts WHERE id=$1', [payoutId]))!;
    expect(payout).toEqual({ status: 'PAID', paymentRef: 'BANK-2026-001' });
    const detail = await request(app).get(`/api/v1/hotel/payouts/requests/${requestId}`).set(bearer(hotelToken));
    expect(detail.body.history.map((x: any) => x.action)).toEqual(['REQUESTED','APPROVED','PAID']);
  });

  it('admin can reject and hotel can see rejection history', async () => {
    const created = await request(app).post('/api/v1/hotel/payouts/requests').set(bearer(hotelToken)).set('Idempotency-Key', idem()).send({ payoutId: rejectPayoutId });
    const requestId = created.body.workflow.id;
    const rejected = await request(app).post(`/api/v1/admin/hotel-payouts/requests/${requestId}/reject`).set(bearer(adminToken)).set('Idempotency-Key', idem()).send({ note: 'Thiếu chứng từ đối chiếu' });
    expect(rejected.status).toBe(200);
    expect(rejected.body.request.status).toBe('REJECTED');
    expect(await one('SELECT id FROM finance_operational_debts WHERE source_ref=$1', [requestId])).toBeUndefined();
    const detail = await request(app).get(`/api/v1/hotel/payouts/requests/${requestId}`).set(bearer(hotelToken));
    expect(detail.body.history.map((x: any) => x.action)).toEqual(['REQUESTED','REJECTED']);
  });
});
