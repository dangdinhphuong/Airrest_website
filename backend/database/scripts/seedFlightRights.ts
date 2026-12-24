// Seed DEMO cho quyền lợi chuyến bay: chuyến chậm/hủy 7 ngày tới, danh sách hành khách để nhận giảm giá,
// chính sách ưu đãi cho sân bay chưa có, phòng nghỉ của từng sân bay, và vài hồ sơ nhờ Airrest đòi quyền lợi. Chỉ THÊM, chạy lại không nhân đôi.
// Chạy: npm run db:seed:flight-rights -w @airrest/backend   (DB đã migrate). DB không ở máy local cần ALLOW_REMOTE_SEED=1.
import { AIRPORTS } from '../../data/airports';
import { env } from '../../config/env';
import type { AuthContext } from '../../lib/jwt';
import { seedFlights, vnDayStart } from '../../services/flights/flightSeed';
import { createClaim, updateClaimStatus } from '../../services/support/claims.service';
import { closeDb, connectDb, db, json, withTransaction } from '../pg';

const local = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(env.DATABASE_URL);
if (!local && process.env.ALLOW_REMOTE_SEED !== '1') {
  console.error('Từ chối: DATABASE_URL không phải DB local. Đặt ALLOW_REMOTE_SEED=1 nếu CHẮC CHẮN muốn ghi dữ liệu demo vào DB này.');
  process.exit(1);
}

const DAYS = 7;
// Mã 88xx để không đụng bộ chuyến mô phỏng sẵn có (services/flights/flightSeedData.ts). delay: phút; null = hủy; 0 = đúng giờ.
const FLIGHTS = [
  { code: 'VN8801', airline: 'Vietnam Airlines', origin: 'HAN', dest: 'SGN', km: 1160, delay: 300, cause: 'AIRLINE', hour: 8 },
  { code: 'VJ8802', airline: 'Vietjet Air', origin: 'SGN', dest: 'DAD', km: 610, delay: 150, cause: 'AIRLINE', hour: 9 },
  { code: 'QH8803', airline: 'Bamboo Airways', origin: 'DAD', dest: 'HAN', km: 630, delay: null, cause: 'AIRLINE', hour: 10 },
  { code: 'VN8804', airline: 'Vietnam Airlines', origin: 'HAN', dest: 'BKK', km: 990, delay: 420, cause: 'AIRLINE', hour: 11 },
  { code: 'VJ8805', airline: 'Vietjet Air', origin: 'SGN', dest: 'SIN', km: 1090, delay: 210, cause: 'AIRLINE', hour: 12 },
  { code: 'VN8806', airline: 'Vietnam Airlines', origin: 'HAN', dest: 'ICN', km: 2730, delay: 360, cause: 'FORCE', hour: 23 },
  { code: 'VN8807', airline: 'Vietnam Airlines', origin: 'VDH', dest: 'SGN', km: 840, delay: 270, cause: 'AIRLINE', hour: 14 },
  { code: 'VJ8808', airline: 'Vietjet Air', origin: 'THD', dest: 'SGN', km: 1080, delay: 180, cause: 'AIRLINE', hour: 15 },
  { code: 'QH8809', airline: 'Bamboo Airways', origin: 'UIH', dest: 'HAN', km: 850, delay: 20, cause: 'UNKNOWN', hour: 16 },
  { code: 'VN8810', airline: 'Vietnam Airlines', origin: 'HAN', dest: 'DAD', km: 630, delay: 0, cause: 'UNKNOWN', hour: 17 },
] as const;

