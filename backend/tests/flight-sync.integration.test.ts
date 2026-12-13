import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../api/app';
import { PERM } from '../config/permissions';
import { AIRPORTS } from '../data/airports';
import { signAccountToken } from '../lib/jwt';
import { closeDb, count, db, freshDb, mkAdmin, one, systemRoleId } from './support/db';
import { guestIp } from './support/flows';

const run = process.env.RUN_DB_TESTS ? describe : describe.skip;
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const D1 = '2099-02-20';
const D2 = '2099-02-21';
const D3 = '2099-02-22';
const D4 = '2099-02-23';

run('AIRREST-FLIGHT-SYNC-001', () => {
  const app = createApp();
  let payerId = '';
  let hanStationId = '';
  let sgnStationId = '';
  let payerToken = '';
  let hanToken = '';
  let sgnToken = '';
  let adminToken = '';
  let ip = 70;
  let hanDelayed: any[] = [];
  let bookingsBefore = 0;

  const mkPayerAccount = async (stationId: string | null) => {
    const roleId = await systemRoleId('payer_staff');
    const id = randomUUID();
    await db.query(
      "INSERT INTO accounts (id, type, email, password_hash, full_name, status, payer_id, payer_station_id, role_ids) VALUES ($1,'PAYER',$2,'x','Sync Test','ACTIVE',$3,$4,$5::uuid[])",
      [id, `sync-${id.slice(0, 8)}@test.local`, payerId, stationId, [roleId]],
    );
    return signAccountToken({ sub: id, accountType: 'PAYER' });
  };

  const createDemo = (airport: string, date: string) =>
    request(app)
      .post(`/api/v1/flights/demo-data?airport=${airport}&date=${date}&direction=departures`)
      .set(guestIp(++ip));

  beforeAll(async () => {
    await freshDb({ roles: true });
    payerId = (await one<{ id: string }>(
      "INSERT INTO payers (code,name,kind,status) VALUES ('SYNC','AIRREST Sync Test','AIRLINE','ACTIVE') RETURNING id",
    ))!.id;
    hanStationId = (await one<{ id: string }>(
      "INSERT INTO payer_stations (payer_id,airport_iata,name,active) VALUES ($1,'HAN','HAN Sync',true) RETURNING id",
      [payerId],
    ))!.id;
    sgnStationId = (await one<{ id: string }>(
      "INSERT INTO payer_stations (payer_id,airport_iata,name,active) VALUES ($1,'SGN','SGN Sync',true) RETURNING id",
      [payerId],
    ))!.id;
    payerToken = await mkPayerAccount(null);
    hanToken = await mkPayerAccount(hanStationId);
    sgnToken = await mkPayerAccount(sgnStationId);
    adminToken = (await mkAdmin([PERM.FLIGHT_MANAGE])).token;
    bookingsBefore = await count('bookings');
  });

  afterAll(async () => closeDb());

  it('TC01-TC08 tạo 10 chuyến, 5 delay đồng bộ cùng flight và có hành khách; ONTIME không có hồ sơ delay', async () => {
    const res = await createDemo('HAN', D1);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      airport: 'HAN',
      date: D1,
      direction: 'departures',
      count: 10,
      delayed: 5,
      ontime: 5,
      skipped: 0,
      delaySynced: 5,
      delaySyncUnavailable: 0,
    });
    expect(res.body.passengerCount).toBeGreaterThan(0);

    hanDelayed = res.body.items.filter((f: any) => f.status === 'DELAYED');
    const ontime = res.body.items.filter((f: any) => f.status === 'ONTIME');
    expect(hanDelayed).toHaveLength(5);
    expect(ontime).toHaveLength(5);
    expect(hanDelayed.some((f: any) => f.newDepartureAt.slice(0, 10) > f.scheduledDepartureAt.slice(0, 10))).toBe(true);
    expect(res.body.items.every((f: any) => f.origin === 'HAN')).toBe(true);
    const vietnamIata = new Set(AIRPORTS.map((a) => a.iata));
    expect(res.body.items.filter((f: any) => vietnamIata.has(f.dest))).toHaveLength(5);
    expect(res.body.items.filter((f: any) => !vietnamIata.has(f.dest))).toHaveLength(5);
    expect(hanDelayed.some((f: any) => !vietnamIata.has(f.dest))).toBe(true);

    const payer = await request(app).get('/api/v1/payer/flights?limit=100').set(auth(payerToken));
    expect(payer.status).toBe(200);
    for (const pub of hanDelayed) {
      const managed = payer.body.items.find((f: any) => f.id === pub.id);
      expect(managed).toMatchObject({
        id: pub.id,
        code: pub.code,
        airline: pub.airline,
        origin: pub.origin,
        dest: pub.dest,
        flightDate: pub.flightDate,
        scheduledDepartureAt: pub.scheduledDepartureAt,
        newDepartureAt: pub.newDepartureAt,
        status: pub.status,
        cause: pub.cause,
        delayMinutes: pub.delayMinutes,
        simulated: true,
      });
      expect(managed.paxCount).toBeGreaterThan(0);
      expect(managed.groupCount).toBeGreaterThan(0);

      const pax = await request(app).get(`/api/v1/payer/flights/${pub.id}/passengers`).set(auth(hanToken));
      expect(pax.status).toBe(200);
      expect(pax.body.total).toBe(managed.paxCount);
      const passengers = pax.body.groups.flatMap((g: any) => g.passengers);
      expect(passengers.every((p: any) => p.simulated === true)).toBe(true);
      expect(passengers.every((p: any) => ['MALE', 'FEMALE'].includes(p.gender))).toBe(true);
      expect(passengers.filter((p: any) => p.age >= 18).every((p: any) => /^\d{12}$/.test(p.citizenId))).toBe(true);
    }

    for (const pub of ontime) {
      expect(await count('delay_flight_pax', 'flight_id = $1', [pub.id])).toBe(0);
    }

    for (const pub of res.body.items) {
      expect(pub).not.toHaveProperty('passengers');
      expect(pub).not.toHaveProperty('pnr');
      expect(pub).not.toHaveProperty('email');
      expect(pub).not.toHaveProperty('phone');
    }
    expect(await count('bookings')).toBe(bookingsBefore);
  });

  it('TC09 bấm tạo nhiều lần không nhân đôi chuyến hoặc hành khách', async () => {
    const paxBefore = await count('delay_flight_pax');
    const second = await createDemo('HAN', D1);
    expect(second.status).toBe(201);
    expect(second.body).toMatchObject({ count: 0, skipped: 10, delaySynced: 5, delaySyncUnavailable: 0 });
    expect(await count('delay_flight_pax')).toBe(paxBefore);
    expect(await count('flights', "origin = 'HAN' AND flight_date = $1::date AND code LIKE 'DM%'", [D1])).toBe(10);
  });

  it('TC10 hai request đồng thời vẫn chỉ có 10 chuyến và một bộ hành khách/chuyến', async () => {
    const [a, b] = await Promise.all([createDemo('HAN', D2), createDemo('HAN', D2)]);
    expect([a.status, b.status]).toEqual([201, 201]);
    expect([a.body.count, b.body.count].sort((x: number, y: number) => x - y)).toEqual([0, 10]);
    expect(a.body.delaySynced).toBe(5);
    expect(b.body.delaySynced).toBe(5);

    const rows = (await db.query<any>(
      `SELECT f.id,f.status,count(p.id)::int pax_count
       FROM flights f LEFT JOIN delay_flight_pax p ON p.flight_id=f.id
       WHERE f.origin='HAN' AND f.flight_date=$1::date AND f.code LIKE 'DM%'
       GROUP BY f.id,f.status ORDER BY f.status,f.id`,
      [D2],
    )).rows;
    expect(rows).toHaveLength(10);
    expect(rows.filter((r: any) => r.status === 'DELAYED')).toHaveLength(5);
    expect(rows.filter((r: any) => r.status === 'DELAYED').every((r: any) => r.paxCount > 0)).toBe(true);
    expect(rows.filter((r: any) => r.status === 'ONTIME').every((r: any) => r.paxCount === 0)).toBe(true);

    const dup = await one<{ n: number }>(
      `SELECT count(*)::int - count(DISTINCT (flight_id::text || '|' || pnr || '|' || lower(full_name)))::int AS n
       FROM delay_flight_pax p
       JOIN flights f ON f.id=p.flight_id
       WHERE f.origin='HAN' AND f.flight_date=$1::date AND f.code LIKE 'DM%'`,
      [D2],
    );
    expect(dup!.n).toBe(0);
  });

  it('TC11-TC12 backend phân quyền station HAN/SGN đúng phạm vi', async () => {
    const sgn = await createDemo('SGN', D3);
    expect(sgn.status).toBe(201);
    expect(sgn.body).toMatchObject({ delayed: 5, delaySynced: 5, delaySyncUnavailable: 0 });

    const hanList = (await request(app).get('/api/v1/payer/flights?limit=100').set(auth(hanToken))).body.items;
    const sgnList = (await request(app).get('/api/v1/payer/flights?limit=100').set(auth(sgnToken))).body.items;
    expect(hanList.some((f: any) => f.origin === 'HAN')).toBe(true);
    expect(hanList.some((f: any) => f.origin === 'SGN')).toBe(false);
    expect(sgnList.some((f: any) => f.origin === 'SGN')).toBe(true);
    expect(sgnList.some((f: any) => f.origin === 'HAN')).toBe(false);

    const hanId = hanDelayed[0]!.id;
    expect((await request(app).get(`/api/v1/payer/flights/${hanId}/passengers`).set(auth(sgnToken))).status).toBe(404);
  });

  it('TC13-TC15 cập nhật từ admin phản ánh ngược về public, kể cả delay qua ngày hôm sau', async () => {
    const target = hanDelayed.find((f: any) => f.newDepartureAt.slice(0, 10) > f.scheduledDepartureAt.slice(0, 10)) ?? hanDelayed[0]!;
    const next = new Date(new Date(target.newDepartureAt).getTime() + 60 * 60_000).toISOString();
    const changed = await request(app)
      .patch(`/api/v1/admin/flights/${target.id}`)
      .set(auth(adminToken))
      .send({ status: 'DELAYED', newDepartureAt: next, cause: 'FORCE', reason: 'AIRREST-FLIGHT-SYNC-001 reverse sync' });
    expect(changed.status).toBe(200);

    const pub = await request(app)
      .get(`/api/v1/flights?code=${target.code}&date=${D1}`)
      .set(guestIp(++ip));
    const publicFlight = pub.body.items.find((f: any) => f.id === target.id);
    expect(publicFlight).toMatchObject({ id: target.id, newDepartureAt: next, cause: 'FORCE', status: 'DELAYED' });

    const managed = (await request(app).get('/api/v1/payer/flights?limit=100').set(auth(payerToken))).body.items.find((f: any) => f.id === target.id);
    expect(managed).toMatchObject({ id: target.id, newDepartureAt: next, cause: 'FORCE', status: 'DELAYED' });
    expect(managed.delayMinutes).toBe(publicFlight.delayMinutes);
  });

  it('TC16 lỗi khi ghi hồ sơ delay rollback toàn transaction demo', async () => {
    await db.query("ALTER TABLE delay_flight_pax ADD CONSTRAINT test_sync_fail CHECK (NOT simulated) NOT VALID");
    try {
      const res = await createDemo('HAN', D4);
      expect(res.status).toBe(500);
      expect(await count('flights', "origin = 'HAN' AND flight_date = $1::date AND code LIKE 'DM%'", [D4])).toBe(0);
      expect(await count('delay_flight_pax', "flight_id IN (SELECT id FROM flights WHERE flight_date = $1::date)", [D4])).toBe(0);
    } finally {
      await db.query('ALTER TABLE delay_flight_pax DROP CONSTRAINT IF EXISTS test_sync_fail');
    }
  });

  it('TC17-TC19 dữ liệu bền sau đọc lại, không ảnh hưởng booking và public không lộ PII', async () => {
    const board = await request(app).get(`/api/v1/flights?airport=HAN&date=${D1}&direction=departures&limit=100`).set(guestIp(++ip));
    expect(board.status).toBe(200);
    const delayedIds = new Set(hanDelayed.map((f: any) => f.id));
    expect(board.body.items.filter((f: any) => delayedIds.has(f.id))).toHaveLength(5);
    expect(await count('bookings')).toBe(bookingsBefore);
    expect(JSON.stringify(board.body)).not.toMatch(/fullName|email|phone|pnr|passengers/i);
  });
});
