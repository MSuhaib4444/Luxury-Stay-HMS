import * as guestService from '../services/guest.service.js';
import { asyncHandler } from '../utils/errors.js';
import { sendPaginated, sendSuccess } from '../utils/response.js';

export const list = asyncHandler(async (req, res) => {
  const data = await guestService.listGuests(req.query);
  return sendPaginated(res, data);
});

export const create = asyncHandler(async (req, res) => {
  const data = await guestService.createGuest(req, req.body);
  return sendSuccess(res, { statusCode: 201, data, message: 'Guest profile created' });
});

export const duplicates = asyncHandler(async (req, res) => {
  const data = await guestService.findDuplicateGuests(req.query.guestId);
  return sendSuccess(res, { data });
});

export const merge = asyncHandler(async (req, res) => {
  const data = await guestService.mergeGuests(req, req.body);
  return sendSuccess(res, {
    data,
    message: data.preview ? 'Duplicate merge preview generated' : 'Guest profiles merged',
  });
});

export const getById = asyncHandler(async (req, res) => {
  const data = await guestService.getGuestDetail(req.params.id);
  return sendSuccess(res, { data });
});

export const update = asyncHandler(async (req, res) => {
  const data = await guestService.updateGuest(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'Guest profile updated' });
});

export const addNote = asyncHandler(async (req, res) => {
  const data = await guestService.addGuestNote(req, req.params.id, req.body);
  return sendSuccess(res, { statusCode: 201, data, message: 'Staff note added' });
});

export const revealId = asyncHandler(async (req, res) => {
  const data = await guestService.revealGuestId(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'ID revealed and logged to audit trail' });
});

export const exportData = asyncHandler(async (req, res) => {
  const data = await guestService.exportGuestData(req, req.params.id);
  return sendSuccess(res, { data, message: 'Guest data export ready' });
});
