import * as loyaltyService from '../services/loyalty.service.js';
import { resolvePortalGuestProfile } from '../services/portal.service.js';
import { asyncHandler } from '../utils/errors.js';

export const getMyLoyalty = asyncHandler(async (req, res) => {
  const guest = await resolvePortalGuestProfile(req);
  const data = await loyaltyService.getGuestLoyaltySummary(guest._id);
  res.json({ success: true, data, message: 'Loyalty profile loaded' });
});

export const redeemPoints = asyncHandler(async (req, res) => {
  const guest = await resolvePortalGuestProfile(req);
  const data = await loyaltyService.redeemLoyaltyPoints(req, guest._id, req.body);
  res.json({ success: true, data, message: 'Loyalty points redeemed successfully' });
});

export const listTiers = asyncHandler(async (_req, res) => {
  const tiers = await loyaltyService.listLoyaltyTiersAdmin();
  res.json({ success: true, data: { items: tiers }, message: 'Loyalty tiers loaded' });
});

export const updateTier = asyncHandler(async (req, res) => {
  const tier = await loyaltyService.updateLoyaltyTierAdmin(req, req.params.id, req.body);
  res.json({ success: true, data: { tier }, message: 'Loyalty tier updated' });
});

export const listAccounts = asyncHandler(async (req, res) => {
  const data = await loyaltyService.listLoyaltyAccountsAdmin(req.query);
  res.json({ success: true, data, message: 'Loyalty member accounts loaded' });
});

export const getGuestLoyaltyById = asyncHandler(async (req, res) => {
  const data = await loyaltyService.getGuestLoyaltySummary(req.params.guestId);
  res.json({ success: true, data, message: 'Guest loyalty details loaded' });
});

export const adjustGuestPoints = asyncHandler(async (req, res) => {
  const data = await loyaltyService.adjustLoyaltyPoints(req, req.params.guestId, req.body);
  res.json({ success: true, data, message: 'Loyalty points adjusted' });
});

export const runPointsExpiry = asyncHandler(async (_req, res) => {
  const data = await loyaltyService.expireInactiveLoyaltyPoints();
  res.json({ success: true, data, message: 'Loyalty expiry pass complete' });
});
