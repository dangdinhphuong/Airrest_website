import { db, type Db } from '../../database/pg';

/** A hotel exposes shuttle service only when it has an active vehicle assigned to an active driver of that hotel. */
export async function hotelsWithUsableShuttleFleet(hotelIds: string[], client: Db = db): Promise<Set<string>> {
  if (!hotelIds.length) return new Set();
  const rows = (
    await client.query<{ hotelId: string }>(
      `SELECT DISTINCT v.hotel_id
       FROM vehicles v
       JOIN hotel_drivers d
         ON d.account_id = v.driver_account_id
        AND d.hotel_id = v.hotel_id
       WHERE v.hotel_id = ANY($1::uuid[])
         AND v.active = true
         AND d.active = true`,
      [hotelIds],
    )
  ).rows;
  return new Set(rows.map((r) => r.hotelId));
}

export async function hasUsableShuttleFleet(hotelId: string, client: Db = db): Promise<boolean> {
  return (await hotelsWithUsableShuttleFleet([hotelId], client)).has(hotelId);
}
