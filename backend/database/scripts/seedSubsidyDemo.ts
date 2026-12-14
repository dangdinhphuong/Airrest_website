// Seed DEMO Giai đoạn 1 (ưu đãi sân bay + booking). Idempotent, chỉ chạy trên DB local trừ khi đặt ALLOW_REMOTE_SEED=1.
// Chạy: npm run db:seed:subsidy-demo -w @airrest/backend   (cần DB đã migrate; dùng `npm run dev:db` để có Postgres nhúng local)
// Dữ liệu là GIẢ LẬP (đơn vị DEMO-VJ, chuyến VJ70x, hành khách DEMO): không dùng cho tiền/dữ liệu thật.
import { env } from '../../config/env';
import { runMigrations } from '../migrate';
import { closeDb, connectDb, db, json, withTransaction } from '../pg';

const local = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(env.DATABASE_URL);
if (!local && process.env.ALLOW_REMOTE_SEED !== '1') {
  console.error('Từ chối: DATABASE_URL không phải DB local. Đặt ALLOW_REMOTE_SEED=1 nếu CHẮC CHẮN muốn ghi dữ liệu demo vào DB này.');
  process.exit(1);
}

const H = 3600_000;
type Pax = { name: string; age: number; gender: 'MALE' | 'FEMALE'; cccd?: string; note: string };
const FLIGHTS: Array<{ code: string; dest: string; km: number; status: 'DELAYED' | 'CANCELLED' | 'ONTIME'; delayH?: number; label: string; pax: Pax[] }> = [
  {
    code: 'VJ701', dest: 'SGN', km: 1100, status: 'DELAYED', delayH: 5, label: 'Delay 5 giờ, 1.100 km (đủ điều kiện)',
    pax: [
      { name: 'Nguyễn Minh Anh', age: 30, gender: 'MALE', cccd: '079090000001', note: 'Kịch bản A: đặt phòng 500.000đ' },
      { name: 'Lê Thu Hà', age: 27, gender: 'FEMALE', cccd: '079090000002', note: 'Kịch bản B: đặt phòng 200.000đ' },
      { name: 'Trần Quốc Bảo', age: 38, gender: 'MALE', cccd: '079090000003', note: 'Gia đình: người lớn 1' },
      { name: 'Phạm Thị Lan', age: 36, gender: 'FEMALE', cccd: '079090000004', note: 'Gia đình: người lớn 2' },
      { name: 'Trần Gia Hân', age: 7, gender: 'FEMALE', note: 'Gia đình: trẻ em (nhiều phòng/đêm)' },
      { name: 'Hoàng Văn Nam', age: 45, gender: 'MALE', cccd: '079090000005', note: 'Thử nhập SAI thông tin (đổi CCCD/tuổi)' },
      { name: 'Đỗ Thị Oanh', age: 52, gender: 'FEMALE', cccd: '079090000006', note: 'Dự phòng' },
      { name: 'Bùi Quang Huy', age: 34, gender: 'MALE', cccd: '079090000007', note: 'Dự phòng' },
      { name: 'Vũ Ngọc Diệp', age: 29, gender: 'FEMALE', cccd: '079090000008', note: 'Dự phòng' },
    ],
  },
  {
    code: 'VJ702', dest: 'DAD', km: 760, status: 'CANCELLED', label: 'Chuyến HỦY (đủ điều kiện)',
    pax: [
      { name: 'Đặng Thị Mai', age: 33, gender: 'FEMALE', cccd: '079090000011', note: 'Chuyến hủy: người lớn' },
      { name: 'Vũ Đức Long', age: 41, gender: 'MALE', cccd: '079090000012', note: 'Chuyến hủy: người lớn' },
      { name: 'Vũ Minh Khang', age: 5, gender: 'MALE', note: 'Chuyến hủy: trẻ em' },
    ],
  },
  { code: 'VJ703', dest: 'SGN', km: 1100, status: 'ONTIME', label: 'Đúng giờ (không đủ điều kiện)', pax: [{ name: 'Ngô Văn Kiên', age: 40, gender: 'MALE', cccd: '079090000021', note: 'Không có ưu đãi' }] },
  { code: 'VJ704', dest: 'SGN', km: 1100, status: 'DELAYED', delayH: 1, label: 'Delay 1 giờ (dưới ngưỡng 120 phút)', pax: [{ name: 'Lý Thị Nga', age: 31, gender: 'FEMALE', cccd: '079090000031', note: 'Dưới ngưỡng' }] },
];

