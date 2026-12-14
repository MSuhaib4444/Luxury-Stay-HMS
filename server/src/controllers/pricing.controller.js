import * as pricingService from '../services/pricing.service.js';
import * as ratesAdminService from '../services/ratesAdmin.service.js';
import * as suggestionsService from '../services/pricingSuggestions.service.js';
import { ensureBranchAccess } from '../services/roomType.service.js';
import { asyncHandler } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const calculateQuote = asyncHandler(async (req, res) => {
  if (req.user) {
    ensureBranchAccess(req, req.body.branchId);
  }
  const data = await pricingService.quote(req.body);
  return sendSuccess(res, { data, message: 'Quote calculated' });
});

export const validatePromo = asyncHandler(async (req, res) => {
  if (req.user && req.body.branchId) {
    ensureBranchAccess(req, req.body.branchId);
  }
  const data = await pricingService.validatePromo(req.body);
  return sendSuccess(res, { data, message: data.valid ? 'Promo code is valid' : data.reason });
});

export const getRatesCalendar = asyncHandler(async (req, res) => {
  const data = await ratesAdminService.getRatesCalendar(req, req.query);
  return sendSuccess(res, { data });
});

export const upsertCalendarOverride = asyncHandler(async (req, res) => {
  const data = await ratesAdminService.upsertCalendarOverride(req, req.body);
  return sendSuccess(res, { data, message: 'Rate override saved' });
});

export const bulkApplyCalendarRates = asyncHandler(async (req, res) => {
  const data = await ratesAdminService.bulkApplyCalendarRates(req, req.body);
  return sendSuccess(res, { data, message: 'Bulk calendar update applied' });
});

export const listSeasons = asyncHandler(async (req, res) => {
  const data = await ratesAdminService.listSeasons(req, req.query);
  return sendSuccess(res, { data });
});

export const createSeason = asyncHandler(async (req, res) => {
  const data = await ratesAdminService.createSeason(req, req.body);
  return sendSuccess(res, { statusCode: 201, data, message: 'Seasonal rate created' });
});

export const updateSeason = asyncHandler(async (req, res) => {
  const data = await ratesAdminService.updateSeason(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'Seasonal rate updated' });
});

export const deleteSeason = asyncHandler(async (req, res) => {
  const data = await ratesAdminService.deleteSeason(req, req.params.id);
  return sendSuccess(res, { data, message: 'Seasonal rate deleted' });
});

export const listRatePlans = asyncHandler(async (req, res) => {
  const data = await ratesAdminService.listRatePlans(req, req.query);
  return sendSuccess(res, { data });
});

export const createRatePlan = asyncHandler(async (req, res) => {
  const data = await ratesAdminService.createRatePlan(req, req.body);
  return sendSuccess(res, { statusCode: 201, data, message: 'Rate plan created' });
});

export const updateRatePlan = asyncHandler(async (req, res) => {
  const data = await ratesAdminService.updateRatePlan(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'Rate plan updated' });
});

export const deleteRatePlan = asyncHandler(async (req, res) => {
  const data = await ratesAdminService.deleteRatePlan(req, req.params.id);
  return sendSuccess(res, { data, message: 'Rate plan deleted' });
});

export const listRateRules = asyncHandler(async (req, res) => {
  const data = await ratesAdminService.listRateRules(req, req.query);
  return sendSuccess(res, { data });
});

export const createRateRule = asyncHandler(async (req, res) => {
  const data = await ratesAdminService.createRateRule(req, req.body);
  return sendSuccess(res, { statusCode: 201, data, message: 'Rate rule created' });
});

export const updateRateRule = asyncHandler(async (req, res) => {
  const data = await ratesAdminService.updateRateRule(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'Rate rule updated' });
});

export const deleteRateRule = asyncHandler(async (req, res) => {
  const data = await ratesAdminService.deleteRateRule(req, req.params.id);
  return sendSuccess(res, { data, message: 'Rate rule deleted' });
});

export const listCorporateRates = asyncHandler(async (req, res) => {
  const data = await ratesAdminService.listCorporateRates(req, req.query);
  return sendSuccess(res, { data });
});

export const createCorporateRate = asyncHandler(async (req, res) => {
  const data = await ratesAdminService.createCorporateRate(req, req.body);
  return sendSuccess(res, { statusCode: 201, data, message: 'Corporate rate created' });
});

export const updateCorporateRate = asyncHandler(async (req, res) => {
  const data = await ratesAdminService.updateCorporateRate(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'Corporate rate updated' });
});

export const deleteCorporateRate = asyncHandler(async (req, res) => {
  const data = await ratesAdminService.deleteCorporateRate(req, req.params.id);
  return sendSuccess(res, { data, message: 'Corporate rate deleted' });
});

export const listPromos = asyncHandler(async (req, res) => {
  const data = await ratesAdminService.listPromos(req, req.query);
  return sendSuccess(res, { data });
});

export const createPromo = asyncHandler(async (req, res) => {
  const data = await ratesAdminService.createPromo(req, req.body);
  return sendSuccess(res, { statusCode: 201, data, message: 'Promo code created' });
});

export const updatePromo = asyncHandler(async (req, res) => {
  const data = await ratesAdminService.updatePromo(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'Promo code updated' });
});

export const deletePromo = asyncHandler(async (req, res) => {
  const data = await ratesAdminService.deletePromo(req, req.params.id);
  return sendSuccess(res, { data, message: 'Promo code deleted' });
});

export const listSuggestions = asyncHandler(async (req, res) => {
  const data = await suggestionsService.listSuggestions(req, req.query);
  return sendSuccess(res, { data });
});

export const generateSuggestions = asyncHandler(async (req, res) => {
  const data = await suggestionsService.triggerSuggestionGeneration(req, req.body);
  return sendSuccess(res, { data, message: `Generated ${data.generatedCount} suggestion(s)` });
});

export const approveSuggestion = asyncHandler(async (req, res) => {
  const data = await suggestionsService.approveSuggestion(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'Suggestion approved and time-boxed rate created' });
});

export const rejectSuggestion = asyncHandler(async (req, res) => {
  const data = await suggestionsService.rejectSuggestion(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'Suggestion rejected' });
});
