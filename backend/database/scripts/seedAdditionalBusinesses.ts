import { HOTEL_OWNER_ROLE } from '../../config/roles';
import { env } from '../../config/env';
import { AIRPORTS, type Airport } from '../../data/airports';
import { hashPassword } from '../../lib/password';
import { ensureSystemRoles } from '../../services/systemRoles';
import { closeDb, connectDb, db, json, withTransaction } from '../pg';
import { runMigrations } from '../migrate';
import { ensureHotelInventory } from './seedHotelInventory';
import type { CatalogHotel } from './seedCatalog';

// Doanh nghiệp bổ sung và 3 khách sạn demo cho mỗi doanh nghiệp.
// Chạy lại an toàn: upsert theo mã doanh nghiệp/khách sạn và chỉ bổ sung inventory/ảnh còn thiếu.
const EXTRA_BUSINESSES = [
  'Hồng Phúc', 'Kim Long', 'Tân Hoàng', 'Phù Đổng', 'Bạch Dương',
  'Trường Sơn', 'Hạc Vàng', 'Sen Việt', 'Cỏ May', 'Mặt Trời',
  'Lam Sơn', 'Thanh Bình', 'Minh Châu', 'Bảo An', 'Hải Đăng',
  'Cát Trắng', 'San Hô', 'Tre Việt', 'Nam Phong', 'Bắc Đẩu',
] as const;

const HOTELS_PER_BUSINESS = 3;
const EXTRA_HOTEL_PREFIX = 'DEMO-HOTEL-';

const offset = (airport: Airport, km: number, deg: number) => {
  const r = (deg * Math.PI) / 180;
  return {
    lat: +(airport.lat + (km * Math.cos(r)) / 111).toFixed(5),
    lng: +(airport.lng + (km * Math.sin(r)) / (111 * Math.cos((airport.lat * Math.PI) / 180))).toFixed(5),
  };
};

