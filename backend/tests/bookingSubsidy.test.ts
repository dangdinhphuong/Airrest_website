import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../api/app';
import { allocateProportional, classifyAge, computeSubsidyAmount, delayMinutesOf, limitReason, normName, pickTier, awardRulesSchema } from '../services/finance/subsidy';
import { withTransaction } from '../database/pg';
import { signAccountToken } from '../lib/jwt';
import { expireOverdueUnpaidBookings } from '../services/payments/payments.service';
import { closeDb, count, db, freshDb, mkAdmin, mkHotel, mkRoomType, one } from './support/db';

// ---- Unit: phần tính toán thuần (không cần DB) ----
describe('subsidy: tính toán', () => {
  it('subsidy thực tế = min(quyền lợi, tiền phòng, trần, ngân sách)', () => {
    expect(computeSubsidyAmount({ awardTotal: 299_000, roomEligible: 500_000, bookingCap: null, budgetRemaining: null })).toBe(299_000); // kịch bản A
    expect(computeSubsidyAmount({ awardTotal: 299_000, roomEligible: 200_000, bookingCap: null, budgetRemaining: null })).toBe(200_000); // kịch bản B
    expect(computeSubsidyAmount({ awardTotal: 299_000, roomEligible: 500_000, bookingCap: 250_000, budgetRemaining: null })).toBe(250_000);
    expect(computeSubsidyAmount({ awardTotal: 299_000, roomEligible: 500_000, bookingCap: null, budgetRemaining: 0 })).toBe(0);
  });

  it('phân bổ theo đêm: tổng đúng bằng subsidy và không dòng nào vượt gross', () => {
    const lines = [{ lineNo: 1, nightNo: 1, grossVnd: 300_000 }, { lineNo: 1, nightNo: 2, grossVnd: 300_000 }, { lineNo: 2, nightNo: 1, grossVnd: 400_000 }];
    for (const total of [0, 1, 700_000, 999_999, 1_000_000]) {
      const out = allocateProportional(lines, total);
      expect(out.reduce((s, l) => s + l.subsidyVnd, 0)).toBe(total);
      out.forEach((l) => expect(l.subsidyVnd).toBeLessThanOrEqual(l.grossVnd));
    }
    expect(allocateProportional(lines, 700_000).map((l) => l.subsidyVnd)).toEqual([210_000, 210_000, 280_000]); // ví dụ V3 mục 8.6
    expect(() => allocateProportional(lines, 1_000_001)).toThrow();
  });

  it('chọn tier theo delay + khoảng cách; chuyến hủy đạt mọi ngưỡng delay', () => {
    const rules = awardRulesSchema.parse({ tiers: [{ minDelayMinutes: 120, adultVnd: 100_000, childVnd: 50_000 }, { minDelayMinutes: 240, minDistanceKm: 500, adultVnd: 299_000, childVnd: 150_000 }] });
    expect(pickTier(rules, 60, 1000)).toBeUndefined();
    expect(pickTier(rules, 180, 1000)?.adultVnd).toBe(100_000);
    expect(pickTier(rules, 300, 300)?.adultVnd).toBe(100_000); // thiếu khoảng cách cho tier cao
    expect(pickTier(rules, 300, 800)?.adultVnd).toBe(299_000);
    const d = (status: 'CANCELLED' | 'DELAYED', newDep?: Date) => delayMinutesOf({ status, schedDep: new Date('2026-01-01T00:00:00Z'), newDep }, true);
    expect(pickTier(rules, d('CANCELLED'), 800)?.adultVnd).toBe(299_000);
    expect(d('DELAYED', new Date('2026-01-01T03:00:00Z'))).toBe(180);
  });

  it('độ tuổi do chính sách cấu hình; chỉ rõ vì sao subsidy bị giảm', () => {
    const r = awardRulesSchema.parse({ tiers: [{ minDelayMinutes: 0, adultVnd: 1, childVnd: 1 }], ageRules: { infantMaxAge: 2, childMaxAge: 14 } });
    expect([classifyAge(2, r), classifyAge(3, r), classifyAge(14, r), classifyAge(15, r)]).toEqual(['INFANT', 'CHILD', 'CHILD', 'ADULT']);
    expect(awardRulesSchema.safeParse({ tiers: [{ minDelayMinutes: 0, adultVnd: 1, childVnd: 1 }], ageRules: { infantMaxAge: 5, childMaxAge: 3 } }).success).toBe(false);
    const base = { awardTotal: 299_000, roomEligible: 500_000, bookingCap: null, budgetRemaining: null };
    expect(limitReason(base)).toBeNull();
    expect(limitReason({ ...base, roomEligible: 200_000 })).toBe('ROOM_AMOUNT');
    expect(limitReason({ ...base, bookingCap: 100_000 })).toBe('BOOKING_CAP');
    expect(limitReason({ ...base, budgetRemaining: 50_000 })).toBe('BUDGET');
  });

  it('so khớp tên bỏ dấu, không phân biệt hoa thường', () => {
    expect(normName('  Nguyễn  Đức   Hải ')).toBe(normName('NGUYEN DUC HAI'));
  });
});

