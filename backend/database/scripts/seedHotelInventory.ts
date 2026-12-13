import { json, type Db } from '../pg';
import type { CatalogHotel } from './seedCatalog';

type TypeRow = { id: string; code: string; totalRooms: number };
type RoomRow = { number: string; roomTypeId: string; status: string; floorId: string };

const specs = [
  { code: 'STD', name: 'Phòng tiêu chuẩn', capacity: 2, beds: 1, area: 22, rate: 1, level: 1, weight: 0.45 },
  { code: 'DLX', name: 'Phòng Deluxe', capacity: 2, beds: 1, area: 30, rate: 1.3, level: 2, weight: 0.3 },
  { code: 'FAM', name: 'Phòng gia đình', capacity: 4, beds: 2, area: 38, rate: 1.6, level: 3, weight: 0.2 },
  { code: 'SUITE', name: 'Phòng Suite', capacity: 2, beds: 1, area: 48, rate: 2.1, level: 4, weight: 0.05 },
] as const;

export const desiredRooms = (code: string): number =>
  6 + ([...code].reduce((sum, c, i) => sum + c.charCodeAt(0) * (i + 3), 0) % 25);

/** Add missing demo inventory only. Existing rooms, prices, bookings and room types are retained. */
export async function ensureHotelInventory(tx: Db, hotel: CatalogHotel): Promise<{ added: number; total: number; types: number }> {
  const h = (await tx.query<{ id: string }>('SELECT id FROM hotels WHERE code = $1', [hotel.code])).rows[0];
  if (!h) throw new Error(`Missing hotel ${hotel.code}`);
  const hotelId = h.id;
  const current = (await tx.query<RoomRow>('SELECT number, room_type_id, status, floor_id FROM rooms WHERE hotel_id = $1', [hotelId])).rows;
  const known = new Set(current.map((r) => r.number));
  const active = current.filter((r) => r.status === 'ACTIVE');
  if (active.length > 30) throw new Error(`Hotel ${hotel.code} already has ${active.length} active rooms`);
  let target = Math.max(desiredRooms(hotel.code), active.length);
  const typeRows = (await tx.query<TypeRow>('SELECT id, code, total_rooms FROM room_types WHERE hotel_id = $1', [hotelId])).rows;
  const typeByCode = new Map(typeRows.map((r) => [r.code, r]));
  let planned = specs.slice(0, target >= 18 ? 4 : 3);
  // Existing inventory can already meet the nominal target while lacking a room category.
  // Expand within the 30-room cap so every seeded category receives a physical room.
  for (let i = 0; i < 2; i++) {
    const missing = planned.filter((spec) => !active.some((room) => room.roomTypeId === typeByCode.get(spec.code)?.id)).length;
    target = Math.max(target, active.length + missing);
    if (target > 30) throw new Error(`Cannot provide multiple room types within 30 rooms for ${hotel.code}`);
    planned = specs.slice(0, target >= 18 ? 4 : 3);
  }

  for (const spec of planned) {
    if (typeByCode.has(spec.code)) continue;
    const rate = Math.round((hotel.price * spec.rate) / 10000) * 10000;
    const row = (await tx.query<TypeRow>(
      `INSERT INTO room_types (hotel_id, code, name, capacity, beds, area_m2, total_rooms, pricing, active, description, view, amenities, smoking, max_adults, max_children)
       VALUES ($1,$2,$3,$4,$5,$6,0,$7::jsonb,true,$8,$9,$10,false,$4,$11) RETURNING id, code, total_rooms`,
      [hotelId, spec.code, spec.name, spec.capacity, spec.beds, spec.area,
        json({ baseNightVnd: rate }), `${spec.name} gần sân bay, đầy đủ tiện nghi.`, 'Hướng phố',
        ['WIFI', 'AIR_CONDITIONER', 'SHOWER', 'TV'], spec.capacity === 4 ? 2 : 0],
    )).rows[0]!;
    typeByCode.set(row.code, row);
  }

  // Repair legacy demo values so room type forms accept the standard amenity codes.
  await tx.query(`UPDATE room_types SET amenities = array_replace(array_replace(amenities, 'AIR_CON', 'AIR_CONDITIONER'), 'HOT_WATER', 'SHOWER')
                  WHERE hotel_id = $1 AND ('AIR_CON' = ANY(amenities) OR 'HOT_WATER' = ANY(amenities))`, [hotelId]);

  const totals = planned.map((spec) => ({
    spec,
    id: typeByCode.get(spec.code)!.id,
    current: active.filter((r) => r.roomTypeId === typeByCode.get(spec.code)!.id).length,
    desired: 0,
  }));
  // Preserve rooms of every type, including custom types outside the demo catalog.
  // Give each of the demo types one active room, then distribute only the free slots.
  let available = target - active.length;
  const missing = totals.filter((type) => type.current === 0).length;
  if (available < missing) throw new Error(`Insufficient free room slots for ${hotel.code}: ${available} available, ${missing} types missing`);
  for (const type of totals) {
    type.desired = Math.max(type.current, 1);
    if (type.current === 0) available--;
  }
  const plannedTarget = target - active.filter((room) => !totals.some((type) => type.id === room.roomTypeId)).length;
  const totalWeight = totals.reduce((sum, type) => sum + type.spec.weight, 0);
  while (available > 0) {
    const next = totals.reduce((best, type) =>
      (type.spec.weight / totalWeight) * plannedTarget - type.desired > (best.spec.weight / totalWeight) * plannedTarget - best.desired ? type : best,
    );
    next.desired++;
    available--;
  }

  let added = 0;
  for (const type of totals) {
    const needed = Math.max(0, type.desired - type.current);
    if (!needed) continue;
    const priorFloor = current.find((r) => r.roomTypeId === type.id)?.floorId;
    const floor = priorFloor
      ? { id: priorFloor, level: (await tx.query<{ level: number }>('SELECT level FROM floors WHERE id = $1', [priorFloor])).rows[0]!.level }
      : (await tx.query<{ id: string; level: number }>(
        `INSERT INTO floors (hotel_id, name, level, sort_order) VALUES ($1, $2, $3, $3)
         ON CONFLICT (hotel_id, level) DO UPDATE SET name = floors.name RETURNING id, level`,
        [hotelId, `Tầng ${type.spec.level}`, type.spec.level],
      )).rows[0]!;
    const numbers: string[] = [];
    for (let number = floor.level * 100 + 1; numbers.length < needed && number < floor.level * 100 + 100; number++) {
      if (known.has(String(number))) continue;
      known.add(String(number));
      numbers.push(String(number));
    }
    if (numbers.length < needed) throw new Error(`Insufficient room numbers for ${hotel.code}/${type.spec.code}`);
    await tx.query(
      `INSERT INTO rooms (hotel_id, floor_id, room_type_id, number, status)
       SELECT $1, $2, $3, unnest($4::text[]), 'ACTIVE'`,
      [hotelId, floor.id, type.id, numbers],
    );
    added += numbers.length;
  }
  // Inventory and public booking availability must agree with ACTIVE physical rooms.
  await tx.query(
    `UPDATE room_types t SET total_rooms = (SELECT count(*)::int FROM rooms r WHERE r.room_type_id = t.id AND r.status = 'ACTIVE'), updated_at = now()
     WHERE t.hotel_id = $1 AND EXISTS (SELECT 1 FROM rooms r WHERE r.room_type_id = t.id)`, [hotelId],
  );

  const customServices = ['Nước suối miễn phí', 'Ăn sáng miễn phí', ...(hotel.amenities.includes('SHUTTLE_FREE') ? ['Đưa đón sân bay miễn phí'] : [])];
  for (const name of customServices) {
    const service = (await tx.query<{ id: string }>(
      `INSERT INTO hotel_room_services (hotel_id, name) VALUES ($1, $2)
       ON CONFLICT DO NOTHING RETURNING id`, [hotelId, name],
    )).rows[0] ?? (await tx.query<{ id: string }>('SELECT id FROM hotel_room_services WHERE hotel_id = $1 AND lower(name) = lower($2)', [hotelId, name])).rows[0]!;
    for (const type of totals) {
      if (name.startsWith('Ăn sáng') && type.spec.code === 'STD') continue;
      await tx.query(
        'INSERT INTO room_type_services (hotel_id, room_type_id, service_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
        [hotelId, type.id, service.id],
      );
    }
  }
  return { added, total: active.length + added, types: typeRows.length + planned.filter((spec) => !typeRows.some((row) => row.code === spec.code)).length };
}
