// Danh mục khách sạn mẫu quanh các sân bay thương mại Việt Nam: mỗi doanh nghiệp có một thương hiệu và các cơ sở đánh số liên tiếp.
// Tính năng công khai (xe đưa đón, 24/24, theo giờ, gia đình) lưu bằng tag trong `amenities`, hủy miễn phí = policy FLEXIBLE: xem services/hotels/catalog.ts. Không đổi schema.
import { PERM } from '../../config/permissions';
import { hashPassword } from '../../lib/password';
import { db, json, type Db } from '../pg';
import { ensureSystemRoles } from '../../services/systemRoles';

import { AIRPORTS, type Airport } from '../../data/airports';
import { ensureHotelInventory } from './seedHotelInventory';

// Vị trí TỔNG HỢP: cách sân bay đúng `km` theo một góc cố định, không phải địa chỉ thật.
const offset = (c: Airport, km: number, deg: number) => {
  const r = (deg * Math.PI) / 180;
  return { lat: +(c.lat + (km * Math.cos(r)) / 111).toFixed(5), lng: +(c.lng + (km * Math.sin(r)) / (111 * Math.cos((c.lat * Math.PI) / 180))).toFixed(5) };
};
// 20 doanh nghiệp, mỗi doanh nghiệp 3 cơ sở. Hai doanh nghiệp cuối có thêm cơ sở ở sân bay thứ 21 và 22.
const BUSINESS_COUNT = 20;
const HOTELS_PER_BUSINESS = 3;
const RESORT = new Set(['DAD', 'CXR', 'PQC', 'VDO', 'DLI', 'VCS']); // giá cao hơn
const TYPES = ['Khách sạn', 'Khách sạn', 'Nhà nghỉ', 'Căn hộ', 'Hộp ngủ', 'Phòng theo giờ'];
const ROOM_LABEL: Record<string, string> = { 'Khách sạn': 'Phòng đôi tiêu chuẩn', 'Nhà nghỉ': 'Phòng đôi', 'Căn hộ': 'Căn hộ 1 phòng ngủ', 'Hộp ngủ': 'Hộp ngủ đôi', 'Phòng theo giờ': 'Phòng đôi theo giờ' };
const PREFIX = ['Hoa Sữa', 'Bình An', 'Thiên Long', 'Hải Âu', 'Phượng Hoàng', 'Sao Biển', 'Ngọc Trai', 'Cánh Buồm', 'An Khang', 'Thịnh Vượng', 'Đại Dương', 'Ánh Trăng', 'Gió Núi', 'Sương Sớm', 'Hương Giang', 'Lúa Chín', 'Cà Phê', 'Thông Xanh', 'Mây Ngàn', 'Suối Mơ', 'Hồng Phúc', 'Kim Long', 'Tân Hoàng', 'Phù Đổng', 'Bạch Dương', 'Trường Sơn', 'Hạc Vàng', 'Sen Việt', 'Cỏ May', 'Mặt Trời', 'Lam Sơn', 'Thanh Bình', 'Minh Châu', 'Bảo An', 'Hải Đăng', 'Cát Trắng', 'San Hô', 'Tre Việt', 'Nam Phong', 'Bắc Đẩu'];
const brandFor = (iata: string, airportIndex: number): string =>
  iata === 'HAN' ? 'Sao Mai' : iata === 'SGN' ? 'Ánh Dương' : PREFIX[airportIndex]!;

