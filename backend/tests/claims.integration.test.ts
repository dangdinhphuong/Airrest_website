import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../api/app';
import { PERM } from '../config/permissions';
import { closeDb, count, db, freshDb, mkAdmin } from './support/db';
import { guestIp } from './support/flows';

const run = process.env.RUN_DB_TESTS ? describe : describe.skip;

run('tích hợp: hồ sơ quyền lợi chậm/hủy chuyến', () => {
  const app = createApp();
  let n = 0;
  let admin = '';
  const base = { flightCode: 'VN900', flightDate: '2026-12-01', fullName: 'Nguyễn Văn A', phone: '0912345678', pnr: 'abc123', requests: ['COMPENSATION'], consent: true };
  const send = (body: Record<string, unknown> = {}) =>
    request(app).post('/api/v1/support/claims').set(guestIp(++n + 10)).set('Idempotency-Key', `claim-${n}-${Date.now()}`).send({ ...base, ...body });
  const lookup = (code: string) => request(app).post('/api/v1/support/lookup').set(guestIp(++n + 10)).send({ code, phone: base.phone });
  const asAdmin = (path: string) => request(app).patch(`/api/v1/admin/support/${path}`).set({ Authorization: `Bearer ${admin}` });

  beforeAll(async () => {
    await freshDb({ roles: true });
    admin = (await mkAdmin([PERM.SUPPORT_HANDLE])).token;
    await db.query(`INSERT INTO flights (code, airline, origin, dest, sched_dep, new_dep, status) VALUES
      ('VN900','Demo','HAN','SGN','2026-12-01T03:00:00Z','2026-12-01T09:00:00Z','DELAYED'),
      ('VN901','Demo','HAN','SGN','2026-12-01T03:00:00Z',NULL,'ONTIME')`);
  });
  afterAll(async () => closeDb());

  it('từ chối: thiếu đồng ý ủy quyền, chuyến đúng giờ, chuyến không tồn tại', async () => {
    expect((await send({ consent: false })).status).toBe(422);
    expect((await send({ flightCode: 'VN901' })).body.error.code).toBe('FLIGHT_NOT_DISRUPTED');
    expect((await send({ flightCode: 'VN999' })).status).toBe(404);
    expect(await count('airline_claims')).toBe(0);
  });

  it('gửi hồ sơ, chặn trùng, chuyển bước đến hoàn tất; khách theo dõi bằng mã + SĐT', async () => {
    const res = await send();
    expect(res.status).toBe(201);
    const code = res.body.claim.code;
    expect((await send()).body.error.code).toBe('CLAIM_EXISTS');
    let t = (await lookup(code)).body.ticket;
    expect(t.claim).toMatchObject({ status: 'RECEIVED', pnr: 'ABC123', flightCode: 'VN900', open: true });

    const id = (await db.query<{ id: string }>('SELECT id FROM support_tickets WHERE code = $1', [code])).rows[0]!.id;
    expect((await asAdmin(`${id}/claim`).send({ status: 'COMPLETED' })).body.error.code).toBe('INVALID_TRANSITION');
    expect((await asAdmin(`${id}/claim`).send({ status: 'SENT_TO_AIRLINE' })).status).toBe(200);
    expect((await asAdmin(id).send({ status: 'RESOLVED' })).body.error.code).toBe('CLAIM_OPEN');
    await asAdmin(`${id}/claim`).send({ status: 'AIRLINE_REPLIED' });
    await asAdmin(`${id}/claim`).send({ status: 'COMPLETED', message: 'Hãng đã chuyển tiền.' });

    t = (await lookup(code)).body.ticket;
    expect(t.status).toBe('RESOLVED');
    expect(t.claim.open).toBe(false);
    expect(t.messages.at(-1).body).toContain('Hãng đã chuyển tiền.');
    expect((await send()).status).toBe(201); // hồ sơ cũ đã kết thúc thì được gửi lại
  });
});
