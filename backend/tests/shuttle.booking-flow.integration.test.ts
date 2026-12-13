import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { io as ioClient, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../api/app';
import { env } from '../config/env';
import { PERM } from '../config/permissions';
import { initSocket } from '../api/realtime/socket';
import { startShuttleStream } from '../api/realtime/shuttleFeed';
import { signGuestToken } from '../lib/jwt';
import { dispatchRequest } from '../services/shuttle/dispatch';
import { simTick, startSimulation } from '../services/shuttle/simulation';
import { closeDb, db, freshDb, mkHotel, mkRoomType, mkStaff, one } from './support/db';

const run = process.env.RUN_DB_TESTS ? describe : describe.skip;

run('xe mô phỏng theo xác nhận và checkout', () => {
  const app = createApp();
  const saved = { flow: env.SHUTTLE_SIM_BOOKING_FLOW, auto: env.SHUTTLE_SIM_AUTO, scale: env.SHUTTLE_SIM_TIME_SCALE, tick: env.SHUTTLE_SIM_TICK_MS };
  let hotelId: string, roomTypeId: string, staff: string;
  let server: Server, socket: Socket, stopSim: () => void, stopFeed: () => void;
  let socketUrl = '';

  beforeAll(async () => {
    await freshDb({ roles: true });
    hotelId = await mkHotel({ manual: true });
    roomTypeId = await mkRoomType(hotelId, 5);
    staff = (await mkStaff(hotelId, [PERM.BOOKING_DECIDE, PERM.BOOKING_CHECKIN])).token;
    env.SHUTTLE_SIM_BOOKING_FLOW = true;
    env.SHUTTLE_SIM_AUTO = true;
    env.SHUTTLE_SIM_TIME_SCALE = 120;
    env.SHUTTLE_SIM_TICK_MS = 3_600_000;
    server = createServer(app);
    initSocket(server);
    stopFeed = startShuttleStream();
    stopSim = startSimulation();
    await new Promise<void>((resolve) => server.listen(0, resolve));
    socketUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
    vi.stubGlobal('fetch', async (url: string) => {
      const m = /driving\/([\d.]+),([\d.]+);([\d.]+),([\d.]+)/.exec(String(url))!;
      const [a, b, c, d] = m.slice(1).map(Number);
      return Response.json({ code: 'Ok', routes: [{ distance: 3000, duration: 300, geometry: { coordinates: [[a, b], [c, d]] } }] });
    });
  });
  afterAll(async () => {
    env.SHUTTLE_SIM_BOOKING_FLOW = saved.flow;
    env.SHUTTLE_SIM_AUTO = saved.auto;
    env.SHUTTLE_SIM_TIME_SCALE = saved.scale;
    env.SHUTTLE_SIM_TICK_MS = saved.tick;
    socket?.close();
    stopSim(); stopFeed();
    vi.unstubAllGlobals();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeDb();
  });

  it('chạy chiều sân bay tới khách sạn khi xác nhận, chiều về chỉ chạy sau checkout', async () => {
    const booking = await request(app).post('/api/v1/bookings').set('Idempotency-Key', randomUUID()).send({
      hotelId, roomTypeId, qty: 1, paymentMethod: 'AT_HOTEL',
      from: new Date(Date.now() + 3_600_000).toISOString(), to: new Date(Date.now() + 86_400_000).toISOString(),
      guest: { fullName: 'Khách mô phỏng', phone: '0912345678' },
    });
    expect(booking.status, JSON.stringify(booking.body)).toBe(201);
    const code = booking.body.booking.code as string;
    const id = (await one<{ id: string }>('SELECT id FROM bookings WHERE code = $1', [code]))!.id;
    const pickup = new Date(Date.now() + 86_400_000);
    for (const direction of ['TO_HOTEL', 'TO_AIRPORT']) {
      await db.query(`INSERT INTO shuttle_requests (booking_id, hotel_id, direction, airport_iata, distance_km, pickup_at, price_vnd, config_version, passengers)
        VALUES ($1,$2,$3,'HAN',5,$4,0,1,2)`, [id, hotelId, direction, pickup]);
    }
    expect((await request(app).post(`/api/v1/hotel/bookings/${id}/confirm`).set('Authorization', `Bearer ${staff}`)).status).toBe(200);
    const requests = (await db.query<{ id: string; direction: string }>('SELECT id, direction FROM shuttle_requests WHERE booking_id = $1', [id])).rows;
    const inbound = requests.find((r) => r.direction === 'TO_HOTEL')!;
    const outbound = requests.find((r) => r.direction === 'TO_AIRPORT')!;
    expect(await one('SELECT kind, status FROM shuttle_trips WHERE request_id = $1', [inbound.id])).toMatchObject({ kind: 'EXTERNAL', status: 'NEEDS_EXTERNAL' });
    expect(await one('SELECT id FROM shuttle_trips WHERE request_id = $1', [outbound.id])).toBeUndefined();

    socket = ioClient(socketUrl, { auth: { token: signGuestToken(code) }, reconnection: false });
    await new Promise<void>((resolve, reject) => { socket.once('connect', resolve); socket.once('connect_error', reject); });
    const positions: any[] = [];
    const updates: any[] = [];
    socket.on('trip:position', (p) => positions.push(p));
    socket.on('shuttle:update', (p) => updates.push(p));

    await simTick(Date.now() + 1000);
    const first = await one<any>('SELECT * FROM shuttle_trips WHERE request_id = $1', [inbound.id]);
    expect(first).toMatchObject({ status: 'ACCEPTED', simulated: true });
    expect(first.route).toMatchObject({ source: 'osrm' });
    const lookup = await request(app).post('/api/v1/bookings/lookup').send({ code, phone: '0912345678' });
    const guestTrip = lookup.body.shuttles.find((s: any) => s.direction === 'TO_HOTEL').trips[0];
    expect(guestTrip.position).toMatchObject({ phase: 'APPROACH' });
    expect(guestTrip.position.etaSec).toBeGreaterThan(0);
    await simTick(Date.now() + 5_000);
    await simTick(Date.now() + 60_000);
    await vi.waitFor(() => {
      expect(positions.some((p) => p.tripId === first.id && Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.etaSec >= 0)).toBe(true);
      expect(updates.some((p) => p.tripId === first.id)).toBe(true);
    }, { timeout: 3000 });
    await simTick(Date.now() + 60_000);
    await simTick(Date.now() + 120_000);
    expect(await one('SELECT status FROM shuttle_requests WHERE id = $1', [inbound.id])).toMatchObject({ status: 'DONE' });

    expect((await request(app).post(`/api/v1/hotel/bookings/${id}/check-in`).set('Authorization', `Bearer ${staff}`)).status).toBe(200);
    expect(await one('SELECT id FROM shuttle_trips WHERE request_id = $1', [outbound.id])).toBeUndefined();
    expect((await request(app).post(`/api/v1/hotel/bookings/${id}/check-out`).set('Authorization', `Bearer ${staff}`)).status).toBe(200);
    expect(await one('SELECT kind, status FROM shuttle_trips WHERE request_id = $1', [outbound.id])).toMatchObject({ kind: 'EXTERNAL', status: 'NEEDS_EXTERNAL' });
    await simTick(Date.now() + 1000);
    const returnTrip = await one<any>('SELECT * FROM shuttle_trips WHERE request_id = $1', [outbound.id]);
    expect(returnTrip.route).toMatchObject({ source: 'osrm' });
    expect(returnTrip.route.ride.length).toBeGreaterThan(1);
    await simTick(Date.now() + 5_000);
    await simTick(Date.now() + 60_000);
    await simTick(Date.now() + 60_000);
    await simTick(Date.now() + 120_000);
    expect(await one('SELECT status FROM shuttle_requests WHERE id = $1', [outbound.id])).toMatchObject({ status: 'DONE' });
  });

  it('giữ quyền gọi xe ngay trước checkout khi khách chủ động yêu cầu', async () => {
    const booking = await request(app).post('/api/v1/bookings').set('Idempotency-Key', randomUUID()).send({
      hotelId, roomTypeId, qty: 1, paymentMethod: 'AT_HOTEL',
      from: new Date(Date.now() + 3_600_000).toISOString(), to: new Date(Date.now() + 86_400_000).toISOString(),
      guest: { fullName: 'Khách gọi xe', phone: '0912345678' },
    });
    expect(booking.status).toBe(201);
    const id = (await one<{ id: string }>('SELECT id FROM bookings WHERE code = $1', [booking.body.booking.code]))!.id;
    expect((await request(app).post(`/api/v1/hotel/bookings/${id}/confirm`).set('Authorization', `Bearer ${staff}`)).status).toBe(200);
    const inserted = await db.query<{ id: string }>(`INSERT INTO shuttle_requests
      (booking_id, hotel_id, direction, airport_iata, distance_km, pickup_at, price_vnd, config_version, passengers)
      VALUES ($1,$2,'TO_AIRPORT','HAN',5,now() + interval '15 minutes',0,1,1) RETURNING id`, [id, hotelId]);
    const requestId = inserted.rows[0]!.id;
    expect(await dispatchRequest(requestId)).toMatchObject({ dispatched: false, reason: 'BOOKING_NOT_ELIGIBLE' });
    await db.query(`INSERT INTO booking_events (booking_id, hotel_id, actor_type, type, data)
      VALUES ($1,$2,'GUEST','SHUTTLE_CALL_NOW',$3::jsonb)`, [id, hotelId, JSON.stringify({ requestId })]);
    expect(await dispatchRequest(requestId)).toMatchObject({ dispatched: true });
  });
});
