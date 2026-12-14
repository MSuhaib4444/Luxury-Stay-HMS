import { Router } from 'express';
import * as branchController from '../controllers/branch.controller.js';
import { authenticate, authorize, branchScope } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { upload } from '../services/upload.service.js';
import { registerRouteDocs } from '../docs/swagger.js';
import {
  branchIdParamSchema,
  createBranchSchema,
  listBranchesQuerySchema,
  updateBranchSchema,
} from '../validators/branch.validator.js';

const router = Router();

router.use(authenticate);

router.post(
  '/gallery',
  authorize('branches.manage'),
  upload.single('image'),
  branchController.uploadGallery
);
router.get(
  '/',
  authorize('branches.read'),
  branchScope(),
  validate(listBranchesQuerySchema),
  branchController.list
);
router.post(
  '/',
  authorize('branches.manage'),
  validate(createBranchSchema),
  branchController.create
);
router.get(
  '/:id',
  authorize('branches.read'),
  branchScope({ paramKey: 'id' }),
  validate(branchIdParamSchema),
  branchController.getById
);
router.patch(
  '/:id',
  authorize('branches.manage'),
  validate(updateBranchSchema),
  branchController.update
);

registerRouteDocs('/branches', {
  get: {
    tags: ['Branches'],
    summary: 'List hotel branches',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Paginated branches list' } },
  },
  post: {
    tags: ['Branches'],
    summary: 'Create a hotel branch',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Branch created' } },
  },
});
registerRouteDocs('/branches/gallery', {
  post: {
    tags: ['Branches'],
    summary: 'Upload a branch gallery image',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Gallery image uploaded' } },
  },
});
registerRouteDocs('/branches/{id}', {
  get: {
    tags: ['Branches'],
    summary: 'Get branch details by ID',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Branch details' } },
  },
  patch: {
    tags: ['Branches'],
    summary: 'Update branch details',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Branch updated' } },
  },
});

export default router;
