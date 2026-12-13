import { closeDb, connectDb, db, withTransaction } from '../pg';
import { runMigrations } from '../migrate';
import { buildCatalog } from './seedCatalog';
import { desiredRooms, ensureHotelInventory } from './seedHotelInventory';

async function main() {
  await connectDb();
  try {
    await runMigrations();
    const catalog = buildCatalog();
    const before = (await db.query<{ hotels: number; businesses: number; bookings: number; accounts: number }>(
      `SELECT (SELECT count(*)::int FROM hotels) AS hotels,
              (SELECT count(*)::int FROM businesses) AS businesses,
              (SELECT count(*)::int FROM bookings) AS bookings,
              (SELECT count(*)::int FROM accounts) AS accounts`,
    )).rows[0]!;
    console.log('Before:', JSON.stringify(before));
    if (before.hotels !== catalog.length || before.businesses !== 20) {
      throw new Error(`Expected 20 businesses and ${catalog.length} hotels, found ${before.businesses} and ${before.hotels}`);
    }
    let added = 0;
    for (const hotel of catalog) {
      const result = await withTransaction((tx) => ensureHotelInventory(tx, hotel));
      if (result.total < 6 || result.total > 30) throw new Error(`Room range violation for ${hotel.code}`);
      if (result.total < desiredRooms(hotel.code)) throw new Error(`Missing rooms for ${hotel.code}`);
      added += result.added;
    }
    const after = (await db.query<{
      hotels: number; businesses: number; bookings: number; accounts: number; rooms: number; minRooms: number; maxRooms: number; minTypes: number; serviceCount: number; hotelsWithServices: number; hotelsWithLinks: number; inconsistent: number;
    }>(`SELECT (SELECT count(*)::int FROM hotels) AS hotels,
      (SELECT count(*)::int FROM businesses) AS businesses,
      (SELECT count(*)::int FROM bookings) AS bookings,
      (SELECT count(*)::int FROM accounts) AS accounts,
      (SELECT count(*)::int FROM rooms WHERE status = 'ACTIVE') AS rooms,
      (SELECT min(n) FROM (SELECT count(r.id)::int AS n FROM hotels h LEFT JOIN rooms r ON r.hotel_id=h.id AND r.status='ACTIVE' GROUP BY h.id) x) AS min_rooms,
      (SELECT max(n) FROM (SELECT count(r.id)::int AS n FROM hotels h LEFT JOIN rooms r ON r.hotel_id=h.id AND r.status='ACTIVE' GROUP BY h.id) x) AS max_rooms,
      (SELECT min(n) FROM (SELECT count(DISTINCT t.id)::int AS n FROM hotels h LEFT JOIN room_types t ON t.hotel_id=h.id AND t.active JOIN rooms r ON r.room_type_id=t.id AND r.status='ACTIVE' GROUP BY h.id) x) AS min_types,
      (SELECT count(*)::int FROM hotel_room_services) AS service_count,
      (SELECT count(DISTINCT hotel_id)::int FROM hotel_room_services) AS hotels_with_services,
      (SELECT count(DISTINCT hotel_id)::int FROM room_type_services) AS hotels_with_links,
      (SELECT count(*)::int FROM room_types t WHERE t.total_rooms <> (SELECT count(*) FROM rooms r WHERE r.room_type_id=t.id AND r.status='ACTIVE')) AS inconsistent`)).rows[0]!;
    console.log('After:', JSON.stringify({ ...after, added }));
    if (before.hotels !== after.hotels || before.businesses !== after.businesses || before.bookings !== after.bookings || before.accounts !== after.accounts || after.inconsistent || after.minRooms < 6 || after.maxRooms > 30 || after.minTypes < 3 || after.hotelsWithServices !== after.hotels || after.hotelsWithLinks !== after.hotels) {
      throw new Error('Catalog invariant failed');
    }
  } finally {
    await closeDb();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