export type CatalogHotel = ReturnType<typeof buildCatalog>[number];
export function buildCatalog() {
  return AIRPORTS.slice(0, BUSINESS_COUNT).flatMap((home, idx) => {
    const brand = brandFor(home.iata, idx);
    return Array.from({ length: HOTELS_PER_BUSINESS }, (_, i) => {
      const ap = i === 2 && idx >= BUSINESS_COUNT - 2 ? AIRPORTS[BUSINESS_COUNT + idx - (BUSINESS_COUNT - 2)]! : home;
      const n = (home.iata === 'HAN' ? 3 : home.iata === 'SGN' ? 5 : 7 + idx * 11) + i;
      const type = TYPES[idx < 2 ? (n * 3) % TYPES.length : (n * 5 + idx) % TYPES.length]!;
      const name = i === 0 ? brand : `${brand} cơ sở ${i + 1}`;
      const minutes = 6 + ((n * 7) % 24);
      const km = Math.round((1 + minutes * 0.28) * 10) / 10;
      const reception24 = n % 3 !== 0;
      const shuttle = n % 4 === 0 ? 'SHUTTLE_FREE' : n % 4 === 1 ? 'SHUTTLE_PAID' : null;
      const amenities = ['HOT_WATER', 'WIFI', n % 2 ? 'LUGGAGE' : 'AIR_CON', ...(type === 'Căn hộ' ? ['KITCHENETTE'] : [])];
      if (shuttle) amenities.push(shuttle);
      if (reception24) amenities.push('24H_RECEPTION');
      if (type === 'Phòng theo giờ' || type === 'Hộp ngủ' || n % 7 === 0) amenities.push('HOURLY');
      if (n % 3 === 1) amenities.push('FAMILY_ROOM');
      const { lat, lng } = offset(ap, km, (n * 47) % 360);
      return {
        ap: ap.iata, airport: ap, businessCode: `BIZ-${home.iata}`, brand,
        code: `${ap.iata}-${String(ap === home ? i + 1 : 1).padStart(2, '0')}`, name, type, roomName: ROOM_LABEL[type]!, km, minutes, amenities,
        freeCancel: n % 2 === 0, closeExtHour: reception24 ? undefined : [22, 23, 24, 25, 26][n % 5]!, manual: n % 3 !== 1,
        rating: +(7 + ((n * 13) % 25) / 10).toFixed(1), price: Math.round(((320000 + ((n * 97) % 14) * 60000) * (RESORT.has(ap.iata) ? 1.3 : 1)) / 10000) * 10000,
        rooms: n % 11 === 0 ? 0 : 1 + (n % 4), capacity: type === 'Căn hộ' ? 4 : 2, family: n % 3 === 1, lat, lng,
      };
    });
  });
}

// Gắn theo từng mã khách sạn vì một doanh nghiệp có thể có cơ sở tại nhiều sân bay.
export async function seedBusinesses(database: Db = db): Promise<number> {
  const catalog = buildCatalog();
  const companies = new Map(catalog.map((h) => [h.businessCode, h.brand]));
  let i = 0;
  for (const [code, brand] of companies) {
    i++;
    const n = String(i).padStart(2, '0');
    const id = (await database.query<{ id: string }>(
      `INSERT INTO businesses (code, name, tax_code, representative, email, phone, status, approved_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'ACTIVE', now())
       ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, representative = EXCLUDED.representative, email = EXCLUDED.email, phone = EXCLUDED.phone, updated_at = now() RETURNING id`,
      [code, `Công ty TNHH ${brand} (mô phỏng)`, `03${n}345${String(600 + i).padStart(3, '0')}`, `Nguyễn Văn ${String.fromCharCode(64 + (i % 26 || 26))}`, `lienhe.${code.slice(4).toLowerCase()}@doanhnghiep.mo`, `+842890${String(10000 + i).slice(-5)}`],
    )).rows[0]!.id;
    for (const hotel of catalog.filter((h) => h.businessCode === code)) {
      await database.query('UPDATE hotels SET business_id = $1 WHERE code = $2 AND business_id IS DISTINCT FROM $1', [id, hotel.code]);
    }
  }
  await database.query('UPDATE accounts a SET business_id = h.business_id FROM hotels h WHERE a.hotel_id = h.id AND a.is_owner AND a.business_id IS DISTINCT FROM h.business_id');
  // Liên kết nhân viên (không phải chủ doanh nghiệp) với khách sạn của họ (migration 033 làm việc này cho dữ liệu cũ).
  await database.query(`INSERT INTO account_hotels (account_id, hotel_id, role_id) SELECT id, hotel_id, role_ids[1] FROM accounts
    WHERE type = 'HOTEL' AND business_id IS NULL AND hotel_id IS NOT NULL AND cardinality(role_ids) > 0 ON CONFLICT DO NOTHING`);
  return companies.size;
}

