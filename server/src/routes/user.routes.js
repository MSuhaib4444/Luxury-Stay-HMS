import { Router } from 'express';
import * as userController from '../controllers/user.controller.js';
import { authenticate, authorize, branchScope } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { upload } from '../services/upload.service.js';
import { registerRouteDocs } from '../docs/swagger.js';
import {
  createUserSchema,
  importCsvSchema,
  listUsersQuerySchema,
  updateUserSchema,
  userIdParamSchema,
} from '../validators/user.validator.js';

const router = Router();

router.use(authenticate);

router.get('/summary', authorize('users.read'), branchScope(), userController.summary);
router.get('/branches', authorize('users.read'), branchScope(), userController.branches);
router.post(
  '/avatar',
  authorize('users.manage'),
  upload.single('avatar'),
  userController.uploadAvatar
);
router.post(
  '/import-csv',
  authorize('users.manage'),
  branchScope(),
  validate(importCsvSchema),
  userController.importCsv
);

router.get(
  '/',
  authorize('users.read'),
  branchScope(),
  validate(listUsersQuerySchema),
  userController.list
);
router.post(
  '/',
  authorize('users.manage'),
  branchScope(),
  validate(createUserSchema),
  userController.create
);

router.get(
  '/:id',
  authorize('users.read'),
  branchScope(),
  validate(userIdParamSchema),
  userController.getById
);
router.patch(
  '/:id',
  authorize('users.manage'),
  branchScope(),
  validate(updateUserSchema),
  userController.update
);
router.post(
  '/:id/deactivate',
  authorize('users.manage'),
  branchScope(),
  validate(userIdParamSchema),
  userController.deactivate
);
router.post(
  '/:id/reactivate',
  authorize('users.manage'),
  branchScope(),
  validate(userIdParamSchema),
  userController.reactivate
);
router.post(
  '/:id/unlock',
  authorize('users.manage'),
  branchScope(),
  validate(userIdParamSchema),
  userController.unlock
);
router.post(
  '/:id/reset-password',
  authorize('users.manage'),
  branchScope(),
  validate(userIdParamSchema),
  userController.resetPassword
);
router.get(
  '/:id/activity',
  authorize('users.read'),
  branchScope(),
  validate(userIdParamSchema),
  userController.activity
);

registerRouteDocs('/users', {
  get: {
    tags: ['Users'],
    summary: 'List staff accounts',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Paginated staff list' } },
  },
  post: {
    tags: ['Users'],
    summary: 'Create staff account with emailed temporary password',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Staff user created' } },
  },
});
registerRouteDocs('/users/summary', {
  get: {
    tags: ['Users'],
    summary: 'Admin user and activity summary',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Summary counts and recent activity' } },
  },
});
registerRouteDocs('/users/branches', {
  get: {
    tags: ['Users'],
    summary: 'List branches assignable to staff accounts',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Assignable branches' } },
  },
});
registerRouteDocs('/users/avatar', {
  post: {
    tags: ['Users'],
    summary: 'Upload authenticated user avatar image',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Avatar uploaded' } },
  },
});
registerRouteDocs('/users/import-csv', {
  post: {
    tags: ['Users'],
    summary: 'Bulk import staff accounts from CSV',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Staff accounts imported' } },
  },
});
registerRouteDocs('/users/{id}', {
  get: {
    tags: ['Users'],
    summary: 'Get staff account details by ID',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Staff user details' } },
  },
  patch: {
    tags: ['Users'],
    summary: 'Update staff account details, role, or branch assignments',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Staff user updated' } },
  },
});
registerRouteDocs('/users/{id}/deactivate', {
  post: {
    tags: ['Users'],
    summary: 'Deactivate a staff account and revoke sessions',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Staff user deactivated' } },
  },
});
registerRouteDocs('/users/{id}/reactivate', {
  post: {
    tags: ['Users'],
    summary: 'Reactivate a deactivated staff account',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Staff user reactivated' } },
  },
});
registerRouteDocs('/users/{id}/unlock', {
  post: {
    tags: ['Users'],
    summary: 'Unlock a locked staff account',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Staff user unlocked' } },
  },
});
registerRouteDocs('/users/{id}/reset-password', {
  post: {
    tags: ['Users'],
    summary: 'Admin-triggered password reset for a staff account',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Temporary password issued' } },
  },
});
registerRouteDocs('/users/{id}/activity', {
  get: {
    tags: ['Users'],
    summary: 'Get audit activity log for a staff user',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'User activity log' } },
  },
});

export default router;