(async () => {
  await connectDb();
  await runMigrations();

  let entity = (await db.query<{ id: string }>('SELECT id FROM finance_legal_entities ORDER BY created_at, id LIMIT 1')).rows[0];
  if (!entity) entity = (await db.query<{ id: string }>("INSERT INTO finance_legal_entities (entity_ref, display_name) VALUES ('AIRREST-DEMO','AIRREST (demo)') RETURNING id")).rows[0]!;

  const payerId = (await db.query<{ id: string }>(
    `INSERT INTO payers (code, name, kind) VALUES ('DEMO-VJ','Vietjet Air (demo)','AIRLINE') ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name RETURNING id`)).rows[0]!.id;
  const stationId = (await db.query<{ id: string }>(
    `INSERT INTO payer_stations (payer_id, airport_iata, name) VALUES ($1,'HAN','Nội Bài (demo)') ON CONFLICT (payer_id, airport_iata) DO UPDATE SET name = EXCLUDED.name RETURNING id`, [payerId])).rows[0]!.id;

  // Khách sạn demo + 3 loại phòng giá 500.000 / 200.000 / 300.000 (khớp kịch bản A, B và nhiều phòng).
  await db.query(
    `INSERT INTO hotels (code, name, slug, status, location, airports, amenities, policy, approval, rating, address, description, contact)
     VALUES ('DEMO-SUB','Khách sạn Demo Ưu đãi','demo-sub','ACTIVE',$1::jsonb,$2::jsonb,$3,$4::jsonb,'{"manual":false}','{"avg":4.5,"count":10}',$5::jsonb,$6,$7::jsonb)
     ON CONFLICT (code) DO NOTHING`,
    [json({ type: 'Point', coordinates: [105.8, 21.2] }), json([{ iata: 'HAN', km: 6, minutes: 14 }]), ['WIFI', '24H_RECEPTION'],
      json({ cancellationTemplate: 'FLEXIBLE', cleaningBufferMin: 0, checkInTime: '14:00', checkOutTime: '12:00' }),
      json({ line: '1 Đường Sân Bay', ward: 'Phú Minh', district: 'Sóc Sơn', city: 'Hà Nội', country: 'VN' }), 'Khách sạn dữ liệu demo cho ưu đãi sân bay (không phải dữ liệu thật).', json({ phone: '+84901000099', email: 'demo-sub@example.test' })]);
  const hotelId = (await db.query<{ id: string }>("SELECT id FROM hotels WHERE code = 'DEMO-SUB'")).rows[0]!.id;
  for (const [code, name, price, rooms] of [['D500', 'Phòng Demo 500K', 500_000, 5], ['D200', 'Phòng Demo 200K', 200_000, 5], ['D300', 'Phòng Demo 300K', 300_000, 5]] as const) {
    if (!(await db.query('SELECT 1 FROM room_types WHERE hotel_id = $1 AND code = $2', [hotelId, code])).rowCount) {
      await db.query('INSERT INTO room_types (hotel_id, code, name, capacity, total_rooms, pricing, active) VALUES ($1,$2,$3,2,$4,$5::jsonb,true)', [hotelId, code, name, rooms, json({ baseNightVnd: price })]);
    }
  }

  // Chính sách ưu đãi demo cho sân bay HAN: delay >= 120 phút (hoặc hủy) -> 299.000đ/người lớn, 150.000đ/trẻ em; ngân sách demo 20.000.000đ.
  const rules = { tiers: [{ minDelayMinutes: 120, minDistanceKm: 0, adultVnd: 299_000, childVnd: 150_000 }], allowCancelled: true, bookingCapVnd: null, budgetVnd: 20_000_000, waiveServiceFee: true };
  await withTransaction(async (tx) => {
    await tx.query("SELECT set_config('app.finance_legal_entity_id', $1, true)", [entity!.id]);
    const has = (await tx.query("SELECT 1 FROM finance_airport_subsidy_policy_versions WHERE legal_entity_id=$1 AND airport_code='HAN' AND policy_code='DEMO_SUBSIDY' AND status='ACTIVE'", [entity!.id])).rowCount;
    if (!has) {
      const v = Number((await tx.query<{ v: number }>("SELECT COALESCE(MAX(version_no),0)+1 AS v FROM finance_airport_subsidy_policy_versions WHERE legal_entity_id=$1 AND airport_code='HAN' AND policy_code='DEMO_SUBSIDY'", [entity!.id])).rows[0]!.v);
      await tx.query(
        `INSERT INTO finance_airport_subsidy_policy_versions (legal_entity_id, airport_code, policy_code, version_no, status, effective_from, award_rules, provenance, created_by_actor_ref)
         VALUES ($1,'HAN','DEMO_SUBSIDY',$2,'ACTIVE', now() - interval '1 day', $3::jsonb, $4::jsonb, 'seed:subsidy-demo')`, [entity!.id, v, json(rules), json({ synthetic: true })]);
    }
  });

  // Chuyến + manifest hành khách (dữ liệu "của sân bay" để đối chiếu). Giờ bay tính theo hiện tại để chuyến luôn ở trạng thái delay/hủy khi demo.
  const lines: string[] = [];
  for (const f of FLIGHTS) {
    const sched = new Date(Date.now() + 1 * H);
    const newDep = f.status === 'DELAYED' ? new Date(sched.getTime() + (f.delayH ?? 0) * H) : null;
    const flight = (await db.query<{ id: string; d: string }>(
      `INSERT INTO flights (code, airline, origin, dest, sched_dep, new_dep, status, cause, cancelled_at, distance_km, simulated)
       VALUES ($1,'Vietjet Air','HAN',$2,$3,$4,$5,'AIRLINE',$6,$7,true)
       ON CONFLICT (code, flight_date) DO UPDATE SET status = EXCLUDED.status, new_dep = EXCLUDED.new_dep, cancelled_at = EXCLUDED.cancelled_at, distance_km = EXCLUDED.distance_km, updated_at = now()
       RETURNING id, to_char(flight_date,'YYYY-MM-DD') AS d`,
      [f.code, f.dest, sched, newDep, f.status, f.status === 'CANCELLED' ? new Date() : null, f.km])).rows[0]!;
    lines.push(`\n${f.code} ${flight.d} HAN→${f.dest} — ${f.label}`);
    let n = 0;
    for (const p of f.pax) {
      n += 1;
      const category = p.age >= 12 ? 'ADULT' : p.age >= 2 ? 'CHILD' : 'INFANT';
      await db.query(
        `INSERT INTO delay_flight_pax (payer_id, station_id, flight_id, pnr, full_name, age, category, gender, citizen_id, simulated)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,true) ON CONFLICT (flight_id, pnr, lower(full_name)) DO NOTHING`,
        [payerId, stationId, flight.id, `${f.code.slice(2)}D${String(n).padStart(2, '0')}`, p.name, p.age, category, p.gender, p.cccd ?? null]);
      lines.push(`   - ${p.name} | ${category === 'ADULT' ? `CCCD ${p.cccd} | ` : ''}${p.age} tuổi | ${p.gender} | ${p.note}`);
    }
  }
  console.log(`Seed demo ưu đãi sân bay xong.\nKhách sạn: DEMO-SUB (Phòng Demo 500K / 200K / 300K).\nChính sách: HAN DEMO_SUBSIDY — người lớn 299.000đ, trẻ em 150.000đ, delay >= 120 phút hoặc chuyến hủy, ngân sách 20.000.000đ.\nMỗi hành khách chỉ hưởng ưu đãi một lần (đơn còn hiệu lực); đơn bị hủy/hết hạn sẽ nhả lại ưu đãi.${lines.join('\n')}`);
  await closeDb();
})().catch((e) => { console.error(e); process.exit(1); });
