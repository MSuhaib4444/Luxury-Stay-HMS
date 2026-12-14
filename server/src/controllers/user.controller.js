import * as userService from '../services/user.service.js';
import * as authService from '../services/auth.service.js';
import { BadRequestError, asyncHandler } from '../utils/errors.js';
import { sendPaginated, sendSuccess } from '../utils/response.js';

export const summary = asyncHandler(async (req, res) => {
  const data = await userService.getUsersSummary(req);
  return sendSuccess(res, { data });
});

export const branches = asyncHandler(async (req, res) => {
  const data = await userService.listAccessibleBranches(req);
  return sendSuccess(res, { data });
});

export const uploadAvatar = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new BadRequestError('Avatar image file is required');
  }
  return sendSuccess(res, {
    statusCode: 201,
    data: { avatarUrl: `/uploads/${req.file.filename}` },
    message: 'Avatar uploaded',
  });
});

export const list = asyncHandler(async (req, res) => {
  const data = await userService.listUsers(req, req.query);
  return sendPaginated(res, data);
});

export const create = asyncHandler(async (req, res) => {
  const data = await userService.createStaffUser(req, req.body);
  return sendSuccess(res, {
    statusCode: 201,
    data,
    message: 'Staff account created and temporary password emailed',
  });
});

export const getById = asyncHandler(async (req, res) => {
  const data = await userService.getStaffDetail(req, req.params.id);
  return sendSuccess(res, { data });
});

export const update = asyncHandler(async (req, res) => {
  const data = await userService.updateStaffUser(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'Staff profile updated' });
});

export const deactivate = asyncHandler(async (req, res) => {
  const data = await userService.deactivateUser(req, req.params.id);
  return sendSuccess(res, { data, message: 'Staff account deactivated and sessions revoked' });
});

export const reactivate = asyncHandler(async (req, res) => {
  const data = await userService.reactivateUser(req, req.params.id);
  return sendSuccess(res, { data, message: 'Staff account reactivated' });
});

export const unlock = asyncHandler(async (req, res) => {
  const data = await authService.unlockUserAccount(req.params.id, req);
  return sendSuccess(res, { data, message: 'Account unlocked' });
});

export const resetPassword = asyncHandler(async (req, res) => {
  const data = await userService.resetStaffPassword(req, req.params.id);
  return sendSuccess(res, { data, message: 'Temporary password generated and emailed' });
});

export const activity = asyncHandler(async (req, res) => {
  const data = await userService.getUserActivity(req, req.params.id);
  return sendSuccess(res, { data });
});

export const importCsv = asyncHandler(async (req, res) => {
  const data = await userService.importStaffCsv(req, req.body);
  return sendSuccess(res, {
    data,
    message: req.body.dryRun ? 'CSV validation preview ready' : 'CSV import complete',
  });
});
