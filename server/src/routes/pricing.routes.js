import { Router } from 'express';
import * as pricingController from '../controllers/pricing.controller.js';
import { registerRouteDocs } from '../docs/swagger.js';
import { authenticate, authorize, branchScope } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  branchQuerySchema,
  bulkCalendarSchema,
  calendarOverrideSchema,
  calendarQuerySchema,
  createCorporateRateSchema,
  createPromoSchema,
  createRatePlanSchema,
  createRateRuleSchema,
  createSeasonSchema,
  decideSuggestionSchema,
  generateSuggestionsSchema,
  idParamSchema,
  quoteSchema,
  updateCorporateRateSchema,
  updatePromoSchema,
  updateRatePlanSchema,
  updateRateRuleSchema,
  updateSeasonSchema,
  validatePromoSchema,
} from '../validators/pricing.validator.js';

const router = Router();

router.post('/public/quote', validate(quoteSchema), pricingController.calculateQuote);
router.post(
  '/public/promos/validate',
  validate(validatePromoSchema),
  pricingController.validatePromo
);

router.use(authenticate);

router.post(
  '/quote',
  branchScope({ bodyKey: 'branchId' }),
  authorize('rates.read'),
  validate(quoteSchema),
  pricingController.calculateQuote
);
router.post(
  '/promos/validate',
  branchScope({ bodyKey: 'branchId' }),
  authorize('rates.read'),
  validate(validatePromoSchema),
  pricingController.validatePromo
);

router.get(
  '/calendar',
  branchScope(),
  authorize('rates.read'),
  validate(calendarQuerySchema),
  pricingController.getRatesCalendar
);
router.put(
  '/calendar/override',
  branchScope(),
  authorize('rates.manage'),
  validate(calendarOverrideSchema),
  pricingController.upsertCalendarOverride
);
router.post(
  '/calendar/bulk',
  branchScope(),
  authorize('rates.manage'),
  validate(bulkCalendarSchema),
  pricingController.bulkApplyCalendarRates
);

router.get(
  '/seasons',
  branchScope(),
  authorize('rates.read'),
  validate(branchQuerySchema),
  pricingController.listSeasons
);
router.post(
  '/seasons',
  branchScope(),
  authorize('rates.manage'),
  validate(createSeasonSchema),
  pricingController.createSeason
);
router.patch(
  '/seasons/:id',
  branchScope(),
  authorize('rates.manage'),
  validate(updateSeasonSchema),
  pricingController.updateSeason
);
router.delete(
  '/seasons/:id',
  branchScope(),
  authorize('rates.manage'),
  validate(idParamSchema),
  pricingController.deleteSeason
);

router.get(
  '/rate-plans',
  branchScope(),
  authorize('rates.read'),
  validate(branchQuerySchema),
  pricingController.listRatePlans
);
router.post(
  '/rate-plans',
  branchScope(),
  authorize('rates.manage'),
  validate(createRatePlanSchema),
  pricingController.createRatePlan
);
router.patch(
  '/rate-plans/:id',
  branchScope(),
  authorize('rates.manage'),
  validate(updateRatePlanSchema),
  pricingController.updateRatePlan
);
router.delete(
  '/rate-plans/:id',
  branchScope(),
  authorize('rates.manage'),
  validate(idParamSchema),
  pricingController.deleteRatePlan
);

router.get(
  '/rules',
  branchScope(),
  authorize('rates.read'),
  validate(branchQuerySchema),
  pricingController.listRateRules
);
router.post(
  '/rules',
  branchScope(),
  authorize('rates.manage'),
  validate(createRateRuleSchema),
  pricingController.createRateRule
);
router.patch(
  '/rules/:id',
  branchScope(),
  authorize('rates.manage'),
  validate(updateRateRuleSchema),
  pricingController.updateRateRule
);
router.delete(
  '/rules/:id',
  branchScope(),
  authorize('rates.manage'),
  validate(idParamSchema),
  pricingController.deleteRateRule
);

router.get(
  '/corporate',
  branchScope(),
  authorize('rates.read'),
  validate(branchQuerySchema),
  pricingController.listCorporateRates
);
router.post(
  '/corporate',
  branchScope(),
  authorize('rates.manage'),
  validate(createCorporateRateSchema),
  pricingController.createCorporateRate
);
router.patch(
  '/corporate/:id',
  branchScope(),
  authorize('rates.manage'),
  validate(updateCorporateRateSchema),
  pricingController.updateCorporateRate
);
router.delete(
  '/corporate/:id',
  branchScope(),
  authorize('rates.manage'),
  validate(idParamSchema),
  pricingController.deleteCorporateRate
);

router.get(
  '/promos',
  branchScope(),
  authorize('rates.read'),
  validate(branchQuerySchema),
  pricingController.listPromos
);
router.post(
  '/promos',
  branchScope(),
  authorize('rates.manage'),
  validate(createPromoSchema),
  pricingController.createPromo
);
router.patch(
  '/promos/:id',
  branchScope(),
  authorize('rates.manage'),
  validate(updatePromoSchema),
  pricingController.updatePromo
);
router.delete(
  '/promos/:id',
  branchScope(),
  authorize('rates.manage'),
  validate(idParamSchema),
  pricingController.deletePromo
);

router.get(
  '/suggestions',
  branchScope(),
  authorize('rates.read'),
  validate(branchQuerySchema),
  pricingController.listSuggestions
);
router.post(
  '/suggestions/generate',
  branchScope({ bodyKey: 'branchId' }),
  authorize('rates.manage'),
  validate(generateSuggestionsSchema),
  pricingController.generateSuggestions
);
router.post(
  '/suggestions/:id/approve',
  branchScope(),
  authorize('rates.manage'),
  validate(decideSuggestionSchema),
  pricingController.approveSuggestion
);
router.post(
  '/suggestions/:id/reject',
  branchScope(),
  authorize('rates.manage'),
  validate(decideSuggestionSchema),
  pricingController.rejectSuggestion
);