// Hành khách giả. Người lớn 1 và trẻ em cùng mã đặt chỗ (gia đình); người lớn 2 mã riêng. CCCD bắt đầu 079099 = dữ liệu demo.
const PAX = [
  { name: 'Nguyễn Văn Demo', age: 34, gender: 'MALE', cccd: '079099000001', group: 'A' },
  { name: 'Trần Thị Demo', age: 31, gender: 'FEMALE', cccd: '079099000002', group: 'B' },
  { name: 'Nguyễn Bé Demo', age: 7, gender: 'FEMALE', cccd: null, group: 'A' },
] as const;
// Phòng nghỉ do chính sân bay cho thuê: mỗi sân bay một cơ sở ngay trong sân bay, đặt theo đêm hoặc theo giờ.
const ROOMS = [
  { code: 'POD', name: 'Buồng ngủ đơn (capsule)', capacity: 1, beds: 1, bed: 'SINGLE', area: 4, total: 20, night: 250_000, firstHour: 60_000, nextHour: 30_000, intlOnly: false },
  { code: 'SGL', name: 'Phòng đơn', capacity: 1, beds: 1, bed: 'SINGLE', area: 10, total: 10, night: 400_000, firstHour: 100_000, nextHour: 50_000, intlOnly: false },
  { code: 'DBL', name: 'Phòng đôi', capacity: 2, beds: 1, bed: 'DOUBLE', area: 16, total: 8, night: 600_000, firstHour: 150_000, nextHour: 70_000, intlOnly: false },
  { code: 'FAM', name: 'Phòng gia đình', capacity: 4, beds: 2, bed: 'FAMILY', area: 28, total: 4, night: 950_000, firstHour: 220_000, nextHour: 110_000, intlOnly: false },
  { code: 'VIP', name: 'Phòng VIP', capacity: 2, beds: 1, bed: 'DOUBLE', area: 30, total: 3, night: 1_500_000, firstHour: 350_000, nextHour: 180_000, intlOnly: true },
] as const;

const pnrOf = (day: number, flight: number, group: string) => `D${day}${String(flight + 1).padStart(2, '0')}${group}1`;

