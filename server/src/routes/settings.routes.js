import { Router } from 'express';
import * as settingsController from '../controllers/settings.controller.js';
import { authenticate, authorize, branchScope } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { registerRouteDocs } from '../docs/swagger.js';
import {
  createPolicySchema,
  createServiceChargeSchema,
  createTaxRuleSchema,
  deleteOverrideSchema,
  idParamSchema,
  updatePolicySchema,
  updateServiceChargeSchema,
  updateSettingsSchema,
  updateTaxRuleSchema,
} from '../validators/settings.validator.js';

const router = Router();

router.use(authenticate, branchScope());

router.get('/', authorize('settings.manage'), settingsController.getBundle);
router.put(
  '/',
  authorize('settings.manage'),
  validate(updateSettingsSchema),
  settingsController.updateSettings
);
router.delete(
  '/:key',
  authorize('settings.manage'),
  validate(deleteOverrideSchema),
  settingsController.deleteOverride
);

router.post(
  '/tax-rules',
  authorize('settings.manage'),
  validate(createTaxRuleSchema),
  settingsController.createTaxRule
);
router.patch(
  '/tax-rules/:id',
  authorize('settings.manage'),
  validate(updateTaxRuleSchema),
  settingsController.updateTaxRule
);
router.delete(
  '/tax-rules/:id',
  authorize('settings.manage'),
  validate(idParamSchema),
  settingsController.deleteTaxRule
);

router.post(
  '/service-charges',
  authorize('settings.manage'),
  validate(createServiceChargeSchema),
  settingsController.createServiceCharge
);
router.patch(
  '/service-charges/:id',
  authorize('settings.manage'),
  validate(updateServiceChargeSchema),
  settingsController.updateServiceCharge
);
router.delete(
  '/service-charges/:id',
  authorize('settings.manage'),
  validate(idParamSchema),
  settingsController.deleteServiceCharge
);

router.post(
  '/policies',
  authorize('settings.manage'),
  validate(createPolicySchema),
  settingsController.createPolicy
);
router.patch(
  '/policies/:id',
  authorize('settings.manage'),
  validate(updatePolicySchema),
  settingsController.updatePolicy
);
router.delete(
  '/policies/:id',
  authorize('settings.manage'),
  validate(idParamSchema),
  settingsController.deletePolicy
);

registerRouteDocs('/settings', {
  get: {
    tags: ['Settings'],
    summary: 'Get resolved settings (with branch overrides), tax rules, and policies',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Resolved settings bundle' } },
  },
  put: {
    tags: ['Settings'],
    summary: 'Update global or branch-override settings',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Settings updated' } },
  },
});
registerRouteDocs('/settings/{key}', {
  delete: {
    tags: ['Settings'],
    summary: 'Delete a branch-specific setting override',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Setting override deleted' } },
  },
});
registerRouteDocs('/settings/tax-rules', {
  post: {
    tags: ['Settings'],
    summary: 'Create a tax rule',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Tax rule created' } },
  },
});
registerRouteDocs('/settings/tax-rules/{id}', {
  patch: {
    tags: ['Settings'],
    summary: 'Update a tax rule',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Tax rule updated' } },
  },
  delete: {
    tags: ['Settings'],
    summary: 'Delete a tax rule',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Tax rule deleted' } },
  },
});
registerRouteDocs('/settings/service-charges', {
  post: {
    tags: ['Settings'],
    summary: 'Create a service charge rule',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Service charge rule created' } },
  },
});
registerRouteDocs('/settings/service-charges/{id}', {
  patch: {
    tags: ['Settings'],
    summary: 'Update a service charge rule',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Service charge rule updated' } },
  },
  delete: {
    tags: ['Settings'],
    summary: 'Delete a service charge rule',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Service charge rule deleted' } },
  },
});
registerRouteDocs('/settings/policies', {
  post: {
    tags: ['Settings'],
    summary: 'Create a cancellation/deposit policy template',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Policy template created' } },
  },
});
registerRouteDocs('/settings/policies/{id}', {
  patch: {
    tags: ['Settings'],
    summary: 'Update a policy template',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Policy template updated' } },
  },
  delete: {
    tags: ['Settings'],
    summary: 'Delete a policy template',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Policy template deleted' } },
  },
});

export default router;
