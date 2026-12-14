import * as roleService from '../services/role.service.js';
import { asyncHandler } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const list = asyncHandler(async (_req, res) => {
  const data = await roleService.listRolesAndCatalogue();
  return sendSuccess(res, { data });
});

export const create = asyncHandler(async (req, res) => {
  const data = await roleService.createCustomRole(req, req.body);
  return sendSuccess(res, { statusCode: 201, data, message: 'Role created' });
});

export const update = asyncHandler(async (req, res) => {
  const data = await roleService.updateRole(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'Role updated' });
});

export const remove = asyncHandler(async (req, res) => {
  const data = await roleService.deleteRole(req, req.params.id);
  return sendSuccess(res, { data, message: 'Role deleted' });
});