(async () => {
  await connectDb();
  const day0 = vnDayStart(new Date()).getTime();

  // Bảng chuyến bay mô phỏng chung cho hôm nay và ngày mai (bộ cũ hết hạn theo ngày).
  let board = 0;
  for (const d of [0, 1]) board += await withTransaction((tx) => seedFlights(tx, new Date(day0 + d * 86400_000 + 3600_000)));

  const payerId = (await db.query<{ id: string }>(
    `INSERT INTO payers (code, name, kind) VALUES ('DEMO-QL','[DEMO] Quyền lợi chuyến bay','AIRLINE') ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name RETURNING id`)).rows[0]!.id;
  const station: Record<string, string> = {};
  for (const iata of new Set(FLIGHTS.map((f) => f.origin))) {
    station[iata] = (await db.query<{ id: string }>(
      `INSERT INTO payer_stations (payer_id, airport_iata, name) VALUES ($1,$2,$3) ON CONFLICT (payer_id, airport_iata) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
      [payerId, iata, `[DEMO] ${iata}`])).rows[0]!.id;
  }

  // Chính sách ưu đãi: chỉ cho sân bay CHƯA có chính sách đang chạy, cùng mức với các sân bay đã có.
  const entity = (await db.query<{ id: string }>('SELECT id FROM finance_legal_entities ORDER BY created_at, id LIMIT 1')).rows[0]
    ?? (await db.query<{ id: string }>("INSERT INTO finance_legal_entities (entity_ref, display_name) VALUES ('AIRREST-DEMO','AIRREST (demo)') RETURNING id")).rows[0]!;
  const rules = { tiers: [{ minDelayMinutes: 120, minDistanceKm: 0, adultVnd: 299_000, childVnd: 150_000 }], allowCancelled: true, bookingCapVnd: null, budgetVnd: 20_000_000, waiveServiceFee: false };
  let policies = 0;
  await withTransaction(async (tx) => {
    await tx.query("SELECT set_config('app.finance_legal_entity_id', $1, true)", [entity.id]);
    for (const a of AIRPORTS) {
      if ((await tx.query("SELECT 1 FROM finance_airport_subsidy_policy_versions WHERE legal_entity_id = $1 AND airport_code = $2 AND status = 'ACTIVE'", [entity.id, a.iata])).rows[0]) continue;
      const v = Number((await tx.query<{ v: number }>("SELECT COALESCE(MAX(version_no),0)+1 AS v FROM finance_airport_subsidy_policy_versions WHERE legal_entity_id = $1 AND airport_code = $2 AND policy_code = 'AIRPORT_DISRUPTION_SUBSIDY'", [entity.id, a.iata])).rows[0]!.v);
      await tx.query(
        `INSERT INTO finance_airport_subsidy_policy_versions (legal_entity_id, airport_code, policy_code, version_no, status, effective_from, award_rules, provenance, created_by_actor_ref)
         VALUES ($1,$2,'AIRPORT_DISRUPTION_SUBSIDY',$3,'ACTIVE', now() - interval '1 day', $4::jsonb, $5::jsonb, 'seed:flight-rights')`,
        [entity.id, a.iata, v, json(rules), json({ synthetic: true })]);
      policies++;
    }
  });

  let sites = 0, roomTypes = 0;
  for (const a of AIRPORTS) {
    const code = `APT-${a.iata}`;
    const name = `Phòng nghỉ sân bay ${a.name} (${a.iata})`;
    sites += (await db.query(
      `INSERT INTO hotels (code, name, slug, status, location, airports, amenities, policy, approval, address, description)
       VALUES ($1,$2,$3,'ACTIVE',$4::jsonb,$5::jsonb,$6,$7::jsonb,'{"manual":false}',$8::jsonb,$9) ON CONFLICT (code) DO NOTHING`,
      [code, name, code.toLowerCase(), json({ type: 'Point', coordinates: [a.lng, a.lat] }), json([{ iata: a.iata, km: 0.1, minutes: 3 }]), ['WIFI', '24H_RECEPTION', 'HOURLY', 'FAMILY_ROOM'],
        json({ cancellationTemplate: 'FLEXIBLE', cleaningBufferMin: 0, checkInTime: '14:00', checkOutTime: '12:00' }),
        json({ line: `Nhà ga ${a.international ? 'hành khách' : 'nội địa'}, sân bay ${a.name}`, city: a.city, country: 'VN' }),
        `Phòng nghỉ trong sân bay ${a.international ? 'quốc tế' : 'nội địa'} ${a.name} (dữ liệu demo).`])).rowCount ?? 0;
    const hotelId = (await db.query<{ id: string }>('SELECT id FROM hotels WHERE code = $1', [code])).rows[0]!.id;
    for (const r of ROOMS) {
      if (r.intlOnly && !a.international) continue;
      if ((await db.query('SELECT 1 FROM room_types WHERE hotel_id = $1 AND code = $2', [hotelId, r.code])).rows[0]) continue;
      await db.query(
        `INSERT INTO room_types (hotel_id, code, name, capacity, beds, bed_type, area_m2, total_rooms, pricing, family, active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,true)`,
        [hotelId, r.code, r.name, r.capacity, r.beds, r.bed, r.area, r.total,
          json({ baseNightVnd: r.night, hourly: { enabled: true, firstHourVnd: r.firstHour, nextHourVnd: r.nextHour, minHours: 1, maxHours: 12, cleaningMin: 30 } }), r.code === 'FAM']);
      roomTypes++;
    }
  }

  const todayIds: Record<string, { id: string; date: string }> = {};
  let flights = 0, pax = 0;
  for (let d = 0; d < DAYS; d++) {
    for (const [i, f] of FLIGHTS.entries()) {
      const sched = new Date(day0 + d * 86400_000 + f.hour * 3600_000);
      const status = f.delay === null ? 'CANCELLED' : f.delay === 0 ? 'ONTIME' : 'DELAYED';
      flights += (await db.query(
        `INSERT INTO flights (code, airline, origin, dest, sched_dep, new_dep, status, cause, cancelled_at, distance_km, simulated)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true) ON CONFLICT (code, flight_date) DO NOTHING`,
        [f.code, f.airline, f.origin, f.dest, sched, f.delay ? new Date(sched.getTime() + f.delay * 60_000) : null, status, f.cause, f.delay === null ? sched : null, f.km])).rowCount ?? 0;
      const row = (await db.query<{ id: string; date: string }>("SELECT id, to_char(flight_date,'YYYY-MM-DD') AS date FROM flights WHERE code = $1 AND flight_date = $2::date", [f.code, new Date(sched.getTime() + 7 * 3600_000).toISOString().slice(0, 10)])).rows[0]!;
      if (d === 0) todayIds[f.code] = row;
      for (const p of PAX) {
        pax += (await db.query(
          `INSERT INTO delay_flight_pax (payer_id, station_id, flight_id, pnr, full_name, age, category, gender, citizen_id, simulated)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,true) ON CONFLICT (flight_id, pnr, lower(full_name)) DO NOTHING`,
          [payerId, station[f.origin], row.id, pnrOf(d, i, p.group), p.name, p.age, p.age >= 12 ? 'ADULT' : 'CHILD', p.gender, p.cccd])).rowCount ?? 0;
      }
    }
  }

  // Hồ sơ mẫu ở mỗi bước xử lý. Hồ sơ đầu dùng mã đặt chỗ của "Trần Thị Demo" trên VN8801 để thử việc chặn giảm giá lần hai.
  const admin = (await db.query<{ id: string }>("SELECT id FROM accounts WHERE type = 'ADMIN' ORDER BY created_at LIMIT 1")).rows[0];
  const claims = [
    { flight: 'VN8801', name: 'Trần Thị Demo', phone: '+84900000101', pnr: pnrOf(0, 0, 'B'), steps: [] as const },
    { flight: 'VN8804', name: 'Lê Văn Demo', phone: '+84900000102', pnr: 'DEMO02', steps: ['SENT_TO_AIRLINE'] as const },
    { flight: 'VN8807', name: 'Phạm Thị Demo', phone: '+84900000103', pnr: 'DEMO03', steps: ['SENT_TO_AIRLINE', 'AIRLINE_REPLIED'] as const },
    { flight: 'VJ8808', name: 'Hoàng Văn Demo', phone: '+84900000104', pnr: 'DEMO04', steps: ['SENT_TO_AIRLINE', 'AIRLINE_REPLIED', 'COMPLETED'] as const },
  ];
  const codes: string[] = [];
  for (const c of claims) {
    const f = todayIds[c.flight]!;
    if ((await db.query('SELECT 1 FROM airline_claims WHERE flight_id = $1 AND phone = $2', [f.id, c.phone])).rows[0]) continue;
    const { code } = await createClaim({ flightCode: c.flight, flightDate: f.date, fullName: c.name, phone: c.phone, pnr: c.pnr, requests: ['COMPENSATION'], consent: true });
    if (admin) {
      const auth: AuthContext = { kind: 'ACCOUNT', sub: admin.id, accountType: 'ADMIN', permissions: [] };
      const ticket = (await db.query<{ id: string }>('SELECT id FROM support_tickets WHERE code = $1', [code])).rows[0]!.id;
      for (const status of c.steps) await updateClaimStatus(auth, ticket, { status });
    }
    codes.push(`   ${code} | SĐT ${c.phone.replace('+84', '0')} | ${c.flight} | ${admin ? c.steps.at(-1) ?? 'RECEIVED' : 'RECEIVED'}`);
  }

  console.log(`Xong. Thêm: ${flights} chuyến demo, ${board} chuyến bảng chung, ${pax} hành khách, ${policies} chính sách sân bay, ${sites} khu phòng nghỉ sân bay (${roomTypes} loại phòng), ${codes.length} hồ sơ.`);
  console.log(codes.join('\n'));
  console.log(`Thử giảm giá (hôm nay, ${todayIds.VN8801!.date}): chuyến VN8801, ${PAX[0].name}, CCCD ${PAX[0].cccd}, ${PAX[0].age} tuổi, Nam; trẻ em ${PAX[2].name}, ${PAX[2].age} tuổi, Nữ.`);
  await closeDb();
})().catch((e) => { console.error(e); process.exit(1); });
