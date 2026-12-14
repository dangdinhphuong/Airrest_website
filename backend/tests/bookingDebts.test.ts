import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../api/app';
import { db as appDb, withTransaction } from '../database/pg';
import { signAccountToken } from '../lib/jwt';
import { syncBookingDebts, syncPendingBookingDebts } from '../services/finance/bookingDebts';
import { closeDb, count, db, freshDb, mkAdmin, mkHotel, mkRoomType, mkStaff, one } from './support/db';
import { payBooking } from './support/flows';

const run = process.env.RUN_DB_TESTS ? describe : describe.skip;
const DAY = 86400_000;

run('tích hợp: công nợ theo booking (Giai đoạn 2)', () => {
  const app = createApp();
  let hotelId: string, otherHotelId: string, payerId: string, stationId: string, flightId: string, flightDate: string, entityId: string;
  let seq = 0;

  const mkPerson = async (name: string) => {
    const cccd = `0790${String(++seq).padStart(8, '0')}`;
    await db.query(`INSERT INTO delay_flight_pax (payer_id, station_id, flight_id, pnr, full_name, age, category, gender, citizen_id) VALUES ($1,$2,$3,$4,$5,35,'ADULT','MALE',$6)`, [payerId, stationId, flightId, `P${String(seq).padStart(5, '0')}`, name, cccd]);
    return { type: 'ADULT' as const, fullName: name, citizenId: cccd, flightCode: 'VJ555', age: 35, gender: 'MALE' as const };
  };
  const book = (o: { room: string; pay: 'AT_HOTEL' | 'SEPAY'; person?: unknown; hotel?: string }) =>
    request(app).post('/api/v1/bookings').set('Idempotency-Key', `debt-${randomUUID()}`).send({
      hotelId: o.hotel ?? hotelId, roomTypeId: o.room, qty: 1, paymentMethod: o.pay,
      from: new Date(Date.now() + 5 * DAY).toISOString(), to: new Date(Date.now() + 6 * DAY).toISOString(), guest: { fullName: 'Khách Nợ', phone: '0912345678' },
      ...(o.person ? { benefit: { flightCode: 'VJ555', flightDate, passengers: [o.person] } } : {}),
    });
  const idOf = async (code: string) => (await one<{ id: string }>('SELECT id FROM bookings WHERE code = $1', [code]))!.id;
  const debtsOf = async (bookingId: string) => (await db.query<any>(`SELECT d.* FROM finance_operational_debts d WHERE d.source_ref = $1 ORDER BY d.direction`, [bookingId])).rows;
  const asCtx = async <T>(fn: () => Promise<T>) => withTransaction(async (tx) => { await tx.query("SELECT set_config('app.finance_legal_entity_id', $1, true)", [entityId]); return fn(); });
  const debts = async (bookingId: string) => withTransaction(async (tx) => { await tx.query("SELECT set_config('app.finance_legal_entity_id', $1, true)", [entityId]); return (await tx.query<any>('SELECT * FROM finance_operational_debts WHERE source_ref = $1 ORDER BY direction', [bookingId])).rows; });
  void debtsOf; void asCtx;
  const hdr = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    await freshDb();
    entityId = (await one<{ id: string }>("INSERT INTO finance_legal_entities (entity_ref, display_name) VALUES ('T','T') RETURNING id"))!.id;
    hotelId = await mkHotel({ code: 'D1', name: 'KS Công Nợ' });
    otherHotelId = await mkHotel({ code: 'D2', name: 'KS Khác' });
    payerId = randomUUID();
    await db.query("INSERT INTO payers (id, code, name, kind) VALUES ($1,'VJ','Vietjet','AIRLINE')", [payerId]);
    stationId = (await one<{ id: string }>("INSERT INTO payer_stations (payer_id, airport_iata, name) VALUES ($1,'HAN','Nội Bài') RETURNING id", [payerId]))!.id;
    flightId = (await one<{ id: string }>(`INSERT INTO flights (code, airline, origin, dest, sched_dep, new_dep, status, cause, distance_km, simulated) VALUES ('VJ555','Vietjet','HAN','SGN', now() + interval '1 hour', now() + interval '4 hour','DELAYED','AIRLINE',1100,true) RETURNING id`))!.id;
    flightDate = (await one<{ d: string }>("SELECT to_char(flight_date,'YYYY-MM-DD') AS d FROM flights WHERE id = $1", [flightId]))!.d;
    await withTransaction(async (tx) => {
      await tx.query("SELECT set_config('app.finance_legal_entity_id', $1, true)", [entityId]);
      await tx.query(`INSERT INTO finance_airport_subsidy_policy_versions (legal_entity_id, airport_code, policy_code, version_no, status, effective_from, award_rules, created_by_actor_ref)
        VALUES ($1,'HAN','DEMO',1,'ACTIVE', now() - interval '1 day', $2::jsonb, 'test')`, [entityId, JSON.stringify({ tiers: [{ minDelayMinutes: 120, adultVnd: 299_000, childVnd: 150_000 }], waiveServiceFee: true })]);
    });
  });
  afterAll(async () => closeDb());

  it('online 500k/299k: AIRREST phải trả KS 500k, sân bay phải trả 299k, khách trả 201k vào tiền đang giữ', async () => {
    const rt = await mkRoomType(hotelId, 9, 500_000);
    const r = await book({ room: rt, pay: 'SEPAY', person: await mkPerson('Nguyễn Online Một') });
    expect(r.status).toBe(201);
    const id = await idOf(r.body.booking.code);
    const d = await debts(id);
    const ap = d.find((x: any) => x.direction === 'PAYABLE'), ar = d.find((x: any) => x.direction === 'RECEIVABLE');
    expect(ap).toMatchObject({ counterpartyType: 'HOTEL', counterpartyRef: hotelId, expectedMinor: 500_000, debtState: 'EXPECTED', directCollection: false });
    expect(ar).toMatchObject({ counterpartyType: 'PAYER', counterpartyRef: payerId, expectedMinor: 299_000, debtState: 'EXPECTED' });
    expect(d).toHaveLength(2);

    await payBooking(app, r.body.booking.code); // khách trả 201k qua SePay (giả lập)
    expect((await one<any>('SELECT state, received_vnd FROM payment_funds_controls WHERE booking_id = $1', [id]))).toMatchObject({ state: 'HELD', receivedVnd: 201_000 });

    // Mốc giữ ưu đãi (đã có), dùng ưu đãi (CHECKED_IN), ghi nhận công nợ (CHECKED_OUT): ba mốc tách biệt.
    await syncBookingDebts(id);
    expect((await debts(id)).every((x: any) => x.debtState === 'EXPECTED')).toBe(true);
    await db.query("UPDATE bookings SET status = 'CHECKED_IN' WHERE id = $1", [id]);
    await syncBookingDebts(id);
    expect((await one<any>('SELECT status FROM booking_subsidies WHERE booking_id = $1', [id]))!.status).toBe('CONSUMED');
    expect((await debts(id)).every((x: any) => x.debtState === 'EXPECTED')).toBe(true); // chưa ghi nhận ở CHECKED_IN
    await db.query("UPDATE bookings SET status = 'CHECKED_OUT' WHERE id = $1", [id]);
    await syncBookingDebts(id);
    await syncBookingDebts(id); // idempotent
    const after = await debts(id);
    const ap2 = after.find((x: any) => x.direction === 'PAYABLE');
    expect(ap2).toMatchObject({ debtState: 'CONFIRMED', confirmedMinor: 500_000, fundingVerifiedMinor: 201_000 }); // mới có 201k nguồn tiền (khách), sân bay chưa trả
    expect(after.find((x: any) => x.direction === 'RECEIVABLE')).toMatchObject({ debtState: 'CONFIRMED', confirmedMinor: 299_000, settledMinor: 0 });

    const admin = await mkAdmin(['admin:payment:read']);
    const items = (await request(app).get('/api/v1/admin/finance/debts').set(hdr(admin.token)).query({ q: r.body.booking.code })).body.items;
    expect(items.find((x: any) => x.direction === 'PAYABLE')).toMatchObject({ state: 'CONFIRMED', confirmedVnd: 500_000, fundingVerifiedVnd: 201_000, payoutEligibleVnd: 0 }); // FUNDED_PAYOUT: chưa đủ nguồn tiền
    const tr = (await request(app).get(`/api/v1/admin/finance/bookings/${id}/trace`).set(hdr(admin.token))).body;
    expect(tr.payments[0]).toMatchObject({ status: 'SUCCEEDED', amountVnd: 201_000 });
    expect(tr.subsidy).toMatchObject({ subsidyUsedVnd: 299_000, customerPayableVnd: 201_000 });
    expect(tr.debts).toHaveLength(2);
  });

  it('trực tiếp tại KS 500k/299k: AIRREST chỉ phải trả 299k; khách trả từng phần 100k thì 101k còn lại là của khách, không thành nợ AIRREST', async () => {
    const rt = await mkRoomType(hotelId, 9, 500_000);
    const r = await book({ room: rt, pay: 'AT_HOTEL', person: await mkPerson('Trần Trực Tiếp') });
    expect(r.status).toBe(201);
    expect(r.body.booking.pricing).toMatchObject({ discountVnd: 299_000, totalVnd: 201_000 });
    const id = await idOf(r.body.booking.code);
    const d = await debts(id);
    expect(d.find((x: any) => x.direction === 'PAYABLE')).toMatchObject({ expectedMinor: 299_000, directCollection: true, airrestLiabilityExplicit: true });
    expect(d.find((x: any) => x.direction === 'RECEIVABLE')).toMatchObject({ expectedMinor: 299_000 });
    expect(await count('payment_funds_controls', 'booking_id = $1', [id])).toBe(0); // không có tiền AIRREST đã thu

    const staff = await mkStaff(hotelId, ['booking:checkin', 'hotel:finance:read']);
    const other = await mkStaff(otherHotelId, ['booking:checkin', 'hotel:finance:read']);
    const rep = (tk: string, amountVnd: number, hid = id) => request(app).post('/api/v1/hotel/finance/direct-collections').set(hdr(tk)).set('Idempotency-Key', `dc-${randomUUID()}`).send({ bookingId: hid, amountVnd, reference: 'PHIEU-1' });
    expect((await rep(other.token, 100_000)).status).toBe(404); // khách sạn khác không ghi nhận được
    const first = await rep(staff.token, 100_000);
    expect(first.status).toBe(201);
    expect((await rep(staff.token, 150_000)).body.error.code).toBe('DIRECT_COLLECTION_EXCEEDS_DUE'); // 100k + 150k > 201k
    const sum1 = (await request(app).get('/api/v1/hotel/finance/summary').set(hdr(staff.token))).body;
    expect(sum1.directCollections).toMatchObject({ reportedVnd: 100_000, verifiedVnd: 0 });
    const admin = await mkAdmin(['admin:payment:read', 'admin:payment:manage']);
    expect((await request(app).post(`/api/v1/admin/finance/direct-collections/${first.body.id}/verify`).set(hdr(admin.token)).set('Idempotency-Key', `v-${randomUUID()}`).send({})).status).toBe(200);
    expect((await request(app).post(`/api/v1/admin/finance/direct-collections/${first.body.id}/verify`).set(hdr(admin.token)).set('Idempotency-Key', `v-${randomUUID()}`).send({})).status).toBe(409); // không xử lý hai lần
    const sum2 = (await request(app).get('/api/v1/admin/finance/summary').set(hdr(admin.token))).body;
    expect(sum2.directCollections.verifiedVnd).toBeGreaterThanOrEqual(100_000);
    const mine = (await request(app).get(`/api/v1/hotel/finance/bookings/${id}/trace`).set(hdr(staff.token))).body;
    expect(mine.directCollections.summary).toEqual({ dueVnd: 201_000, reportedVnd: 0, verifiedVnd: 100_000, outstandingVnd: 101_000 });
    expect(mine.debts.every((x: any) => x.direction === 'PAYABLE')).toBe(true); // KS không thấy công nợ payer
    expect((await debts(id)).find((x: any) => x.direction === 'PAYABLE')!.expectedMinor).toBe(299_000); // nghĩa vụ AIRREST không đổi theo mức khách đã trả
    expect((await request(app).get(`/api/v1/hotel/finance/bookings/${id}/trace`).set(hdr(other.token))).status).toBe(404);
  });

  it('kịch bản B trực tiếp: phòng 200k, subsidy 200k, khách trả 0 -> nợ sân bay 200k, không có phần thu trực tiếp', async () => {
    const rt = await mkRoomType(hotelId, 9, 200_000);
    const r = await book({ room: rt, pay: 'AT_HOTEL', person: await mkPerson('Lê Bằng Không') });
    const id = await idOf(r.body.booking.code);
    expect(r.body.booking.pricing.totalVnd).toBe(0);
    const d = await debts(id);
    expect(d.map((x: any) => [x.direction, x.expectedMinor])).toEqual([['PAYABLE', 200_000], ['RECEIVABLE', 200_000]]);
    const staff = await mkStaff(hotelId, ['booking:checkin', 'hotel:finance:read']);
    const res = await request(app).post('/api/v1/hotel/finance/direct-collections').set(hdr(staff.token)).set('Idempotency-Key', `dc-${randomUUID()}`).send({ bookingId: id, amountVnd: 1_000 });
    expect(res.body.error.code).toBe('DIRECT_COLLECTION_EXCEEDS_DUE');
  });

  it('hủy trước ghi nhận: công nợ dự kiến chuyển CANCELLED; hủy không để lại số phải thu/phải trả', async () => {
    const rt = await mkRoomType(hotelId, 9, 500_000);
    const r = await book({ room: rt, pay: 'AT_HOTEL', person: await mkPerson('Phạm Hủy Đơn') });
    const id = await idOf(r.body.booking.code);
    await db.query("UPDATE bookings SET status = 'CANCELLED' WHERE id = $1", [id]);
    expect(await syncPendingBookingDebts()).toBeGreaterThanOrEqual(1); // sweep dự phòng bắt được dù không có hook
    expect((await debts(id)).every((x: any) => x.debtState === 'CANCELLED')).toBe(true);
    expect((await one<any>('SELECT status FROM booking_subsidies WHERE booking_id = $1', [id]))!.status).toBe('RELEASED');
  });

  it('đơn online không subsidy: chỉ có phải trả KS (tiền phòng); đơn trực tiếp không subsidy: không phát sinh nợ AIRREST', async () => {
    const rt = await mkRoomType(hotelId, 9, 400_000);
    const online = await book({ room: rt, pay: 'SEPAY' });
    const direct = await book({ room: rt, pay: 'AT_HOTEL' });
    const o = await debts(await idOf(online.body.booking.code));
    expect(o).toHaveLength(1);
    expect(o[0]).toMatchObject({ direction: 'PAYABLE', expectedMinor: 400_000 });
    expect(await debts(await idOf(direct.body.booking.code))).toHaveLength(0);
  });

  it('phạm vi theo vai trò: Payer chỉ thấy phải thu của mình theo sân bay trạm, KS chỉ thấy phải trả của mình', async () => {
    const mkPayer = async (email: string, station: string | null) => {
      const roleId = (await one<{ id: string }>("INSERT INTO roles (key, name, scope, permissions) VALUES ($1,'R','SYSTEM',ARRAY['payer:finance:read']) RETURNING id", [`r-${randomUUID().slice(0, 6)}`]))!.id;
      const id = (await one<{ id: string }>("INSERT INTO accounts (type, email, password_hash, full_name, status, payer_id, payer_station_id, role_ids) VALUES ('PAYER',$1,'x','P','ACTIVE',$2,$3,$4::uuid[]) RETURNING id", [email, payerId, station, [roleId]]))!.id;
      return hdr(signAccountToken({ sub: id, accountType: 'PAYER' }));
    };
    const unit = await mkPayer('unit@x.test', null);
    const sgnStation = (await one<{ id: string }>("INSERT INTO payer_stations (payer_id, airport_iata, name) VALUES ($1,'SGN','TSN') RETURNING id", [payerId]))!.id;
    const sgnOnly = await mkPayer('sgn@x.test', sgnStation);
    const all = (await request(app).get('/api/v1/payer/finance/receivables').set(unit)).body.items;
    expect(all.length).toBeGreaterThan(0);
    expect(all.every((x: any) => x.direction === 'RECEIVABLE' && x.counterpartyType === 'PAYER' && x.hotelId === undefined)).toBe(true);
    expect((await request(app).get('/api/v1/payer/finance/receivables').set(sgnOnly)).body.items).toHaveLength(0); // trạm SGN không thấy đơn của chuyến xuất phát HAN
    const sum = (await request(app).get('/api/v1/payer/finance/summary').set(unit)).body;
    expect(sum.payable).toBeUndefined();
    expect(sum.receivable.expectedVnd + sum.receivable.recognizedVnd).toBeGreaterThan(0);
    const staff = await mkStaff(otherHotelId, ['hotel:finance:read']);
    expect((await request(app).get('/api/v1/hotel/finance/debts').set(hdr(staff.token))).body.items).toHaveLength(0); // KS khác không thấy nợ của KS này
    const noPerm = await mkStaff(hotelId, ['booking:read']);
    expect((await request(app).get('/api/v1/hotel/finance/debts').set(hdr(noPerm.token))).status).toBe(403);
  });

  it('không ghi nhận trùng: tổng phải trả KS theo booking khớp đúng; mỗi booking tối đa 1 AP và 1 AR/đơn vị', async () => {
    const dup = await withTransaction(async (tx) => {
      await tx.query("SELECT set_config('app.finance_legal_entity_id', $1, true)", [entityId]);
      const total = Number((await tx.query<{ n: number }>("SELECT COUNT(*) AS n FROM finance_operational_debts WHERE source_type IN ('BOOKING_HOTEL_PAYABLE','BOOKING_SUBSIDY_RECEIVABLE')")).rows[0]!.n);
      const dups = Number((await tx.query<{ n: number }>("SELECT COUNT(*) AS n FROM (SELECT source_ref, direction, counterparty_ref FROM finance_operational_debts WHERE source_type IN ('BOOKING_HOTEL_PAYABLE','BOOKING_SUBSIDY_RECEIVABLE') GROUP BY 1,2,3 HAVING COUNT(*) > 1) x")).rows[0]!.n);
      return { total, dups };
    });
    expect(dup.total).toBeGreaterThan(5); // có dữ liệu thật để kiểm
    expect(dup.dups).toBe(0);
    void appDb;
  });
});
