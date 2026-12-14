import * as settingsService from '../services/settings.service.js';
import { asyncHandler } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const getBundle = asyncHandler(async (req, res) => {
  const data = await settingsService.getSettingsBundle(req);
  return sendSuccess(res, { data });
});

export const updateSettings = asyncHandler(async (req, res) => {
  const data = await settingsService.updateSettings(req, req.body);
  return sendSuccess(res, { data, message: 'Settings saved' });
});

export const deleteOverride = asyncHandler(async (req, res) => {
  const data = await settingsService.deleteBranchSettingOverride(
    req,
    req.params.key,
    req.query.branchId
  );
  return sendSuccess(res, { data, message: 'Branch override removed' });
});

export const createTaxRule = asyncHandler(async (req, res) => {
  const data = await settingsService.createTaxRule(req, req.body);
  return sendSuccess(res, { statusCode: 201, data, message: 'Tax rule created' });
});

export const updateTaxRule = asyncHandler(async (req, res) => {
  const data = await settingsService.updateTaxRule(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'Tax rule updated' });
});

export const deleteTaxRule = asyncHandler(async (req, res) => {
  const data = await settingsService.deleteTaxRule(req, req.params.id);
  return sendSuccess(res, { data, message: 'Tax rule deleted' });
});

export const createServiceCharge = asyncHandler(async (req, res) => {
  const data = await settingsService.createServiceCharge(req, req.body);
  return sendSuccess(res, { statusCode: 201, data, message: 'Service charge created' });
});

export const updateServiceCharge = asyncHandler(async (req, res) => {
  const data = await settingsService.updateServiceCharge(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'Service charge updated' });
});

export const deleteServiceCharge = asyncHandler(async (req, res) => {
  const data = await settingsService.deleteServiceCharge(req, req.params.id);
  return sendSuccess(res, { data, message: 'Service charge deleted' });
});

export const createPolicy = asyncHandler(async (req, res) => {
  const data = await settingsService.createPolicyTemplate(req, req.body);
  return sendSuccess(res, { statusCode: 201, data, message: 'Policy template created' });
});

export const updatePolicy = asyncHandler(async (req, res) => {
  const data = await settingsService.updatePolicyTemplate(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'Policy template updated' });
});

export const deletePolicy = asyncHandler(async (req, res) => {
  const data = await settingsService.deletePolicyTemplate(req, req.params.id);
  return sendSuccess(res, { data, message: 'Policy template deleted' });
});

export const listMasterData = asyncHandler(async (req, res) => {
  const data = await settingsService.listMasterData(req);
  return sendSuccess(res, { data });
});

export const createMasterItem = asyncHandler(async (req, res) => {
  const data = await settingsService.createMasterItem(req, req.params.category, req.body);
  return sendSuccess(res, { statusCode: 201, data, message: 'Master data item added' });
});

export const updateMasterItem = asyncHandler(async (req, res) => {
  const data = await settingsService.updateMasterItem(
    req,
    req.params.category,
    req.params.id,
    req.body
  );
  return sendSuccess(res, { data, message: 'Master data item updated' });
});

export const deleteMasterItem = asyncHandler(async (req, res) => {
  const data = await settingsService.deleteMasterItem(req, req.params.category, req.params.id);
  return sendSuccess(res, { data, message: 'Master data item deleted' });
});