registerRouteDocs('/pricing/quote', {
  post: {
    tags: ['Pricing'],
    summary: 'Calculate full server-side stay quote and booking snapshot',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Quote breakdown and snapshot' } },
  },
});
registerRouteDocs('/pricing/public/quote', {
  post: {
    tags: ['Pricing'],
    summary: 'Public stay quote calculator',
    responses: { 200: { description: 'Quote breakdown' } },
  },
});
registerRouteDocs('/pricing/promos/validate', {
  post: {
    tags: ['Pricing'],
    summary: 'Validate promo code eligibility with explicit rejection reasons',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Validation result' } },
  },
});
registerRouteDocs('/pricing/calendar', {
  get: {
    tags: ['Pricing'],
    summary: 'Get room-type by date effective rate grid',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Rates calendar grid' } },
  },
});
registerRouteDocs('/pricing/calendar/override', {
  put: {
    tags: ['Pricing'],
    summary: 'Upsert or clear a single room-type/date rate override or blackout',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Override saved' } },
  },
});
registerRouteDocs('/pricing/calendar/bulk', {
  post: {
    tags: ['Pricing'],
    summary: 'Bulk apply fixed rate, percentage adjustment, blackout, or clear across date range',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Bulk apply result' } },
  },
});
registerRouteDocs('/pricing/public/promos/validate', {
  post: {
    tags: ['Pricing'],
    summary: 'Public promo code validation',
    responses: { 200: { description: 'Validation result' } },
  },
});
registerRouteDocs('/pricing/seasons', {
  get: {
    tags: ['Pricing'],
    summary: 'List seasonal and special-event rate rules',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Seasons list' } },
  },
  post: {
    tags: ['Pricing'],
    summary: 'Create seasonal or special-event rate',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Created' } },
  },
});
registerRouteDocs('/pricing/seasons/{id}', {
  patch: {
    tags: ['Pricing'],
    summary: 'Update seasonal rate rule',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Updated' } },
  },
  delete: {
    tags: ['Pricing'],
    summary: 'Delete seasonal rate rule',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Deleted' } },
  },
});
registerRouteDocs('/pricing/rate-plans', {
  get: {
    tags: ['Pricing'],
    summary: 'List rate plans',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Rate plans list' } },
  },
  post: {
    tags: ['Pricing'],
    summary: 'Create rate plan',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Created' } },
  },
});
registerRouteDocs('/pricing/rate-plans/{id}', {
  patch: {
    tags: ['Pricing'],
    summary: 'Update rate plan',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Updated' } },
  },
  delete: {
    tags: ['Pricing'],
    summary: 'Delete rate plan',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Deleted' } },
  },
});
registerRouteDocs('/pricing/rules', {
  get: {
    tags: ['Pricing'],
    summary: 'List weekday/weekend, LOS, early-bird, last-minute, and loyalty rate rules',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Rate rules list' } },
  },
  post: {
    tags: ['Pricing'],
    summary: 'Create rate rule',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Created' } },
  },
});
registerRouteDocs('/pricing/rules/{id}', {
  patch: {
    tags: ['Pricing'],
    summary: 'Update rate rule',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Updated' } },
  },
  delete: {
    tags: ['Pricing'],
    summary: 'Delete rate rule',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Deleted' } },
  },
});
registerRouteDocs('/pricing/corporate', {
  get: {
    tags: ['Pricing'],
    summary: 'List corporate negotiated rates',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Corporate rates list' } },
  },
  post: {
    tags: ['Pricing'],
    summary: 'Create corporate negotiated rate',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Created' } },
  },
});
registerRouteDocs('/pricing/corporate/{id}', {
  patch: {
    tags: ['Pricing'],
    summary: 'Update corporate negotiated rate',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Updated' } },
  },
  delete: {
    tags: ['Pricing'],
    summary: 'Delete corporate negotiated rate',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Deleted' } },
  },
});
registerRouteDocs('/pricing/promos', {
  get: {
    tags: ['Pricing'],
    summary: 'List promo codes with usage stats',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Promo codes list' } },
  },
  post: {
    tags: ['Pricing'],
    summary: 'Create promo code',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Created' } },
  },
});
registerRouteDocs('/pricing/promos/{id}', {
  patch: {
    tags: ['Pricing'],
    summary: 'Update promo code',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Updated' } },
  },
  delete: {
    tags: ['Pricing'],
    summary: 'Delete promo code',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Deleted' } },
  },
});
registerRouteDocs('/pricing/suggestions', {
  get: {
    tags: ['Pricing'],
    summary: 'List dynamic pricing suggestions',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Suggestions list' } },
  },
});
registerRouteDocs('/pricing/suggestions/generate', {
  post: {
    tags: ['Pricing'],
    summary: 'Generate dynamic pricing suggestions',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Suggestions generated' } },
  },
});
registerRouteDocs('/pricing/suggestions/{id}/approve', {
  post: {
    tags: ['Pricing'],
    summary: 'Approve a dynamic pricing suggestion and create time-boxed rate rule',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Approved' } },
  },
});
registerRouteDocs('/pricing/suggestions/{id}/reject', {
  post: {
    tags: ['Pricing'],
    summary: 'Reject a dynamic pricing suggestion',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Rejected' } },
  },
});

export default router;
