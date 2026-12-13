import { env } from '../../config/env';
import { AIRPORTS } from '../../data/airports';
import { closeDb, connectDb, withTransaction } from '../pg';
import { buildCatalog, seedBusinesses, seedCatalog } from './seedCatalog';

// Chỉ dùng để thay dữ liệu khách sạn/doanh nghiệp mô phỏng. Các tài khoản hiện hữu được giữ nguyên.
const catalog = buildCatalog();
const desiredHotels = catalog.map((hotel) => hotel.code);
const desiredBusinesses = [...new Set(catalog.map((hotel) => hotel.businessCode))];

if (catalog.length !== 60 || desiredBusinesses.length !== 20 || new Set(desiredHotels).size !== 60 ||
    new Set(catalog.map((hotel) => hotel.ap)).size !== AIRPORTS.length) {
  throw new Error('Danh mục phải có 20 doanh nghiệp, 60 khách sạn duy nhất trên 22 sân bay');
}

async function main() {
  await connectDb();
  try {
    const result = await withTransaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(20300612)');

      const activeBookings = await tx.query<{ count: number }>('SELECT count(*)::int AS count FROM bookings');
      const activePayments = await tx.query<{ count: number }>('SELECT count(*)::int AS count FROM payments');
      if (activeBookings.rows[0]!.count || activePayments.rows[0]!.count) {
        throw new Error('Đang có đơn đặt phòng hoặc thanh toán. Dừng trước khi thay dữ liệu');
      }

      const obsoleteHotels = (await tx.query<{ id: string; code: string }>(
        'SELECT id, code FROM hotels WHERE code <> ALL($1::text[]) FOR UPDATE', [desiredHotels],
      )).rows;
      const obsoleteBusinesses = (await tx.query<{ id: string; code: string }>(
        'SELECT id, code FROM businesses WHERE code <> ALL($1::text[]) FOR UPDATE', [desiredBusinesses],
      )).rows;
      if (obsoleteHotels.some((hotel) => !/^[A-Z]{3}-\d{2}$/.test(hotel.code)) ||
          obsoleteBusinesses.some((business) => !/^(BIZ-[A-Z]{3}|DEMO-BIZ-(HAN|SGN|DAD)-V1)$/.test(business.code))) {
        throw new Error('Phát hiện khách sạn/doanh nghiệp ngoài bộ dữ liệu mẫu. Dừng để bảo vệ dữ liệu');
      }

      const hotelIds = obsoleteHotels.map((hotel) => hotel.id);
      const businessIds = obsoleteBusinesses.map((business) => business.id);
      if (hotelIds.length) {
        // Xác minh mọi khóa ngoại trỏ đến khách sạn cần xóa, kể cả bảng được thêm bởi migration mới.
        const refs = (await tx.query<{ source: string; fkColumn: string }>(
          `SELECT kcu.table_name AS source, kcu.column_name AS fk_column
           FROM information_schema.table_constraints tc
           JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name AND tc.constraint_schema = kcu.constraint_schema
           JOIN information_schema.constraint_column_usage ccu ON tc.constraint_name = ccu.constraint_name AND tc.constraint_schema = ccu.constraint_schema
           WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public' AND ccu.table_name = 'hotels'`,
        )).rows;
        for (const ref of refs) {
          if (['rooms', 'floors', 'room_types', 'roles'].includes(ref.source)) continue;
          if (!/^[a-z_]+$/.test(ref.source) || !/^[a-z_]+$/.test(ref.fkColumn)) throw new Error('Tên bảng khóa ngoại không hợp lệ');
          const count = (await tx.query<{ count: number }>(
            `SELECT count(*)::int AS count FROM "${ref.source}" WHERE "${ref.fkColumn}" = ANY($1::uuid[])`, [hotelIds],
          )).rows[0]!.count;
          if (count) throw new Error(`${ref.source} còn ${count} liên kết tới khách sạn dự kiến xóa`);
        }
        const roleReferences = (await tx.query<{ count: number }>(
          `SELECT count(*)::int AS count FROM accounts a JOIN roles r ON r.id = ANY(a.role_ids)
           WHERE r.hotel_id = ANY($1::uuid[])`, [hotelIds],
        )).rows[0]!.count;
        if (roleReferences) throw new Error(`${roleReferences} tài khoản đang dùng vai trò tại khách sạn cần xóa`);

        await tx.query('DELETE FROM rooms WHERE hotel_id = ANY($1::uuid[])', [hotelIds]);
        await tx.query('DELETE FROM floors WHERE hotel_id = ANY($1::uuid[])', [hotelIds]);
        await tx.query('DELETE FROM room_types WHERE hotel_id = ANY($1::uuid[])', [hotelIds]);
        await tx.query('DELETE FROM roles WHERE hotel_id = ANY($1::uuid[])', [hotelIds]);
        await tx.query('DELETE FROM hotels WHERE id = ANY($1::uuid[])', [hotelIds]);
      }

      await seedCatalog(env.SEED_PASSWORD, { withAccounts: false, database: tx });
      await seedBusinesses(tx);
      if (businessIds.length) {
        const accountRefs = (await tx.query<{ count: number }>(
          'SELECT count(*)::int AS count FROM accounts WHERE business_id = ANY($1::uuid[])', [businessIds],
        )).rows[0]!.count;
        if (accountRefs) throw new Error(`${accountRefs} tài khoản còn liên kết doanh nghiệp cần xóa`);
        await tx.query('DELETE FROM businesses WHERE id = ANY($1::uuid[])', [businessIds]);
      }

      const counts = (await tx.query<{ businesses: number; hotels: number; airports: number; accounts: number }>(
        `SELECT (SELECT count(*)::int FROM businesses) AS businesses,
                (SELECT count(*)::int FROM hotels) AS hotels,
                (SELECT count(DISTINCT airports->0->>'iata')::int FROM hotels) AS airports,
                (SELECT count(*)::int FROM accounts) AS accounts`,
      )).rows[0]!;
      const mismatch = (await tx.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM (
           SELECT b.id FROM businesses b LEFT JOIN hotels h ON h.business_id = b.id
           GROUP BY b.id HAVING count(h.id) <> 3
         ) invalid`,
      )).rows[0]!.count;
      if (counts.businesses !== 20 || counts.hotels !== 60 || counts.airports !== AIRPORTS.length || mismatch) {
        throw new Error(`Nghiệm thu thất bại. ${JSON.stringify({ counts, mismatch })}`);
      }
      return { ...counts, deletedHotels: obsoleteHotels.length, deletedBusinesses: obsoleteBusinesses.length };
    });
    console.log(JSON.stringify(result));
  } finally {
    await closeDb();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
