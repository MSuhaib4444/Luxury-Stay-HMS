import * as branchService from '../services/branch.service.js';
import { BadRequestError, asyncHandler } from '../utils/errors.js';
import { sendPaginated, sendSuccess } from '../utils/response.js';

export const list = asyncHandler(async (req, res) => {
  const data = await branchService.listBranches(req, req.query);
  return sendPaginated(res, data);
});

export const getById = asyncHandler(async (req, res) => {
  const data = await branchService.getBranchById(req, req.params.id);
  return sendSuccess(res, { data });
});

export const create = asyncHandler(async (req, res) => {
  const data = await branchService.createBranch(req, req.body);
  return sendSuccess(res, { statusCode: 201, data, message: 'Branch created' });
});

export const update = asyncHandler(async (req, res) => {
  const data = await branchService.updateBranch(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'Branch updated' });
});

export const uploadGallery = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new BadRequestError('Gallery image file is required');
  }
  return sendSuccess(res, {
    statusCode: 201,
    data: { url: `/uploads/${req.file.filename}` },
    message: 'Gallery image uploaded',
  });
});
