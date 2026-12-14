import { Router } from 'express';
import * as loyaltyController from '../controllers/loyalty.controller.js';
import { registerRouteDocs } from '../docs/swagger.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  adjustPointsSchema,
  guestIdParamSchema,
  redeemPointsSchema,
  updateTierSchema,
} from '../validators/loyalty.validator.js';

const router = Router();

router.use(authenticate);

router.get('/me', authorize('guest.self'), loyaltyController.getMyLoyalty);
router.post(
  '/me/redeem',
  authorize('guest.self'),
  validate(redeemPointsSchema),
  loyaltyController.redeemPoints
);

router.get('/tiers', loyaltyController.listTiers);

router.get('/accounts', authorize('loyalty.read'), loyaltyController.listAccounts);
router.get(
  '/guests/:guestId',
  authorize('loyalty.read'),
  validate(guestIdParamSchema),
  loyaltyController.getGuestLoyaltyById
);
router.post(
  '/guests/:guestId/adjust',
  authorize('loyalty.manage'),
  validate(adjustPointsSchema),
  loyaltyController.adjustGuestPoints
);
router.patch(
  '/tiers/:id',
  authorize('loyalty.manage'),
  validate(updateTierSchema),
  loyaltyController.updateTier
);
router.post('/expire-run', authorize('loyalty.manage'), loyaltyController.runPointsExpiry);

registerRouteDocs('/loyalty/me', {
  get: {
    tags: ['Loyalty'],
    summary: 'Get authenticated guest loyalty account, tier progress, earn rules and history',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Guest loyalty profile' } },
  },
});
registerRouteDocs('/loyalty/me/redeem', {
  post: {
    tags: ['Loyalty'],
    summary: 'Redeem points for a stay bill discount or priority room upgrade request',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Points redeemed' } },
  },
});
registerRouteDocs('/loyalty/tiers', {
  get: {
    tags: ['Loyalty'],
    summary: 'List loyalty tiers and benefits',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Loyalty tiers' } },
  },
});
registerRouteDocs('/loyalty/tiers/{id}', {
  patch: {
    tags: ['Loyalty'],
    summary: 'Update a loyalty tier configuration',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Loyalty tier updated' } },
  },
});
registerRouteDocs('/loyalty/accounts', {
  get: {
    tags: ['Loyalty'],
    summary: 'List guest loyalty accounts (staff)',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Loyalty accounts' } },
  },
});
registerRouteDocs('/loyalty/guests/{guestId}', {
  get: {
    tags: ['Loyalty'],
    summary: 'Get loyalty profile for a specific guest',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Guest loyalty profile' } },
  },
});
registerRouteDocs('/loyalty/guests/{guestId}/adjust', {
  post: {
    tags: ['Loyalty'],
    summary: 'Manually adjust a guest loyalty point balance (audited, manager only)',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Balance adjusted' } },
  },
});
registerRouteDocs('/loyalty/expire-run', {
  post: {
    tags: ['Loyalty'],
    summary: 'Run loyalty points expiration job',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Points expiry processed' } },
  },
});

export default router;
