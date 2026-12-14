import { Router } from 'express';
import * as settingsController from '../controllers/settings.controller.js';
import { authenticate, authorize, branchScope } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { registerRouteDocs } from '../docs/swagger.js';
import {
  createMasterItemSchema,
  masterItemParamSchema,
  updateMasterItemSchema,
} from '../validators/settings.validator.js';

const router = Router();

router.use(authenticate, branchScope());

router.get('/', authorize('settings.manage'), settingsController.listMasterData);
router.post(
  '/:category',
  authorize('settings.manage'),
  validate(createMasterItemSchema),
  settingsController.createMasterItem
);
router.patch(
  '/:category/:id',
  authorize('settings.manage'),
  validate(updateMasterItemSchema),
  settingsController.updateMasterItem
);
router.delete(
  '/:category/:id',
  authorize('settings.manage'),
  validate(masterItemParamSchema),
  settingsController.deleteMasterItem
);

registerRouteDocs('/master-data', {
  get: {
    tags: ['MasterData'],
    summary:
      'List master data categories (amenities, ID types, nationalities, departments, payment methods, service categories)',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Grouped master data' } },
  },
});
registerRouteDocs('/master-data/{category}', {
  post: {
    tags: ['MasterData'],
    summary: 'Create a master data item in a category',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Master data item created' } },
  },
});
registerRouteDocs('/master-data/{category}/{id}', {
  patch: {
    tags: ['MasterData'],
    summary: 'Update a master data item',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Master data item updated' } },
  },
  delete: {
    tags: ['MasterData'],
    summary: 'Delete a master data item',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Master data item deleted' } },
  },
});

export default router;