async function main() {
  await connectDb();
  try {
    await runMigrations();
    await ensureSystemRoles();
    const role = (await db.query<{ id: string }>(
      "SELECT id FROM roles WHERE key = $1 AND scope = 'SYSTEM' AND hotel_id IS NULL",
      [HOTEL_OWNER_ROLE.key],
    )).rows[0];
    if (!role) throw new Error('Thiếu vai trò hotel_owner');
    const passwordHash = await hashPassword(env.SEED_PASSWORD);

    const result = await withTransaction(async (tx) => {
      let seeded = 0;
      let hotelsSeeded = 0;
      const sourceImages = (await tx.query<{ images: string[] }>(
        `SELECT images
         FROM hotels
         WHERE code NOT LIKE $1
           AND jsonb_array_length(images) > 0
         ORDER BY code`,
        [`${EXTRA_HOTEL_PREFIX}%`],
      )).rows.map((row) => row.images);
      for (let i = 0; i < EXTRA_BUSINESSES.length; i++) {
        const n = String(i + 1).padStart(2, '0');
        const brand = EXTRA_BUSINESSES[i]!;
        const code = `DEMO-BIZ-${n}`;
        const email = `owner.${n}@doanhnghiep.mo`;
        const phone = `+84918${String(100000 + i).slice(-6)}`;
        const taxCode = `0999${String(100000 + i)}`;
        const representative = `Đại diện ${brand}`;
        const business = (await tx.query<{ id: string }>(
          `INSERT INTO businesses (code, name, tax_code, representative, email, phone, status, approved_at)
           VALUES ($1,$2,$3,$4,$5,$6,'ACTIVE',now())
           ON CONFLICT (code) DO UPDATE SET
             name = EXCLUDED.name,
             tax_code = EXCLUDED.tax_code,
             representative = EXCLUDED.representative,
             email = EXCLUDED.email,
             phone = EXCLUDED.phone,
             status = 'ACTIVE',
             approved_at = COALESCE(businesses.approved_at, now()),
             updated_at = now()
           RETURNING id`,
          [code, `Công ty TNHH ${brand} (mô phỏng)`, taxCode, representative, email, phone],
        )).rows[0]!;

        await tx.query(
          `INSERT INTO accounts (id, type, email, password_hash, full_name, status, role_ids, is_owner, business_id, phone)
           VALUES ($1,'HOTEL',$2,$3,$4,'ACTIVE',$5::uuid[],true,$1,$6)
           ON CONFLICT (email) DO UPDATE SET
             full_name = EXCLUDED.full_name,
             status = 'ACTIVE',
             role_ids = EXCLUDED.role_ids,
             is_owner = true,
             business_id = EXCLUDED.business_id,
             phone = EXCLUDED.phone,
             updated_at = now()`,
          [business.id, email, passwordHash, representative, [role.id], phone],
        );

        const airport = AIRPORTS[i % Math.min(20, AIRPORTS.length)]!;
        for (let hotelIndex = 0; hotelIndex < HOTELS_PER_BUSINESS; hotelIndex++) {
          const hotelNo = String(hotelIndex + 1).padStart(2, '0');
          const hotelCode = `${EXTRA_HOTEL_PREFIX}${n}-${hotelNo}`;
          const hotelName = hotelIndex === 0 ? `${brand} Airport Hotel` : `${brand} Airport Hotel cơ sở ${hotelIndex + 1}`;
          const km = +(2.2 + hotelIndex * 1.8 + (i % 4) * 0.35).toFixed(1);
          const minutes = 7 + hotelIndex * 6 + (i % 5);
          const { lat, lng } = offset(airport, km, (i * 53 + hotelIndex * 71) % 360);
          const amenities = [
            'HOT_WATER',
            'WIFI',
            'AIR_CON',
            'LUGGAGE',
            ...(hotelIndex === 0 ? ['SHUTTLE_FREE'] : hotelIndex === 1 ? ['SHUTTLE_PAID'] : []),
            ...((i + hotelIndex) % 2 === 0 ? ['24H_RECEPTION'] : []),
            ...((i + hotelIndex) % 3 === 0 ? ['HOURLY'] : []),
          ];
          const price = 420_000 + ((i * 3 + hotelIndex) % 10) * 70_000;
          const images = sourceImages.length ? sourceImages[(i * HOTELS_PER_BUSINESS + hotelIndex) % sourceImages.length]! : [];
          const policy = {
            cancellationTemplate: (i + hotelIndex) % 2 === 0 ? 'FLEXIBLE' : 'STANDARD',
            cleaningBufferMin: 30,
            checkInTime: '14:00',
            checkOutTime: '12:00',
            childPolicy: 'Trẻ dưới 6 tuổi ở chung giường với bố mẹ, miễn phí.',
            petsAllowed: false,
          };

          const hotel = (await tx.query<{ id: string }>(
            `INSERT INTO hotels
               (code, name, slug, status, location, airports, amenities, policy, approval, rating, address, description, contact, business_id, images)
             VALUES
               ($1,$2,$3,'ACTIVE',$4::jsonb,$5::jsonb,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb,$11,$12::jsonb,$13,$14::jsonb)
             ON CONFLICT (code) DO UPDATE SET
               name = EXCLUDED.name,
               slug = EXCLUDED.slug,
               status = 'ACTIVE',
               location = EXCLUDED.location,
               airports = EXCLUDED.airports,
               amenities = EXCLUDED.amenities,
               policy = EXCLUDED.policy,
               approval = EXCLUDED.approval,
               rating = EXCLUDED.rating,
               address = EXCLUDED.address,
               description = EXCLUDED.description,
               contact = EXCLUDED.contact,
               business_id = EXCLUDED.business_id,
               images = CASE WHEN jsonb_array_length(hotels.images) = 0 THEN EXCLUDED.images ELSE hotels.images END,
               updated_at = now()
             RETURNING id`,
            [
              hotelCode,
              hotelName,
              hotelCode.toLowerCase(),
              json({ type: 'Point', coordinates: [lng, lat] }),
              json([{ iata: airport.iata, km, minutes }]),
              amenities,
              json(policy),
              json({ manual: true }),
              json({ avg: +(7.4 + ((i + hotelIndex) % 18) / 10).toFixed(1), count: 18 + i * 2 + hotelIndex }),
              json({
                line: `${120 + i * 3 + hotelIndex} Đường Sân Bay (mô phỏng)`,
                ward: `Phường demo ${hotelIndex + 1}`,
                district: `Khu vực ${airport.name}`,
                city: airport.city,
                country: 'VN',
              }),
              `Khách sạn mô phỏng thuộc Công ty TNHH ${brand}, cách sân bay ${airport.name} ${km} km.`,
              json({
                phone: `+8492${String(1000000 + i * 100 + hotelIndex).slice(-7)}`,
                email: `hotel.${n}.${hotelNo}@khachsan.mo`,
              }),
              business.id,
              json(images),
            ],
          )).rows[0]!;

          await ensureHotelInventory(tx, { code: hotelCode, price, amenities } as CatalogHotel);
          if (images.length) {
            const roomImages = images.slice(0, 2);
            await tx.query(
              `UPDATE room_types
               SET images = $2::jsonb, updated_at = now()
               WHERE hotel_id = $1 AND jsonb_array_length(images) = 0`,
              [hotel.id, json(roomImages)],
            );
            await tx.query(
              `UPDATE rooms
               SET images = $2::jsonb, updated_at = now()
               WHERE hotel_id = $1 AND jsonb_array_length(images) = 0`,
              [hotel.id, json(roomImages)],
            );
          }
          hotelsSeeded++;
        }
        seeded++;
      }

      const counts = (await tx.query<{ total: number; extra: number; hotels: number; extraHotels: number }>(
        `SELECT count(*)::int AS total,
                count(*) FILTER (WHERE code LIKE 'DEMO-BIZ-%')::int AS extra,
                (SELECT count(*)::int FROM hotels) AS hotels,
                (SELECT count(*)::int FROM hotels WHERE code LIKE '${EXTRA_HOTEL_PREFIX}%') AS extra_hotels
         FROM businesses`,
      )).rows[0]!;
      return { seeded, hotelsSeeded, ...counts };
    });
    console.log(JSON.stringify(result));
  } finally {
    await closeDb();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
