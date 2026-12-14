import { Router } from 'express';
import * as roleController from '../controllers/role.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ForbiddenError } from '../utils/errors.js';
import { registerRouteDocs } from '../docs/swagger.js';
import {
  createRoleSchema,
  roleIdParamSchema,
  updateRoleSchema,
} from '../validators/role.validator.js';

const router = Router();

router.use(authenticate);

function canReadRolesOrUsers(req, _res, next) {
  if (req.user.roleName === 'Super Admin') return next();
  const perms = req.user.permissions || [];
  if (perms.includes('roles.read') || perms.includes('users.read')) {
    return next();
  }
  return next(new ForbiddenError('Insufficient permissions for this action'));
}

router.get('/', canReadRolesOrUsers, roleController.list);
router.post('/', authorize('roles.manage'), validate(createRoleSchema), roleController.create);
router.patch('/:id', authorize('roles.manage'), validate(updateRoleSchema), roleController.update);
router.delete(
  '/:id',
  authorize('roles.manage'),
  validate(roleIdParamSchema),
  roleController.remove
);

registerRouteDocs('/roles', {
  get: {
    tags: ['Roles'],
    summary: 'List roles and central permission catalogue',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Roles and permissions matrix' } },
  },
  post: {
    tags: ['Roles'],
    summary: 'Create a custom role',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Custom role created' } },
  },
});
registerRouteDocs('/roles/{id}', {
  patch: {
    tags: ['Roles'],
    summary: 'Update a custom role',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Role updated' } },
  },
  delete: {
    tags: ['Roles'],
    summary: 'Delete a custom role',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Role deleted' } },
  },
});

export default router;
