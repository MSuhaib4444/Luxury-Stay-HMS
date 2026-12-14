import * as roomTypeService from '../services/roomType.service.js';
import * as roomService from '../services/room.service.js';
import { transitionRoomStatus } from '../services/roomStatus.service.js';
import * as availabilityService from '../services/availability.service.js';
import { BadRequestError, asyncHandler } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const uploadRoomTypeGallery = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new BadRequestError('Gallery image file is required');
  }
  return sendSuccess(res, {
    statusCode: 201,
    data: { url: `/uploads/${req.file.filename}` },
    message: 'Room type gallery image uploaded',
  });
});

export const listRoomTypes = asyncHandler(async (req, res) => {
  const data = await roomTypeService.listRoomTypes(req, req.query);
  return sendSuccess(res, { data });
});

export const getRoomTypeById = asyncHandler(async (req, res) => {
  const data = await roomTypeService.getRoomTypeById(req, req.params.id);
  return sendSuccess(res, { data });
});

export const createRoomType = asyncHandler(async (req, res) => {
  const data = await roomTypeService.createRoomType(req, req.body);
  return sendSuccess(res, { statusCode: 201, data, message: 'Room type created' });
});

export const updateRoomType = asyncHandler(async (req, res) => {
  const data = await roomTypeService.updateRoomType(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'Room type updated' });
});

export const deleteOrArchiveRoomType = asyncHandler(async (req, res) => {
  const data = await roomTypeService.deleteOrArchiveRoomType(req, req.params.id);
  const message = data.archived
    ? 'Room type archived because rooms reference it'
    : 'Room type deleted';
  return sendSuccess(res, { data, message });
});

export const getRoomRack = asyncHandler(async (req, res) => {
  const data = await roomService.getRoomRack(req, req.query);
  return sendSuccess(res, { data });
});

export const listRooms = asyncHandler(async (req, res) => {
  const data = await roomService.listRooms(req, req.query);
  return sendSuccess(res, { data });
});

export const getRoomById = asyncHandler(async (req, res) => {
  const data = await roomService.getRoomById(req, req.params.id);
  return sendSuccess(res, { data });
});

export const createRoom = asyncHandler(async (req, res) => {
  const data = await roomService.createRoom(req, req.body);
  return sendSuccess(res, { statusCode: 201, data, message: 'Room created' });
});

export const bulkCreateRooms = asyncHandler(async (req, res) => {
  const data = await roomService.bulkCreateRooms(req, req.body);
  return sendSuccess(res, {
    statusCode: 201,
    data,
    message: `Created ${data.createdCount} room(s)`,
  });
});

export const cloneRoom = asyncHandler(async (req, res) => {
  const data = await roomService.cloneRoom(req, req.params.id, req.body);
  return sendSuccess(res, { statusCode: 201, data, message: 'Room cloned' });
});

export const updateRoom = asyncHandler(async (req, res) => {
  const data = await roomService.updateRoom(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'Room updated' });
});

export const archiveRoom = asyncHandler(async (req, res) => {
  const data = await roomService.archiveRoom(req, req.params.id);
  return sendSuccess(res, { data, message: 'Room archived' });
});

export const changeRoomStatus = asyncHandler(async (req, res) => {
  const data = await transitionRoomStatus({
    req,
    roomId: req.params.id,
    toStatus: req.body.status,
    reason: req.body.reason,
  });
  return sendSuccess(res, { data, message: `Room status updated to ${req.body.status}` });
});

export const getRoomHistory = asyncHandler(async (req, res) => {
  const data = await roomService.getRoomHistory(req, req.params.id);
  return sendSuccess(res, { data });
});

export const createOooBlock = asyncHandler(async (req, res) => {
  const data = await roomService.createOooBlock(req, req.params.id, req.body);
  return sendSuccess(res, { statusCode: 201, data, message: 'Out-of-order block created' });
});

export const updateOooBlock = asyncHandler(async (req, res) => {
  const data = await roomService.updateOooBlock(req, req.params.id, req.params.blockId, req.body);
  return sendSuccess(res, { data, message: 'Out-of-order block updated' });
});

export const cancelOooBlock = asyncHandler(async (req, res) => {
  const data = await roomService.cancelOooBlock(req, req.params.id, req.params.blockId);
  return sendSuccess(res, { data, message: 'Out-of-order block cancelled' });
});

export const searchAvailability = asyncHandler(async (req, res) => {
  const data = await availabilityService.searchRoomTypeAvailability(req.query);
  return sendSuccess(res, { data });
});

export const listAvailableRooms = asyncHandler(async (req, res) => {
  const data = await availabilityService.listAvailableRoomsForAssignment(req, {
    branchId: req.query.branchId,
    roomTypeId: req.query.roomTypeId,
    checkIn: req.query.checkIn,
    checkOut: req.query.checkOut,
    includeAllStatuses: req.query.includeAllStatuses === 'true',
  });
  return sendSuccess(res, { data });
});
