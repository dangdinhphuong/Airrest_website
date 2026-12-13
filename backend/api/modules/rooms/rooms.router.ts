import { Router } from 'express';
import { blockListQuery, bulkRoomsBody, createBlockBody, createRoomBody, createRoomTypeBody, floorBody, patchFloorBody, patchRoomBody, roomListQuery, type BulkRoomsBody, type CreateRoomBody, type FloorBody, type PatchFloorBody, type PatchRoomBody, type RoomListQuery, hotelTargetQuery, inventoryQuery, idParams, patchRoomTypeBody, roomTypeListQuery, type BlockListQuery, type CreateBlockBody, type CreateRoomTypeBody, type InventoryQuery, type PatchRoomTypeBody } from '@airrest/validation';
import { PERM } from '../../../config/permissions';
import type { AuthContext } from '../../../lib/jwt';
import { createBlock, createRoomType, getInventory, listBlocks, listRoomTypes, releaseBlock, retireRoomType, updateRoomType } from '../../../services/rooms/rooms.service';
import { createFloor, createRoom, createRoomsBulk, deleteFloor, deleteRoom, listFloors, listRooms, updateFloor, updateRoom } from '../../../services/rooms/roomUnits';
import { authenticate, requirePermission } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { createRoomServiceBody, patchRoomServiceBody, type RoomServiceBody } from '@airrest/validation';
import { createRoomService, deleteRoomService, listRoomServices, updateRoomService } from '../../../services/rooms/roomServices';

// Khách sạn tự quản lý loại phòng. Phạm vi khóa theo hotelId trong token; Admin (hotel:scope:all) phải nêu ?hotelId=.
export const roomTypesRouter = Router();
roomTypesRouter.use(authenticate);

const a = (req: { auth?: AuthContext }) => req.auth as AuthContext;
const hid = (req: { valid: { query?: unknown } }) => (req.valid.query as { hotelId?: string } | undefined)?.hotelId;

export const roomServicesRouter = Router();
roomServicesRouter.use(authenticate);
roomServicesRouter.get('/', requirePermission(PERM.BOOKING_READ), validate({ query: hotelTargetQuery }), async (req, res) => {
  res.json({ items: await listRoomServices(a(req), hid(req)) });
});
roomServicesRouter.post('/', requirePermission(PERM.ROOM_MANAGE), validate({ query: hotelTargetQuery, body: createRoomServiceBody }), async (req, res) => {
  res.status(201).json({ service: await createRoomService(a(req), hid(req), req.valid.body as RoomServiceBody, String(req.id)) });
});
roomServicesRouter.patch('/:id', requirePermission(PERM.ROOM_MANAGE), validate({ params: idParams, query: hotelTargetQuery, body: patchRoomServiceBody }), async (req, res) => {
  const { id } = req.valid.params as { id: string };
  res.json({ service: await updateRoomService(a(req), hid(req), id, req.valid.body as RoomServiceBody, String(req.id)) });
});
roomServicesRouter.delete('/:id', requirePermission(PERM.ROOM_MANAGE), validate({ params: idParams, query: hotelTargetQuery }), async (req, res) => {
  const { id } = req.valid.params as { id: string };
  await deleteRoomService(a(req), hid(req), id, String(req.id));
  res.json({ ok: true });
});

roomTypesRouter.get('/', requirePermission(PERM.BOOKING_READ), validate({ query: roomTypeListQuery }), async (req, res) => {
  const q = req.valid.query as { hotelId?: string; includeRetired: boolean };
  res.json({ items: await listRoomTypes(a(req), q) });
});

roomTypesRouter.post('/', requirePermission(PERM.ROOM_MANAGE), validate({ query: hotelTargetQuery, body: createRoomTypeBody }), async (req, res) => {
  res.status(201).json({ roomType: await createRoomType(a(req), hid(req), req.valid.body as CreateRoomTypeBody, String(req.id)) });
});

roomTypesRouter.patch('/:id', requirePermission(PERM.ROOM_MANAGE), validate({ params: idParams, query: hotelTargetQuery, body: patchRoomTypeBody }), async (req, res) => {
  const { id } = req.valid.params as { id: string };
  res.json({ roomType: await updateRoomType(a(req), hid(req), id, req.valid.body as PatchRoomTypeBody, String(req.id)) });
});

roomTypesRouter.delete('/:id', requirePermission(PERM.ROOM_MANAGE), validate({ params: idParams, query: hotelTargetQuery }), async (req, res) => {
  const { id } = req.valid.params as { id: string };
  res.json({ roomType: await retireRoomType(a(req), hid(req), id, String(req.id)) });
});