// Chạy lại nhiều lần an toàn (upsert theo mã khách sạn / email).
export async function seedCatalog(password: string, { withAccounts = true, database = db }: { withAccounts?: boolean; database?: Db } = {}): Promise<{ hotels: number }> {
  const catalog = buildCatalog();
  for (const h of catalog) {
    const policy = {
      cancellationTemplate: h.freeCancel ? 'FLEXIBLE' : 'NON_REFUNDABLE', cleaningBufferMin: 0, ...(h.closeExtHour !== undefined && { receptionCloseHour: h.closeExtHour }),
      checkInTime: '14:00', checkOutTime: '12:00', childPolicy: 'Trẻ dưới 6 tuổi ở chung giường với bố mẹ, miễn phí.', petsAllowed: h.type === 'Căn hộ',
    };
    const n = Number(h.code.slice(-2));
    const hotel = (await database.query<{ id: string }>(
      `INSERT INTO hotels (code, name, slug, status, location, airports, amenities, policy, approval, rating, address, description, contact)
       VALUES ($1, $2, $11, 'ACTIVE', $3::jsonb, $4::jsonb, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9::jsonb, $10, $12::jsonb)
       ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, slug = EXCLUDED.slug, location = EXCLUDED.location, airports = EXCLUDED.airports, amenities = EXCLUDED.amenities,
         policy = EXCLUDED.policy, rating = EXCLUDED.rating, address = EXCLUDED.address, description = EXCLUDED.description, contact = EXCLUDED.contact, updated_at = now() RETURNING id`,
      [h.code, h.name, json({ type: 'Point', coordinates: [h.lng, h.lat] }), json([{ iata: h.ap, km: h.km, minutes: h.minutes }]), h.amenities, json(policy),
        json({ manual: h.manual }), json({ avg: h.rating, count: 12 + (h.minutes % 30) }),
        json({ line: `${10 + n} Đường Sân Bay (mô phỏng)`, ward: `Phường ${n}`, district: `Khu vực ${h.airport.name}`, city: h.airport.city, country: 'VN' }),
        `${h.type} cách sân bay ${h.airport.name} ${h.km} km. Thông tin mô phỏng phục vụ nghiên cứu.`, h.code.toLowerCase(),
        json({ phone: `+8490${String(1000000 + h.minutes * 1000 + n).slice(-7)}`, email: `${h.code.toLowerCase()}@khachsan.mo` })],
    )).rows[0]!;
    const has = (await database.query("SELECT 1 FROM room_types WHERE hotel_id = $1 AND code = 'STD'", [hotel.id])).rowCount;
    const stdAmen = ['WIFI', 'AIR_CONDITIONER', 'SHOWER', 'TV'];
    if (!has) {
      await database.query(
        `INSERT INTO room_types (hotel_id, code, name, capacity, beds, area_m2, total_rooms, pricing, active, bed_type, description, view, amenities, smoking, max_adults, max_children)
         VALUES ($1, 'STD', $2, $3, 1, 22, $4, $5::jsonb, true, $6, $7, $8, $9, false, $3, 1)`,
        [hotel.id, h.roomName, h.capacity, h.rooms, json({ baseNightVnd: h.price }), h.capacity > 2 ? 'FAMILY' : 'DOUBLE', `${h.roomName}, đầy đủ tiện nghi cơ bản, phù hợp nghỉ ngắn gần sân bay.`, n % 2 ? 'Hướng phố' : 'Hướng sân bay', stdAmen],
      );
    }
    // Phòng theo giờ: khách sạn có tag HOURLY (và HAN-01/SGN-01 làm ví dụ) bật giờ cho loại STD; chưa cấu hình thì mới ghi (không đè cấu hình đã sửa tay).
    if (h.amenities.includes('HOURLY') || h.code === 'HAN-01' || h.code === 'SGN-01') {
      const first = h.code === 'HAN-01' ? 120_000 : Math.max(60_000, Math.round((h.price * 0.3) / 10_000) * 10_000);
      const next = h.code === 'HAN-01' ? 70_000 : Math.round((first * 0.6) / 10_000) * 10_000;
      await database.query(
        `UPDATE room_types SET pricing = pricing || jsonb_build_object('hourly', $2::jsonb) WHERE hotel_id = $1 AND code = 'STD' AND pricing->'hourly' IS NULL`,
        [hotel.id, json({ enabled: true, firstHourVnd: first, nextHourVnd: next, minHours: 1, maxHours: 8, cleaningMin: 30 })],
      );
      await database.query("UPDATE hotels SET amenities = array_append(amenities, 'HOURLY') WHERE id = $1 AND NOT 'HOURLY' = ANY(amenities)", [hotel.id]);
    }
    const hasFam = (await database.query("SELECT 1 FROM room_types WHERE hotel_id = $1 AND code = 'FAM'", [hotel.id])).rowCount;
    if (h.family && !hasFam) {
      await database.query(
        `INSERT INTO room_types (hotel_id, code, name, capacity, beds, area_m2, total_rooms, pricing, active, bed_type, family, description, view, amenities, smoking, max_adults, max_children)
         VALUES ($1, 'FAM', 'Phòng gia đình', 4, 2, 36, $2, $3::jsonb, true, 'FAMILY', true, 'Phòng rộng 2 giường, phù hợp gia đình có trẻ nhỏ.', 'Hướng phố', $4, false, 4, 2)`,
        [hotel.id, Math.max(1, h.rooms), json({ baseNightVnd: Math.round((h.price * 1.6) / 10000) * 10000 }), [...stdAmen, 'FRIDGE']],
      );
    }
    // Tầng + phòng lẻ: STD ở tầng 1 (101...), FAM ở tầng 2 (201...); số phòng = total_rooms của loại (0 phòng thì bỏ qua). Chạy lại không trùng.
    for (const [code, level, base] of [['STD', 1, 100], ['FAM', 2, 200]] as const) {
      const rt = (await database.query<{ id: string; totalRooms: number }>("SELECT id, total_rooms FROM room_types WHERE hotel_id = $1 AND code = $2", [hotel.id, code])).rows[0];
      if (!rt || rt.totalRooms < 1) continue;
      const floor = (await database.query<{ id: string }>(
        `INSERT INTO floors (hotel_id, name, level, sort_order) VALUES ($1, $2, $3, $3) ON CONFLICT (hotel_id, level) DO UPDATE SET updated_at = now() RETURNING id`, [hotel.id, `Tầng ${level}`, level])).rows[0]!;
      for (let k = 1; k <= rt.totalRooms; k++) {
        await database.query('INSERT INTO rooms (hotel_id, floor_id, room_type_id, number) VALUES ($1, $2, $3, $4) ON CONFLICT (hotel_id, number) DO NOTHING', [hotel.id, floor.id, rt.id, String(base + k)]);
      }
    }
    await ensureHotelInventory(database, h);
  }

  // Tài khoản thử theo vai trò (mật khẩu = SEED_PASSWORD): quản lý khách sạn HAN-01/SGN-01, nhân viên HAN-01 và 4 vai trò quản trị.
  if (withAccounts) {
    await ensureSystemRoles();
    const role = async (key: string) => (await database.query<{ id: string }>('SELECT id FROM roles WHERE key = $1 AND hotel_id IS NULL', [key])).rows[0]!.id;
    const pw = await hashPassword(password);
    for (const [email, code, name] of [['ql.han01@khachsan.mo', 'HAN-01', 'Quản lý Sao Mai'], ['ql.sgn01@khachsan.mo', 'SGN-01', 'Quản lý Ánh Dương'], ['ql.dad01@khachsan.mo', 'DAD-01', 'Quản lý Đà Nẵng'], ['ql.cxr01@khachsan.mo', 'CXR-01', 'Quản lý Cam Ranh'], ['ql.pqc01@khachsan.mo', 'PQC-01', 'Quản lý Phú Quốc']] as const) {
      const hotelId = (await database.query<{ id: string }>('SELECT id FROM hotels WHERE code = $1', [code])).rows[0]!.id;
      await database.query(`INSERT INTO accounts (type, email, password_hash, full_name, status, hotel_id, role_ids, is_owner) VALUES ('HOTEL', $1, $2, $3, 'ACTIVE', $4, $5::uuid[], true) ON CONFLICT (email) DO NOTHING`, [email, pw, name, hotelId, [await role('hotel_owner')]]);
    }
    const han01 = (await database.query<{ id: string }>("SELECT id FROM hotels WHERE code = 'HAN-01'")).rows[0]!.id;
    const staffRole = (await database.query<{ id: string }>(
      `INSERT INTO roles (key, name, scope, hotel_id, permissions, system) VALUES ('frontdesk', 'Nhân viên', 'HOTEL', $1, $2, true)
       ON CONFLICT (hotel_id, key) WHERE hotel_id IS NOT NULL DO UPDATE SET permissions = EXCLUDED.permissions RETURNING id`, [han01, [PERM.BOOKING_READ, PERM.BOOKING_CHECKIN, PERM.SHUTTLE_HANDLE]])).rows[0]!.id;
    await database.query(`INSERT INTO accounts (type, email, password_hash, full_name, status, hotel_id, role_ids) VALUES ('HOTEL', 'nv.han01@khachsan.mo', $1, 'Nhân viên Sao Mai', 'ACTIVE', $2, $3::uuid[]) ON CONFLICT (email) DO NOTHING`, [pw, han01, [staffRole]]);
    for (const [email, adminRole, name] of [['quantri@airrest.mo', 'SYSADMIN', 'Quản trị hệ thống'], ['vanhanh@airrest.mo', 'OPS', 'Điều phối xe'], ['hotro@airrest.mo', 'SUPPORT', 'CSKH'], ['taichinh@airrest.mo', 'FINANCE', 'Kế toán']] as const) {
      await database.query(`INSERT INTO accounts (type, email, password_hash, full_name, status, role_ids, admin_role) VALUES ('ADMIN', $1, $2, $3, 'ACTIVE', $4::uuid[], $5) ON CONFLICT (email) DO NOTHING`, [email, pw, name, [await role(adminRole)], adminRole]);
    }
  }
  return { hotels: catalog.length };
}
