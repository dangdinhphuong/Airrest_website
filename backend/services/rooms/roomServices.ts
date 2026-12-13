import type { RoomServiceBody } from '@airrest/validation';
import { db, withTransaction, type Db } from '../../database/pg';
import { AppError, isDuplicateKey } from '../../lib/errors';
import type { AuthContext } from '../../lib/jwt';
import { actorOf, writeAudit } from '../audit';
import { resolveHotelId } from './rooms.service';

export type RoomService = { id: string; hotelId: string; name: string };

export async function listRoomServices(auth: AuthContext, target?: string): Promise<RoomService[]> {
  const hotelId = await resolveHotelId(auth, target);
  return (await db.query<RoomService>('SELECT * FROM hotel_room_services WHERE hotel_id = $1 ORDER BY name', [hotelId])).rows;
}

export async function createRoomService(auth: AuthContext, target: string | undefined, body: RoomServiceBody, requestId?: string): Promise<RoomService> {
  const hotelId = await resolveHotelId(auth, target);
  try {
    return await withTransaction(async (tx) => {
      const service = (await tx.query<RoomService>('INSERT INTO hotel_room_services (hotel_id, name) VALUES ($1, $2) RETURNING *', [hotelId, body.name])).rows[0]!;
      await writeAudit({ actor: actorOf(auth), action: 'ROOM_SERVICE.CREATE', entity: { type: 'room_service', id: service.id }, hotelId, after: body, requestId }, tx);
      return service;
    });
  } catch (error) {
    if (isDuplicateKey(error)) throw new AppError(409, 'ROOM_SERVICE_EXISTS', 'Dịch vụ này đã tồn tại tại khách sạn');
    throw error;
  }
}

export async function updateRoomService(auth: AuthContext, target: string | undefined, id: string, body: RoomServiceBody, requestId?: string): Promise<RoomService> {
  const hotelId = await resolveHotelId(auth, target);
  try {
    return await withTransaction(async (tx) => {
      const existing = (await tx.query<RoomService>('SELECT * FROM hotel_room_services WHERE hotel_id = $1 AND id = $2 FOR UPDATE', [hotelId, id])).rows[0];
      if (!existing) throw new AppError(404, 'ROOM_SERVICE_NOT_FOUND', 'Không tìm thấy dịch vụ');
      const service = (await tx.query<RoomService>('UPDATE hotel_room_services SET name = $3, updated_at = now() WHERE hotel_id = $1 AND id = $2 RETURNING *', [hotelId, id, body.name])).rows[0]!;
      await writeAudit({ actor: actorOf(auth), action: 'ROOM_SERVICE.UPDATE', entity: { type: 'room_service', id }, hotelId, before: { name: existing.name }, after: body, requestId }, tx);
      return service;
    });
  } catch (error) {
    if (isDuplicateKey(error)) throw new AppError(409, 'ROOM_SERVICE_EXISTS', 'Dịch vụ này đã tồn tại tại khách sạn');
    throw error;
  }
}

export async function deleteRoomService(auth: AuthContext, target: string | undefined, id: string, requestId?: string): Promise<void> {
  const hotelId = await resolveHotelId(auth, target);
  await withTransaction(async (tx) => {
    const existing = (await tx.query<RoomService>('SELECT * FROM hotel_room_services WHERE hotel_id = $1 AND id = $2 FOR UPDATE', [hotelId, id])).rows[0];
    if (!existing) throw new AppError(404, 'ROOM_SERVICE_NOT_FOUND', 'Không tìm thấy dịch vụ');
    if ((await tx.query('SELECT 1 FROM room_type_services WHERE service_id = $1 LIMIT 1', [id])).rowCount) {
      throw new AppError(409, 'ROOM_SERVICE_IN_USE', 'Dịch vụ đang được sử dụng bởi loại phòng. Hãy bỏ chọn dịch vụ trước khi xóa.');
    }
    await tx.query('DELETE FROM hotel_room_services WHERE hotel_id = $1 AND id = $2', [hotelId, id]);
    await writeAudit({ actor: actorOf(auth), action: 'ROOM_SERVICE.DELETE', entity: { type: 'room_service', id }, hotelId, before: { name: existing.name }, requestId }, tx);
  });
}

export async function serviceLinks(tx: Db, hotelId: string): Promise<Map<string, RoomService[]>> {
  const rows = (await tx.query<RoomService & { roomTypeId: string }>(
    `SELECT x.room_type_id, s.id, s.hotel_id, s.name FROM room_type_services x
     JOIN hotel_room_services s ON s.id = x.service_id
     WHERE x.hotel_id = $1 ORDER BY s.name`, [hotelId],
  )).rows;
  const byType = new Map<string, RoomService[]>();
  for (const { roomTypeId, ...service } of rows) byType.set(roomTypeId, [...(byType.get(roomTypeId) ?? []), service]);
  return byType;
}

export async function syncRoomServices(tx: Db, hotelId: string, roomTypeId: string, ids: string[]): Promise<void> {
  if (ids.length) {
    const result = await tx.query<{ id: string }>('SELECT id FROM hotel_room_services WHERE hotel_id = $1 AND id = ANY($2::uuid[])', [hotelId, ids]);
    if (result.rows.length !== ids.length) throw new AppError(422, 'ROOM_SERVICE_INVALID', 'Dịch vụ không tồn tại hoặc thuộc khách sạn khác');
  }
  await tx.query('DELETE FROM room_type_services WHERE hotel_id = $1 AND room_type_id = $2', [hotelId, roomTypeId]);
  if (ids.length) await tx.query(
    'INSERT INTO room_type_services (hotel_id, room_type_id, service_id) SELECT $1, $2, unnest($3::uuid[])',
    [hotelId, roomTypeId, ids],
  );
}