roomTypesRouter.get('/:id/inventory', requirePermission(PERM.BOOKING_READ), validate({ params: idParams, query: inventoryQuery }), async (req, res) => {
  const { id } = req.valid.params as { id: string };
  const q = req.valid.query as InventoryQuery;
  res.json({ roomTypeId: id, days: await getInventory(a(req), q.hotelId, id, q.from, q.to) });
});

// Khóa/bảo trì phòng: chỉ khóa phần còn trống, không hủy đơn đang có.
export const roomBlocksRouter = Router();
roomBlocksRouter.use(authenticate);

roomBlocksRouter.get('/', requirePermission(PERM.BOOKING_READ), validate({ query: blockListQuery }), async (req, res) => {
  res.json(await listBlocks(a(req), req.valid.query as BlockListQuery));
});

roomBlocksRouter.post('/', requirePermission(PERM.ROOM_MANAGE), validate({ query: hotelTargetQuery, body: createBlockBody }), async (req, res) => {
  res.status(201).json({ block: await createBlock(a(req), hid(req), req.valid.body as CreateBlockBody, String(req.id)) });
});

roomBlocksRouter.delete('/:id', requirePermission(PERM.ROOM_MANAGE), validate({ params: idParams, query: hotelTargetQuery }), async (req, res) => {
  const { id } = req.valid.params as { id: string };
  res.json({ block: await releaseBlock(a(req), hid(req), id, String(req.id)) });
});

// Tầng + phòng riêng lẻ. Tồn kho vẫn đếm theo loại (xem services/rooms/roomUnits.ts).
export const floorsRouter = Router();
floorsRouter.use(authenticate);

floorsRouter.get('/', requirePermission(PERM.BOOKING_READ), validate({ query: hotelTargetQuery }), async (req, res) => {
  res.json({ items: await listFloors(a(req), hid(req)) });
});
floorsRouter.post('/', requirePermission(PERM.ROOM_MANAGE), validate({ query: hotelTargetQuery, body: floorBody }), async (req, res) => {
  res.status(201).json({ floor: await createFloor(a(req), hid(req), req.valid.body as FloorBody, String(req.id)) });
});
floorsRouter.patch('/:id', requirePermission(PERM.ROOM_MANAGE), validate({ params: idParams, query: hotelTargetQuery, body: patchFloorBody }), async (req, res) => {
  const { id } = req.valid.params as { id: string };
  res.json({ floor: await updateFloor(a(req), hid(req), id, req.valid.body as PatchFloorBody, String(req.id)) });
});
floorsRouter.delete('/:id', requirePermission(PERM.ROOM_MANAGE), validate({ params: idParams, query: hotelTargetQuery }), async (req, res) => {
  const { id } = req.valid.params as { id: string };
  res.json(await deleteFloor(a(req), hid(req), id, String(req.id)));
});

export const roomsRouter = Router();
roomsRouter.use(authenticate);

roomsRouter.get('/', requirePermission(PERM.BOOKING_READ), validate({ query: roomListQuery }), async (req, res) => {
  res.json({ items: await listRooms(a(req), req.valid.query as RoomListQuery) });
});
roomsRouter.post('/', requirePermission(PERM.ROOM_MANAGE), validate({ query: hotelTargetQuery, body: createRoomBody }), async (req, res) => {
  res.status(201).json({ room: await createRoom(a(req), hid(req), req.valid.body as CreateRoomBody, String(req.id)) });
});
roomsRouter.post('/bulk', requirePermission(PERM.ROOM_MANAGE), validate({ query: hotelTargetQuery, body: bulkRoomsBody }), async (req, res) => {
  res.status(201).json({ items: await createRoomsBulk(a(req), hid(req), req.valid.body as BulkRoomsBody, String(req.id)) });
});
roomsRouter.patch('/:id', requirePermission(PERM.ROOM_MANAGE), validate({ params: idParams, query: hotelTargetQuery, body: patchRoomBody }), async (req, res) => {
  const { id } = req.valid.params as { id: string };
  res.json({ room: await updateRoom(a(req), hid(req), id, req.valid.body as PatchRoomBody, String(req.id)) });
});
roomsRouter.delete('/:id', requirePermission(PERM.ROOM_MANAGE), validate({ params: idParams, query: hotelTargetQuery }), async (req, res) => {
  const { id } = req.valid.params as { id: string };
  res.json(await deleteRoom(a(req), hid(req), id, String(req.id)));
});