// ---- Integration: booking + subsidy (cần Postgres: npm run test:db) ----
const run = process.env.RUN_DB_TESTS ? describe : describe.skip;
const DAY = 86400_000;

run('tích hợp: subsidy trong đặt phòng', () => {
  const app = createApp();
  let hotelId: string;
  let payerId: string;
  let stationId: string;
  let flightId: string;
  let flightDate: string;
  let policyId: string;
  let seq = 0;

  const ADULT_A = { type: 'ADULT' as const, fullName: 'Nguyễn Văn An', citizenId: '012345678901', flightCode: 'VJ123', age: 30, gender: 'MALE' as const };
  const ADULT_B = { type: 'ADULT' as const, fullName: 'Trần Thị Bình', citizenId: '012345678902', flightCode: 'VJ123', age: 28, gender: 'FEMALE' as const };
  const CHILD_C = { type: 'CHILD' as const, fullName: 'Nguyễn Bảo Châu', age: 8, gender: 'FEMALE' as const };

  const mkPax = async (p: { fullName: string; age: number; gender: string; citizenId?: string; category: string }) =>
    db.query(
      `INSERT INTO delay_flight_pax (payer_id, station_id, flight_id, pnr, full_name, age, category, gender, citizen_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [payerId, stationId, flightId, `PNR${String(++seq).padStart(3, '0')}`, p.fullName, p.age, p.category, p.gender, p.citizenId ?? null],
    );
  const setPolicy = async (rules: Record<string, unknown>) => {
    await db.query("UPDATE finance_airport_subsidy_policy_versions SET status = 'RETIRED' WHERE status = 'ACTIVE'");
    const entity = (await one<{ id: string }>('SELECT id FROM finance_legal_entities LIMIT 1'))!.id;
    const id = randomUUID();
    await withTransaction(async (tx) => {
      await tx.query("SELECT set_config('app.finance_legal_entity_id', $1, true)", [entity]);
      await tx.query(
        `INSERT INTO finance_airport_subsidy_policy_versions (id, legal_entity_id, airport_code, policy_code, version_no, status, effective_from, award_rules, created_by_actor_ref)
         VALUES ($1,$2,'HAN','DEMO',$3,'ACTIVE', now() - interval '1 day', $4::jsonb, 'test')`, [id, entity, ++seq, JSON.stringify(rules)],
      );
    });
    policyId = id;
  };
  const book = (o: { roomTypeId: string | Array<{ roomTypeId: string; qty: number }>; passengers?: unknown[]; guests?: number; children?: number; days?: number; pay?: 'AT_HOTEL' | 'SEPAY'; flightCode?: string }) =>
    request(app).post('/api/v1/bookings').set('Idempotency-Key', `sub-${randomUUID()}`).send({
      hotelId, ...(typeof o.roomTypeId === 'string' ? { roomTypeId: o.roomTypeId, qty: 1 } : { rooms: o.roomTypeId.map((r) => ({ ...r, kind: 'NIGHT' })) }),
      guests: o.guests ?? 1, children: o.children ?? 0, paymentMethod: o.pay ?? 'AT_HOTEL',
      from: new Date(Date.now() + 5 * DAY).toISOString(), to: new Date(Date.now() + (5 + (o.days ?? 1)) * DAY).toISOString(),
      guest: { fullName: 'Khách Test', phone: '0912345678' },
      ...(o.passengers && { benefit: { flightCode: o.flightCode ?? 'VJ123', flightDate, passengers: o.passengers } }),
    });

  beforeAll(async () => {
    await freshDb();
    await db.query("INSERT INTO finance_legal_entities (entity_ref, display_name) VALUES ('TEST-ENTITY','Test Entity')");
    hotelId = await mkHotel({ code: 'S1', name: 'KS Subsidy' });
    payerId = randomUUID();
    await db.query("INSERT INTO payers (id, code, name, kind) VALUES ($1,'VJ','Vietjet','AIRLINE')", [payerId]);
    stationId = (await one<{ id: string }>("INSERT INTO payer_stations (payer_id, airport_iata, name) VALUES ($1,'HAN','Nội Bài') RETURNING id", [payerId]))!.id;
    flightId = (await one<{ id: string }>(
      `INSERT INTO flights (code, airline, origin, dest, sched_dep, new_dep, status, cause, distance_km, simulated) VALUES ('VJ123','Vietjet','HAN','SGN', now() + interval '1 hour', now() + interval '4 hour','DELAYED','AIRLINE',1100, true) RETURNING id`,
    ))!.id;
    flightDate = (await one<{ d: string }>("SELECT to_char(flight_date,'YYYY-MM-DD') AS d FROM flights WHERE id = $1", [flightId]))!.d;
    await mkPax({ fullName: ADULT_A.fullName, age: 30, gender: 'MALE', citizenId: ADULT_A.citizenId, category: 'ADULT' });
    await mkPax({ fullName: ADULT_B.fullName, age: 28, gender: 'FEMALE', citizenId: ADULT_B.citizenId, category: 'ADULT' });
    await mkPax({ fullName: CHILD_C.fullName, age: 8, gender: 'FEMALE', category: 'CHILD' });
    await setPolicy({ tiers: [{ minDelayMinutes: 120, adultVnd: 299_000, childVnd: 150_000 }], waiveServiceFee: true });
  });
  afterAll(async () => closeDb());

  it('modal quyền lợi: trả delay, khoảng cách, mức người lớn/trẻ em theo chính sách', async () => {
    const r = await request(app).get('/api/v1/subsidy/benefit').query({ flightCode: 'VJ123', flightDate });
    expect(r.status).toBe(200);
    expect(r.body.benefit).toMatchObject({ eligible: true, flight: { delayMinutes: 180, distanceKm: 1100 }, award: { adultVnd: 299_000, childVnd: 150_000 } });
    expect(JSON.stringify(r.body)).not.toContain('tiers'); // không lộ luật chi tiết
  });

  it('kịch bản A: phòng 500k, subsidy 299k, khách trả 201k (SePay tạo payment 201k)', async () => {
    const rt = await mkRoomType(hotelId, 5, 500_000);
    const r = await book({ roomTypeId: rt, passengers: [ADULT_A], pay: 'SEPAY' });
    expect(r.status).toBe(201);
    expect(r.body.booking.pricing).toMatchObject({ roomVnd: 500_000, discountVnd: 299_000, totalVnd: 201_000 });
    const pay = await one<{ amountVnd: number }>('SELECT amount_vnd FROM payments WHERE booking_id = (SELECT id FROM bookings WHERE code = $1)', [r.body.booking.code]);
    expect(pay!.amountVnd).toBe(201_000);
    const sub = await one<any>('SELECT * FROM booking_subsidies WHERE booking_id = (SELECT id FROM bookings WHERE code = $1)', [r.body.booking.code]);
    expect(sub).toMatchObject({ status: 'RESERVED', awardTotalVnd: 299_000, subsidyUsedVnd: 299_000, customerPayableVnd: 201_000 });
  });

  it('kịch bản B: phòng 200k, ưu đãi 299k -> subsidy 200k, khách trả 0, không tạo payment', async () => {
    const rt = await mkRoomType(hotelId, 5, 200_000);
    const r = await book({ roomTypeId: rt, passengers: [ADULT_B], pay: 'SEPAY' });
    expect(r.status).toBe(201);
    expect(r.body.booking.pricing).toMatchObject({ roomVnd: 200_000, discountVnd: 200_000, totalVnd: 0 });
    expect(r.body.paymentLink).toBeUndefined();
    expect(await count('payments', 'booking_id = (SELECT id FROM bookings WHERE code = $1)', [r.body.booking.code])).toBe(0);
    const sub = await one<any>('SELECT * FROM booking_subsidies WHERE booking_id = (SELECT id FROM bookings WHERE code = $1)', [r.body.booking.code]);
    expect(sub).toMatchObject({ awardTotalVnd: 299_000, subsidyUsedVnd: 200_000, customerPayableVnd: 0 });
  });

  it('một người sai thông tin: không áp dụng ưu đãi cho cả đơn, chỉ rõ người + trường sai, không lộ giá trị gốc', async () => {
    const rt = await mkRoomType(hotelId, 5, 500_000);
    const before = await count('bookings');
    const ok = { ...ADULT_A, fullName: 'Bùi Văn Hợp', citizenId: '012345678951' };
    const bad = { ...ADULT_B, fullName: 'Bùi Thị Hoa', citizenId: '012345678952' };
    const kid = { ...CHILD_C, fullName: 'Bùi Gia Hân' };
    await mkPax({ fullName: ok.fullName, age: ok.age, gender: ok.gender, citizenId: ok.citizenId, category: 'ADULT' });
    await mkPax({ fullName: bad.fullName, age: bad.age, gender: bad.gender, citizenId: bad.citizenId, category: 'ADULT' });
    await mkPax({ fullName: kid.fullName, age: kid.age, gender: kid.gender, category: 'CHILD' });
    const wrong = { ...kid, age: 9 };
    const r = await book({ roomTypeId: [{ roomTypeId: rt, qty: 2 }], passengers: [ok, { ...bad, citizenId: '999999999999' }, wrong], guests: 3, children: 1 });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('BENEFIT_NOT_APPLICABLE');
    const ps = r.body.error.details.subsidy.passengers;
    expect(ps.map((p: any) => p.ok)).toEqual([true, false, false]);
    expect(ps[1]).toMatchObject({ index: 1, reason: 'MISMATCH', invalidFields: ['citizenId'] });
    expect(ps[2].invalidFields).toEqual(['age']);
    expect(JSON.stringify(r.body)).not.toContain('012345678952'); // CCCD gốc của sân bay
    expect(await count('bookings')).toBe(before); // không tạo booking
    const v = await request(app).post('/api/v1/subsidy/verify').send({ flightCode: 'VJ123', flightDate, passengers: [ok, { ...bad, citizenId: '999999999999' }] });
    expect(v.body.subsidy.ok).toBe(false);
  });

  it('chống dùng trùng: cùng hành khách không dùng được ở đơn thứ hai; hủy đơn đầu thì nhả quyền lợi', async () => {
    const rt = await mkRoomType(hotelId, 5, 500_000);
    const p = [{ type: 'ADULT' as const, fullName: 'Lê Văn Dũng', citizenId: '012345678903', flightCode: 'VJ123', age: 40, gender: 'MALE' as const }];
    await mkPax({ fullName: p[0]!.fullName, age: 40, gender: 'MALE', citizenId: p[0]!.citizenId, category: 'ADULT' });
    const a = await book({ roomTypeId: rt, passengers: p });
    expect(a.status).toBe(201);
    const b = await book({ roomTypeId: rt, passengers: p });
    expect(b.status).toBe(422);
    expect(b.body.error.details.subsidy.passengers[0]).toMatchObject({ ok: false, reason: 'ALREADY_USED' });
    await db.query("UPDATE bookings SET status = 'CANCELLED' WHERE code = $1", [a.body.booking.code]);
    expect((await one<any>('SELECT status FROM booking_subsidies WHERE booking_id = (SELECT id FROM bookings WHERE code = $1)', [a.body.booking.code]))!.status).toBe('RELEASED');
    expect((await book({ roomTypeId: rt, passengers: p })).status).toBe(201);
  });

  it('một chuyến chỉ hưởng một lần: đã trừ tiền phòng thì không gửi hồ sơ bồi thường, và ngược lại', async () => {
    const rt = await mkRoomType(hotelId, 5, 500_000);
    const mk = async (fullName: string, citizenId: string) => {
      await mkPax({ fullName, age: 30, gender: 'MALE', citizenId, category: 'ADULT' });
      const { pnr } = (await one<{ pnr: string }>('SELECT pnr FROM delay_flight_pax WHERE full_name = $1', [fullName]))!;
      return { pnr, pax: [{ type: 'ADULT' as const, fullName, citizenId, flightCode: 'VJ123', age: 30, gender: 'MALE' as const }] };
    };
    const claim = (pnr: string, phone: string, requests = ['COMPENSATION']) =>
      request(app).post('/api/v1/support/claims').set('Idempotency-Key', `claim-${randomUUID()}`)
        .send({ flightCode: 'VJ123', flightDate, fullName: 'Khách Test', phone, pnr, requests, consent: true });

    const discounted = await mk('Đỗ Văn Giảm', '012345678921');
    expect((await book({ roomTypeId: rt, passengers: discounted.pax })).status).toBe(201);
    expect((await claim(discounted.pnr, '0987000001')).body.error.code).toBe('ALREADY_DISCOUNTED'); // khớp mã đặt chỗ
    expect((await claim('ZZZ999', '0912345678')).body.error.code).toBe('ALREADY_DISCOUNTED'); // khớp SĐT đặt phòng
    expect((await claim(discounted.pnr, '0987000001', ['REFUND'])).status).toBe(201); // yêu cầu khác vẫn gửi được

    const claimed = await mk('Đỗ Văn Đòi', '012345678922');
    expect((await claim(claimed.pnr, '0987000002')).status).toBe(201);
    const r = await book({ roomTypeId: rt, passengers: claimed.pax });
    expect(r.status).toBe(422);
    expect(r.body.error.details.subsidy.passengers[0]).toMatchObject({ ok: false, reason: 'CLAIMED' });
    await db.query("UPDATE airline_claims SET status = 'REJECTED' WHERE pnr = $1", [claimed.pnr]);
    expect((await book({ roomTypeId: rt, passengers: claimed.pax })).status).toBe(201); // hồ sơ bị từ chối thì được giảm giá
  });

  it('chỉ cần họ tên, CCCD, tuổi (trẻ em: họ tên, tuổi); giới tính và mã chuyến từng người không bắt buộc', async () => {
    await mkPax({ fullName: 'Vũ Văn Gọn', age: 30, gender: 'MALE', citizenId: '012345678931', category: 'ADULT' });
    await mkPax({ fullName: 'Vũ Bé Gọn', age: 8, gender: 'FEMALE', category: 'CHILD' });
    const r = await request(app).post('/api/v1/subsidy/verify').send({ flightCode: 'VJ123', flightDate, passengers: [
      { type: 'ADULT', fullName: 'Vũ Văn Gọn', citizenId: '012345678931', age: 30 }, { type: 'CHILD', fullName: 'Vũ Bé Gọn', age: 8 }] });
    expect(r.body.subsidy).toMatchObject({ ok: true, awardTotalVnd: 449_000 });
  });

  it('đặt đồng thời cùng hành khách: đúng một đơn nhận subsidy', async () => {
    const rt = await mkRoomType(hotelId, 5, 500_000);
    const p = [{ type: 'ADULT' as const, fullName: 'Phạm Quốc Em', citizenId: '012345678904', flightCode: 'VJ123', age: 35, gender: 'MALE' as const }];
    await mkPax({ fullName: p[0]!.fullName, age: 35, gender: 'MALE', citizenId: p[0]!.citizenId, category: 'ADULT' });
    const rs = await Promise.all([book({ roomTypeId: rt, passengers: p }), book({ roomTypeId: rt, passengers: p })]);
    expect(rs.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await count('booking_subsidy_passengers', "active AND pax_id = (SELECT id FROM delay_flight_pax WHERE full_name = 'Phạm Quốc Em')")).toBe(1);
  });

  it('nhiều người, nhiều phòng, nhiều đêm: quyền lợi người lớn + trẻ em, phân bổ cộng đúng subsidy', async () => {
    const r1 = await mkRoomType(hotelId, 5, 300_000);
    const r2 = await mkRoomType(hotelId, 5, 400_000);
    const adults = [
      { type: 'ADULT' as const, fullName: 'Hồ Anh Khoa', citizenId: '012345678911', flightCode: 'VJ123', age: 33, gender: 'MALE' as const },
      { type: 'ADULT' as const, fullName: 'Hồ Thu Lan', citizenId: '012345678912', flightCode: 'VJ123', age: 31, gender: 'FEMALE' as const },
    ];
    for (const a of adults) await mkPax({ fullName: a.fullName, age: a.age, gender: a.gender, citizenId: a.citizenId, category: 'ADULT' });
    const kid = { type: 'CHILD' as const, fullName: 'Hồ Gia Bảo', age: 6, gender: 'MALE' as const };
    await mkPax({ fullName: kid.fullName, age: 6, gender: 'MALE', category: 'CHILD' });
    const r = await book({ roomTypeId: [{ roomTypeId: r1, qty: 1 }, { roomTypeId: r2, qty: 1 }], passengers: [...adults, kid], guests: 3, children: 1, days: 2 });
    expect(r.status).toBe(201);
    const expected = 299_000 * 2 + 150_000; // 748.000 < tiền phòng 1.400.000
    expect(r.body.booking.pricing).toMatchObject({ roomVnd: 1_400_000, discountVnd: expected, totalVnd: 1_400_000 - expected });
    const lines = (await db.query<any>('SELECT * FROM booking_subsidy_lines WHERE booking_subsidy_id = (SELECT id FROM booking_subsidies WHERE booking_id = (SELECT id FROM bookings WHERE code = $1)) ORDER BY line_no, night_no', [r.body.booking.code])).rows;
    expect(lines).toHaveLength(4); // 2 dòng phòng x 2 đêm
    expect(lines.reduce((s: number, l: any) => s + l.subsidyVnd, 0)).toBe(expected);
    lines.forEach((l: any) => expect(l.subsidyVnd).toBeLessThanOrEqual(l.grossVnd));
  });

  it('vượt ngân sách chính sách: đơn sau chỉ nhận phần còn lại, hết ngân sách thì bị từ chối', async () => {
    await setPolicy({ tiers: [{ minDelayMinutes: 120, adultVnd: 299_000, childVnd: 0 }], budgetVnd: 400_000, waiveServiceFee: true });
    const rt = await mkRoomType(hotelId, 5, 500_000);
    const mk = async (n: string, cccd: string) => {
      const p = { type: 'ADULT' as const, fullName: n, citizenId: cccd, flightCode: 'VJ123', age: 45, gender: 'MALE' as const };
      await mkPax({ fullName: n, age: 45, gender: 'MALE', citizenId: cccd, category: 'ADULT' });
      return p;
    };
    const first = await book({ roomTypeId: rt, passengers: [await mk('Đỗ Văn Một', '012345678921')] });
    const second = await book({ roomTypeId: rt, passengers: [await mk('Đỗ Văn Hai', '012345678922')] });
    expect(first.body.booking.pricing.discountVnd).toBe(299_000);
    expect(second.body.booking.pricing.discountVnd).toBe(101_000); // 400.000 - 299.000
    const third = await book({ roomTypeId: rt, passengers: [await mk('Đỗ Văn Ba', '012345678923')] });
    expect(third.status).toBe(422);
    expect(third.body.error.details.subsidy.benefit.reason).toBe('BUDGET_EXHAUSTED');
    const used = (await one<{ s: number }>("SELECT COALESCE(SUM(subsidy_used_vnd),0) AS s FROM booking_subsidies WHERE policy_version_id = $1 AND status <> 'RELEASED'", [policyId]))!.s;
    expect(used).toBeLessThanOrEqual(400_000);
  });

  it('CHECKED_IN -> CONSUMED (reservation có consume_key duy nhất); hủy sau khi đã consume không nhả', async () => {
    await setPolicy({ tiers: [{ minDelayMinutes: 120, adultVnd: 299_000, childVnd: 0 }], waiveServiceFee: true });
    const rt = await mkRoomType(hotelId, 5, 500_000);
    const a = { type: 'ADULT' as const, fullName: 'Vũ Minh Tâm', citizenId: '012345678931', flightCode: 'VJ123', age: 50, gender: 'MALE' as const };
    await mkPax({ fullName: a.fullName, age: 50, gender: 'MALE', citizenId: a.citizenId, category: 'ADULT' });
    const r = await book({ roomTypeId: rt, passengers: [a] });
    const id = (await one<{ id: string }>('SELECT id FROM bookings WHERE code = $1', [r.body.booking.code]))!.id;
    await db.query("UPDATE bookings SET status = 'CHECKED_IN' WHERE id = $1", [id]);
    expect((await one<any>('SELECT status FROM booking_subsidies WHERE booking_id = $1', [id]))!.status).toBe('CONSUMED');
    const res = await one<any>("SELECT state, consume_key FROM finance_airport_subsidy_reservations WHERE reservation_ref LIKE $1", [`booking:${id}:%`]);
    expect(res!.state).toBe('CONSUMED');
    expect(res!.consumeKey).toMatch(/^booking-subsidy:/);
    await db.query("UPDATE bookings SET status = 'CANCELLED' WHERE id = $1", [id]);
    expect((await one<any>('SELECT status FROM booking_subsidies WHERE booking_id = $1', [id]))!.status).toBe('CONSUMED');
  });

  it('báo giá có subsidy: quote trả subsidy + số khách phải trả, không ghi dữ liệu', async () => {
    const rt = await mkRoomType(hotelId, 5, 500_000);
    const a = { type: 'ADULT' as const, fullName: 'Ngô Thanh Sơn', citizenId: '012345678941', flightCode: 'VJ123', age: 29, gender: 'MALE' as const };
    await mkPax({ fullName: a.fullName, age: 29, gender: 'MALE', citizenId: a.citizenId, category: 'ADULT' });
    const bookingsBefore = await count('booking_subsidies');
    const r = await request(app).post('/api/v1/bookings/quote').send({
      hotelId, roomTypeId: rt, qty: 1, from: new Date(Date.now() + 5 * DAY).toISOString(), to: new Date(Date.now() + 6 * DAY).toISOString(),
      benefit: { flightCode: 'VJ123', flightDate, passengers: [a] },
    });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ subsidyVnd: 299_000, customerPayableVnd: 201_000, subsidy: { ok: true } });
    expect(JSON.stringify(r.body)).not.toContain('paxId');
    expect(await count('booking_subsidies')).toBe(bookingsBefore);
  });

  it('quyền lợi bị giảm vì ngân sách/phòng: verify/quote nêu rõ limitedBy và số thực tế trước khi đặt', async () => {
    await setPolicy({ tiers: [{ minDelayMinutes: 120, adultVnd: 299_000, childVnd: 0 }], waiveServiceFee: true });
    const rt = await mkRoomType(hotelId, 5, 200_000);
    const a = { type: 'ADULT' as const, fullName: 'Lương Văn Quân', citizenId: '012345678961', flightCode: 'VJ123', age: 37, gender: 'MALE' as const };
    await mkPax({ fullName: a.fullName, age: 37, gender: 'MALE', citizenId: a.citizenId, category: 'ADULT' });
    const r = await request(app).post('/api/v1/bookings/quote').send({ hotelId, roomTypeId: rt, qty: 1, from: new Date(Date.now() + 5 * DAY).toISOString(), to: new Date(Date.now() + 6 * DAY).toISOString(), benefit: { flightCode: 'VJ123', flightDate, passengers: [a] } });
    expect(r.body.subsidy).toMatchObject({ ok: true, awardTotalVnd: 299_000, subsidyUsedVnd: 200_000, limitedBy: 'ROOM_AMOUNT' });
    expect(r.body.customerPayableVnd).toBe(0);
  });

  it('độ tuổi cấu hình: em bé bị từ chối khi chính sách không cho; cho phép thì nhận mức riêng', async () => {
    const baby = { type: 'CHILD' as const, fullName: 'Chu Bé Bi', age: 1, gender: 'MALE' as const };
    await mkPax({ fullName: baby.fullName, age: 1, gender: 'MALE', category: 'INFANT' });
    const rt = await mkRoomType(hotelId, 5, 500_000);
    await setPolicy({ tiers: [{ minDelayMinutes: 120, adultVnd: 299_000, childVnd: 150_000, infantVnd: 50_000 }], waiveServiceFee: true });
    const no = await book({ roomTypeId: rt, passengers: [baby], guests: 1, children: 1 });
    expect(no.status).toBe(422);
    expect(no.body.error.details.subsidy.passengers[0]).toMatchObject({ ok: false, reason: 'NOT_ELIGIBLE' });
    await setPolicy({ tiers: [{ minDelayMinutes: 120, adultVnd: 299_000, childVnd: 150_000, infantVnd: 50_000 }], infantEligible: true, waiveServiceFee: true });
    const yes = await book({ roomTypeId: rt, passengers: [baby], guests: 1, children: 1 });
    expect(yes.status).toBe(201);
    expect(yes.body.booking.pricing.discountVnd).toBe(50_000);
    expect((await one<any>("SELECT passenger_type FROM booking_subsidy_passengers WHERE pax_id = (SELECT id FROM delay_flight_pax WHERE full_name = 'Chu Bé Bi') AND active"))!.passengerType).toBe('INFANT');
  });

  it('hành khách đã nằm trong đơn phòng PAYER delay không hưởng thêm subsidy (và ngược lại)', async () => {
    await setPolicy({ tiers: [{ minDelayMinutes: 120, adultVnd: 299_000, childVnd: 0 }], waiveServiceFee: true });
    const rt = await mkRoomType(hotelId, 5, 500_000);
    const a = { type: 'ADULT' as const, fullName: 'Kiều Văn Phát', citizenId: '012345678971', flightCode: 'VJ123', age: 44, gender: 'MALE' as const };
    await mkPax({ fullName: a.fullName, age: 44, gender: 'MALE', citizenId: a.citizenId, category: 'ADULT' });
    const batch = (await one<{ id: string }>("INSERT INTO delay_batches (payer_id, station_id, flight_id, status) VALUES ($1,$2,$3,'PLACING') RETURNING id", [payerId, stationId, flightId]))!.id;
    const grp = (await one<{ id: string }>("INSERT INTO delay_groups (batch_id, pnr, status) VALUES ($1,'PAYR01','CONFIRMED') RETURNING id", [batch]))!.id;
    await db.query("UPDATE delay_flight_pax SET group_id = $1 WHERE full_name = 'Kiều Văn Phát'", [grp]);
    const r = await book({ roomTypeId: rt, passengers: [a] });
    expect(r.status).toBe(422);
    expect(r.body.error.details.subsidy.passengers[0]).toMatchObject({ ok: false, reason: 'COVERED_BY_PAYER' });
  });

  it('Payer chỉ quản lý chính sách của sân bay thuộc trạm mình; staff không quyền bị chặn; Admin xem được', async () => {
    const roleId = (await one<{ id: string }>("INSERT INTO roles (key, name, scope, permissions, system) VALUES ('payer_policy_manager','PM','SYSTEM',ARRAY['payer:delay:read','payer:subsidy:read','payer:subsidy:manage'],true) RETURNING id"))!.id;
    const staffRole = (await one<{ id: string }>("INSERT INTO roles (key, name, scope, permissions, system) VALUES ('payer_staff','S','SYSTEM',ARRAY['payer:delay:read','payer:delay:manage'],true) RETURNING id"))!.id;
    const mk = async (email: string, role: string) => {
      const id = (await one<{ id: string }>("INSERT INTO accounts (type, email, password_hash, full_name, status, payer_id, role_ids) VALUES ('PAYER',$1,'x','P','ACTIVE',$2,$3::uuid[]) RETURNING id", [email, payerId, [role]]))!.id;
      return { Authorization: `Bearer ${signAccountToken({ sub: id, accountType: 'PAYER' })}` };
    };
    const pm = await mk('pm@x.test', roleId);
    const staff = await mk('staff@x.test', staffRole);
    const body = { airportCode: 'HAN', policyCode: 'PAYER_POLICY', effectiveFrom: new Date().toISOString(), activate: true, awardRules: { tiers: [{ minDelayMinutes: 90, adultVnd: 100_000, childVnd: 50_000 }] } };
    expect((await request(app).post('/api/v1/payer/subsidy-policies').set(staff).send(body)).status).toBe(403);
    expect((await request(app).post('/api/v1/payer/subsidy-policies').set(pm).send({ ...body, airportCode: 'SGN' })).body.error.code).toBe('AIRPORT_NOT_ALLOWED');
    const ok = await request(app).post('/api/v1/payer/subsidy-policies').set(pm).send(body);
    expect(ok.status).toBe(201);
    const list = await request(app).get('/api/v1/payer/subsidy-policies').set(pm);
    expect(list.body.items.every((p: any) => p.airportCode === 'HAN')).toBe(true);
    expect((await request(app).get('/api/v1/payer/subsidy-policies/airports').set(pm)).body.items.map((a: any) => a.iata)).toEqual(['HAN']);
    expect((await one<any>("SELECT created_by_actor_ref, provenance FROM finance_airport_subsidy_policy_versions WHERE id = $1", [ok.body.policy.id]))!.createdByActorRef).toMatch(/^PAYER:/);
    const admin = await mkAdmin(['admin:payer:read']);
    expect((await request(app).get('/api/v1/admin/subsidy-policies').set({ Authorization: `Bearer ${admin.token}` })).status).toBe(200);
    expect((await request(app).get('/api/v1/admin/subsidy-policies/airports').set({ Authorization: `Bearer ${admin.token}` })).body.items.length).toBeGreaterThan(5);
  });

  it('verify hợp lệ trả ok (không lỗi 500); kích hoạt chính sách cùng ngày hợp lệ và chỉ còn MỘT chính sách ACTIVE mỗi sân bay', async () => {
    await setPolicy({ tiers: [{ minDelayMinutes: 120, adultVnd: 299_000, childVnd: 0 }], waiveServiceFee: true });
    const p = { type: 'ADULT' as const, fullName: 'Tô Văn Hợp Lệ', citizenId: '012345678981', flightCode: 'VJ123', age: 31, gender: 'MALE' as const };
    await mkPax({ fullName: p.fullName, age: 31, gender: 'MALE', citizenId: p.citizenId, category: 'ADULT' });
    const v = await request(app).post('/api/v1/subsidy/verify').send({ flightCode: 'VJ123', flightDate, passengers: [p] });
    expect(v.status).toBe(200);
    expect(v.body.subsidy).toMatchObject({ ok: true, awardTotalVnd: 299_000, subsidyUsedVnd: 299_000 });
    const admin = await mkAdmin(['admin:payer:read', 'admin:payer:manage']);
    const h = { Authorization: `Bearer ${admin.token}` };
    const mk = (code: string, adult: number) => request(app).post('/api/v1/admin/subsidy-policies').set(h).send({ airportCode: 'HAN', policyCode: code, effectiveFrom: new Date().toISOString(), activate: true, awardRules: { tiers: [{ minDelayMinutes: 90, adultVnd: adult, childVnd: 0 }] } });
    expect((await mk('SAME_DAY_A', 111_000)).status).toBe(201);
    expect((await mk('SAME_DAY_B', 222_000)).status).toBe(201); // cùng ngày, khác mã: không lỗi, bản A bị RETIRED
    expect((await mk('SAME_DAY_B', 333_000)).status).toBe(201); // cùng mã, cùng thời điểm
    expect(await count('finance_airport_subsidy_policy_versions', "airport_code = 'HAN' AND status = 'ACTIVE'")).toBe(1);
    const b = await request(app).get('/api/v1/subsidy/benefit').query({ flightCode: 'VJ123', flightDate });
    expect(b.body.benefit.award.adultVnd).toBe(333_000);
  });

  it('đơn online chờ thanh toán quá hạn tự hết hạn (không cần đối soát tay) và nhả ưu đãi + ngân sách', async () => {
    await setPolicy({ tiers: [{ minDelayMinutes: 120, adultVnd: 299_000, childVnd: 0 }], budgetVnd: 299_000, waiveServiceFee: true });
    const rt = await mkRoomType(hotelId, 5, 500_000);
    const p = { type: 'ADULT' as const, fullName: 'Mai Văn Hết Hạn', citizenId: '012345678991', flightCode: 'VJ123', age: 36, gender: 'MALE' as const };
    await mkPax({ fullName: p.fullName, age: 36, gender: 'MALE', citizenId: p.citizenId, category: 'ADULT' });
    const r = await book({ roomTypeId: rt, passengers: [p], pay: 'SEPAY' });
    expect(r.status).toBe(201);
    expect(r.body.booking.status).toBe('PENDING_PAYMENT');
    const id = (await one<{ id: string }>('SELECT id FROM bookings WHERE code = $1', [r.body.booking.code]))!.id;
    expect((await book({ roomTypeId: rt, passengers: [{ ...p, fullName: 'Người Khác Chờ' }], pay: 'SEPAY' })).status).toBe(422); // ngân sách 299k đang được giữ
    await db.query("UPDATE bookings SET expires_at = now() - interval '1 minute' WHERE id = $1", [id]);
    expect(await expireOverdueUnpaidBookings()).toBeGreaterThanOrEqual(1);
    expect((await one<any>('SELECT status FROM bookings WHERE id = $1', [id]))!.status).toBe('EXPIRED');
    expect((await one<any>('SELECT status FROM booking_subsidies WHERE booking_id = $1', [id]))!.status).toBe('RELEASED');
    expect((await book({ roomTypeId: rt, passengers: [p], pay: 'AT_HOTEL' })).status).toBe(201); // ngân sách và quyền lợi đã được nhả
  });
});
