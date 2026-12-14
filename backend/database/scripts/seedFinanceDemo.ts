// Seed DEMO Giai đoạn 2 (công nợ): tài khoản demo + booking đi qua API THẬT (không INSERT thẳng công nợ).
// Chạy sau seedSubsidyDemo: `npm run db:seed:finance-demo -w @airrest/backend` (đã gồm bước đó). Chỉ DB local trừ khi ALLOW_REMOTE_SEED=1.
// Mật khẩu demo lấy từ DEMO_PASSWORD (mặc định bên dưới) — chỉ dùng cho môi trường demo/local, đổi khi cần.
// Cần SEPAY_MODE=mock (script npm đã đặt): thanh toán online chỉ giả lập, KHÔNG gọi cổng thật.
import request from 'supertest';
import { createApp } from '../../api/app';
import { env } from '../../config/env';
import { signAccountToken } from '../../lib/jwt';
import { hashPassword } from '../../lib/password';
import { syncBookingDebts } from '../../services/finance/bookingDebts';
import { ensureSystemRoles } from '../../services/systemRoles';
import { closeDb, connectDb, db, json } from '../pg';

const DEMO_PASSWORD = process.env.DEMO_PASSWORD ?? 'Demo@2026!';
const DAY = 86400_000;

(async () => {
  const local = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(env.DATABASE_URL);
  if (!local && process.env.ALLOW_REMOTE_SEED !== '1') { console.error('Từ chối: DATABASE_URL không phải DB local (đặt ALLOW_REMOTE_SEED=1 nếu chắc chắn).'); process.exit(1); }
  if (env.SEPAY_MODE !== 'mock') { console.error('Từ chối: cần SEPAY_MODE=mock để không gọi cổng thanh toán thật.'); process.exit(1); }
  await connectDb();
  await ensureSystemRoles();

  const hotel = (await db.query<{ id: string }>("SELECT id FROM hotels WHERE code = 'DEMO-SUB'")).rows[0];
  const payer = (await db.query<{ id: string }>("SELECT id FROM payers WHERE code = 'DEMO-VJ'")).rows[0];
  const station = (await db.query<{ id: string }>("SELECT s.id FROM payer_stations s JOIN payers p ON p.id = s.payer_id WHERE p.code = 'DEMO-VJ' AND s.airport_iata = 'HAN'")).rows[0];
  if (!hotel || !payer || !station) { console.error('Thiếu dữ liệu nền: chạy `npm run db:seed:subsidy-demo` trước.'); process.exit(1); }
  const roleId = async (key: string) => (await db.query<{ id: string }>('SELECT id FROM roles WHERE key = $1 AND hotel_id IS NULL', [key])).rows[0]!.id;
  const pw = await hashPassword(DEMO_PASSWORD);

  // ---- Tài khoản demo ----
  const accounts: string[][] = [];
  const upsert = async (type: string, email: string, name: string, cols: { hotel_id?: string; role?: string; admin_role?: string; payer_id?: string; payer_station_id?: string | null }, label: string) => {
    await db.query(
      `INSERT INTO accounts (type, email, password_hash, full_name, status, hotel_id, role_ids, admin_role, payer_id, payer_station_id)
       VALUES ($1,$2,$3,$4,'ACTIVE',$5,$6::uuid[],$7,$8,$9) ON CONFLICT (email) DO UPDATE SET role_ids = EXCLUDED.role_ids, password_hash = EXCLUDED.password_hash, status = 'ACTIVE'`,
      [type, email, pw, name, cols.hotel_id ?? null, cols.role ? [cols.role] : [], cols.admin_role ?? null, cols.payer_id ?? null, cols.payer_station_id ?? null]);
    accounts.push([type, email, label]);
  };
  await upsert('ADMIN', 'finance.admin@demo.airrest.vn', 'Kế toán Admin (demo)', { role: await roleId('FINANCE'), admin_role: 'FINANCE' }, 'AIRREST Admin — công nợ, duyệt thu tiền trực tiếp, chi trả');
  await upsert('ADMIN', 'sysadmin@demo.airrest.vn', 'Quản trị hệ thống (demo)', { role: await roleId('SYSADMIN'), admin_role: 'SYSADMIN' }, 'AIRREST Admin — đủ quyền (chính sách ưu đãi, đơn vị chi trả)');
  await upsert('HOTEL', 'finance.hotel@demo.airrest.vn', 'Chủ KS Demo Ưu đãi', { hotel_id: hotel.id, role: await roleId('hotel_owner') }, 'Khách sạn DEMO-SUB — chủ (công nợ AIRREST phải trả, ghi nhận thu trực tiếp)');
  await upsert('HOTEL', 'letan.demo@demo.airrest.vn', 'Lễ tân KS Demo', { hotel_id: hotel.id, role: await roleId('hotel_receptionist') }, 'Khách sạn DEMO-SUB — lễ tân (check-in/out, ghi nhận thu trực tiếp)');
  await upsert('PAYER', 'payer.policy@demo.airrest.vn', 'Quản lý chính sách DEMO-VJ', { payer_id: payer.id, role: await roleId('payer_policy_manager') }, 'Đơn vị chi trả DEMO-VJ cấp đơn vị — quản lý chính sách ưu đãi + xem công nợ subsidy');
  await upsert('PAYER', 'payer.han@demo.airrest.vn', 'Trạm Nội Bài DEMO-VJ', { payer_id: payer.id, payer_station_id: station.id, role: await roleId('payer_policy_manager') }, 'Đơn vị chi trả DEMO-VJ khóa trạm HAN (Nội Bài)');

  // ---- Hành khách mới cho dữ liệu công nợ (chuyến VJ710; tách khỏi người dùng để test tay ở VJ701) ----
  const sched = new Date(Date.now() + H(1));
  const f = (await db.query<{ id: string; d: string }>(
    `INSERT INTO flights (code, airline, origin, dest, sched_dep, new_dep, status, cause, distance_km, simulated) VALUES ('VJ710','Vietjet Air','HAN','SGN',$1,$2,'DELAYED','AIRLINE',1100,true)
     ON CONFLICT (code, flight_date) DO UPDATE SET status='DELAYED', new_dep = EXCLUDED.new_dep, updated_at = now() RETURNING id, to_char(flight_date,'YYYY-MM-DD') AS d`, [sched, new Date(sched.getTime() + H(5))])).rows[0]!;
  type P = { type: 'ADULT' | 'CHILD'; fullName: string; citizenId?: string; flightCode?: string; age: number; gender: 'MALE' | 'FEMALE' };
  let n = 0;
  const person = async (name: string, age: number, gender: 'MALE' | 'FEMALE', child = false): Promise<P> => {
    n += 1;
    const cccd = `079091${String(n).padStart(6, '0')}`;
    await db.query(
      `INSERT INTO delay_flight_pax (payer_id, station_id, flight_id, pnr, full_name, age, category, gender, citizen_id, simulated) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,true) ON CONFLICT (flight_id, pnr, lower(full_name)) DO NOTHING`,
      [payer.id, station.id, f.id, `FD${String(n).padStart(4, '0')}`, name, age, child ? 'CHILD' : 'ADULT', gender, child ? null : cccd]);
    return child ? { type: 'CHILD', fullName: name, age, gender } : { type: 'ADULT', fullName: name, citizenId: cccd, flightCode: 'VJ710', age, gender };
  };
  const rt = async (code: string) => (await db.query<{ id: string }>('SELECT id FROM room_types WHERE hotel_id = $1 AND code = $2', [hotel.id, code])).rows[0]!.id;
  await db.query("INSERT INTO room_types (hotel_id, code, name, capacity, total_rooms, pricing, active) SELECT $1,'D400','Phòng Demo 400K (không ưu đãi)',2,5,$2::jsonb,true WHERE NOT EXISTS (SELECT 1 FROM room_types WHERE hotel_id = $1 AND code = 'D400')", [hotel.id, json({ baseNightVnd: 400_000 })]);

  const app = createApp();
  // Idempotent: booking demo đã tạo (theo tên khách demo) thì dùng lại, không tạo mới (payload có giờ nên Idempotency-Key không đủ).
  const book = async (key: string, o: { rooms: Array<{ roomTypeId: string; qty: number }>; pay: 'AT_HOTEL' | 'SEPAY'; people?: P[]; guests?: number; children?: number; nights?: number; name: string }) => {
    const existing = (await db.query<{ id: string; code: string }>("SELECT id, code FROM bookings WHERE hotel_id = $1 AND guest->>'fullName' = $2 ORDER BY created_at LIMIT 1", [hotel.id, o.name])).rows[0];
    if (existing) return existing;
    const res = await request(app).post('/api/v1/bookings').set('Idempotency-Key', `seed-fd-${key}`).send({
      hotelId: hotel.id, rooms: o.rooms.map((r) => ({ ...r, kind: 'NIGHT' })), guests: o.guests ?? 1, children: o.children ?? 0, paymentMethod: o.pay,
      from: new Date(Date.now() + 5 * DAY).toISOString(), to: new Date(Date.now() + (5 + (o.nights ?? 1)) * DAY).toISOString(), guest: { fullName: o.name, phone: '0912000111' },
      ...(o.people && { benefit: { flightCode: 'VJ710', flightDate: f.d, passengers: o.people } }),
    });
    if (res.status !== 201) throw new Error(`seed booking ${key}: ${res.status} ${JSON.stringify(res.body)}`);
    const code = res.body.booking.code as string;
    const id = (await db.query<{ id: string }>('SELECT id FROM bookings WHERE code = $1', [code])).rows[0]!.id;
    return { code, id };
  };
  const pay = async (code: string) => {
    const p = (await db.query<{ txnRef: string }>('SELECT p.txn_ref FROM payments p JOIN bookings b ON b.id = p.booking_id WHERE b.code = $1 ORDER BY p.created_at DESC LIMIT 1', [code])).rows[0];
    if (p) await request(app).post('/api/v1/payments/sepay/dev-simulate').send({ orderId: p.txnRef });
  };
  const setStatus = async (id: string, status: string) => { await db.query('UPDATE bookings SET status = $2 WHERE id = $1', [id, status]); await syncBookingDebts(id); };
  const staff = (await db.query<{ id: string }>("SELECT id FROM accounts WHERE email = 'letan.demo@demo.airrest.vn'")).rows[0]!;
  const admin = (await db.query<{ id: string }>("SELECT id FROM accounts WHERE email = 'finance.admin@demo.airrest.vn'")).rows[0]!;
  const H1 = { Authorization: `Bearer ${signAccountToken({ sub: staff.id, accountType: 'HOTEL' })}` };
  const A1 = { Authorization: `Bearer ${signAccountToken({ sub: admin.id, accountType: 'ADMIN' })}` };
  const lines: string[] = [];
  const log = (label: string, b: { code: string }) => lines.push(`  ${b.code}  ${label}`);

  const r500 = await rt('D500'), r200 = await rt('D200'), r300 = await rt('D300'), r400 = await rt('D400');

  // D1 — kịch bản A online: khách trả 201k cho AIRREST, đã trả phòng => ghi nhận chính thức, nguồn tiền mới đủ 201k/500k
  const d1 = await book('1', { rooms: [{ roomTypeId: r500, qty: 1 }], pay: 'SEPAY', people: [await person('Demo Online A', 30, 'MALE')], name: 'Demo Online A' });
  await pay(d1.code); await setStatus(d1.id, 'CHECKED_OUT'); log('Kịch bản A online: phòng 500k, subsidy 299k, khách trả 201k (đã trả phòng → công nợ chính thức)', d1);
  // D2 — kịch bản B: khách trả 0đ
  const d2 = await book('2', { rooms: [{ roomTypeId: r200, qty: 1 }], pay: 'SEPAY', people: [await person('Demo Online B', 27, 'FEMALE')], name: 'Demo Online B' });
  await setStatus(d2.id, 'CHECKED_OUT'); log('Kịch bản B: phòng 200k, subsidy thực tế 200k, khách trả 0đ (không phát sinh thanh toán)', d2);
  // D3 — trực tiếp tại KS, đơn còn dự kiến; KS báo thu 100k (từng phần), admin đã xác minh
  const d3 = await book('3', { rooms: [{ roomTypeId: r500, qty: 1 }], pay: 'AT_HOTEL', people: [await person('Demo Trực Tiếp C', 41, 'MALE')], name: 'Demo Trực Tiếp C' });
  const c3 = await request(app).post('/api/v1/hotel/finance/direct-collections').set(H1).set('Idempotency-Key', 'seed-fd-dc-3').send({ bookingId: d3.id, amountVnd: 100_000, reference: 'PHIEU-DEMO-3', note: 'Khách trả trước 100.000đ' });
  if (c3.status === 201) await request(app).post(`/api/v1/admin/finance/direct-collections/${c3.body.id}/verify`).set(A1).set('Idempotency-Key', 'seed-fd-dc-3v').send({});
  log('Trực tiếp tại KS: khách trả 100k/201k (đã xác minh) — 101k còn lại là của khách, AIRREST vẫn chỉ nợ KS 299k', d3);
  // D4 — trực tiếp, đã trả phòng, KS báo thu đủ 201k nhưng CHƯA xác minh (cho màn duyệt)
  const d4 = await book('4', { rooms: [{ roomTypeId: r500, qty: 1 }], pay: 'AT_HOTEL', people: [await person('Demo Trực Tiếp D', 38, 'FEMALE')], name: 'Demo Trực Tiếp D' });
  await setStatus(d4.id, 'CHECKED_OUT');
  await request(app).post('/api/v1/hotel/finance/direct-collections').set(H1).set('Idempotency-Key', 'seed-fd-dc-4').send({ bookingId: d4.id, amountVnd: 201_000, reference: 'PHIEU-DEMO-4' });
  log('Trực tiếp tại KS: đã trả phòng, KS báo thu đủ 201k — CHỜ admin xác minh', d4);
  // D5 — online không subsidy: AIRREST giữ đủ 400k => đủ điều kiện chi trả
  const d5 = await book('5', { rooms: [{ roomTypeId: r400, qty: 1 }], pay: 'SEPAY', name: 'Demo Online Không Ưu Đãi' });
  await pay(d5.code); await setStatus(d5.id, 'CHECKED_OUT'); log('Online không ưu đãi 400k: nguồn tiền đủ → ĐỦ ĐIỀU KIỆN CHI TRẢ 400k', d5);
  // D6 — hủy trước khi ghi nhận: nhả ưu đãi, hủy công nợ dự kiến
  const d6 = await book('6', { rooms: [{ roomTypeId: r500, qty: 1 }], pay: 'AT_HOTEL', people: [await person('Demo Hủy Đơn', 33, 'MALE')], name: 'Demo Hủy Đơn' });
  await setStatus(d6.id, 'CANCELLED'); log('Hủy trước check-in: ưu đãi được nhả, công nợ dự kiến chuyển ĐÃ HỦY', d6);
  // D7 — gia đình: 2 người lớn + 1 trẻ em, 2 phòng, 2 đêm
  const fam = [await person('Demo Gia Đình Bố', 40, 'MALE'), await person('Demo Gia Đình Mẹ', 38, 'FEMALE'), await person('Demo Gia Đình Bé', 7, 'FEMALE', true)];
  const d7 = await book('7', { rooms: [{ roomTypeId: r300, qty: 2 }], pay: 'AT_HOTEL', people: fam, guests: 3, children: 1, nights: 2, name: 'Demo Gia Đình' });
  log('Gia đình 2 người lớn + 1 trẻ em, 2 phòng × 2 đêm: ưu đãi 299k+299k+150k=748k phân bổ theo phòng/đêm', d7);

  console.log(`Seed công nợ demo xong. Mật khẩu tài khoản demo: ${DEMO_PASSWORD}\n\nTài khoản demo:\n${accounts.map((a) => `  [${a[0]}] ${a[1]} — ${a[2]}`).join('\n')}\n\nBooking demo (khách sạn DEMO-SUB, chuyến VJ710 ${f.d}):\n${lines.join('\n')}`);
  await closeDb();
})().catch((e) => { console.error(e); process.exit(1); });

function H(n: number) { return n * 3600_000; }
