import * as portalService from '../services/portal.service.js';
import * as privacyService from '../services/privacy.service.js';
import { BadRequestError, asyncHandler } from '../utils/errors.js';

export const getDashboard = asyncHandler(async (req, res) => {
  const data = await portalService.getPortalDashboard(req);
  res.json({ success: true, data, message: 'Guest portal overview loaded' });
});

export const listStays = asyncHandler(async (req, res) => {
  const data = await portalService.listGuestStays(req, req.query);
  res.json({ success: true, data, message: 'Guest stays loaded' });
});

export const getStayDetail = asyncHandler(async (req, res) => {
  const data = await portalService.getGuestStayDetail(req, req.params.id);
  res.json({ success: true, data, message: 'Stay details loaded' });
});

export const uploadIdDocument = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new BadRequestError('Please attach an image or PDF identification document');
  }
  const url = `/uploads/${req.file.filename}`;
  res.status(201).json({
    success: true,
    data: { url, originalName: req.file.originalname, mimeType: req.file.mimetype },
    message: 'Identification document uploaded',
  });
});

export const submitPreCheckIn = asyncHandler(async (req, res) => {
  const data = await portalService.submitDigitalPreCheckIn(req, req.params.id, req.body);
  res.json({
    success: true,
    data,
    message: 'Digital pre-check-in complete; reception has been notified',
  });
});

export const downloadConfirmationPdf = asyncHandler(async (req, res) => {
  const { booking, buffer } = await portalService.getGuestConfirmationPdf(req, req.params.id);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${booking.reference}-confirmation.pdf"`
  );
  res.send(buffer);
});

export const listBilling = asyncHandler(async (req, res) => {
  const data = await portalService.listGuestBilling(req);
  res.json({ success: true, data, message: 'Billing statements and invoices loaded' });
});

export const createFolioPaymentIntent = asyncHandler(async (req, res) => {
  const data = await portalService.createGuestFolioPaymentIntent(req, req.params.id, req.body);
  res.status(201).json({
    success: true,
    data,
    message: 'Folio settlement intent prepared',
  });
});

export const downloadInvoicePdf = asyncHandler(async (req, res) => {
  const { invoiceNumber, buffer } = await portalService.downloadGuestInvoicePdf(req, req.params.id);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${invoiceNumber}.pdf"`);
  res.send(buffer);
});

export const listFeedback = asyncHandler(async (req, res) => {
  const data = await portalService.listGuestFeedback(req);
  res.json({ success: true, data, message: 'Guest feedback loaded' });
});

export const getProfile = asyncHandler(async (req, res) => {
  const data = await portalService.getGuestProfileDetail(req);
  res.json({ success: true, data, message: 'Guest profile loaded' });
});

export const updateProfile = asyncHandler(async (req, res) => {
  const data = await portalService.updateGuestProfileDetail(req, req.body);
  res.json({ success: true, data, message: 'Profile and preferences saved' });
});

export const getPrivacyOverview = asyncHandler(async (req, res) => {
  const data = await privacyService.getGuestPrivacyOverview(req);
  res.json({ success: true, data, message: 'Privacy preferences and history loaded' });
});

export const updatePrivacyConsents = asyncHandler(async (req, res) => {
  const data = await privacyService.updateGuestConsents(req, req.body);
  res.json({ success: true, data, message: 'Consent preferences recorded' });
});

export const exportPrivacyData = asyncHandler(async (req, res) => {
  const exported = await privacyService.downloadGuestPrivacyExport(req, req.query.format);
  res.setHeader('Content-Type', exported.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
  return res.status(200).send(exported.body);
});

export const createPrivacyRequest = asyncHandler(async (req, res) => {
  const data = await privacyService.submitGuestDataRequest(req, req.body);
  res.status(201).json({
    success: true,
    data,
    message: 'Your privacy request has been logged with a 30-day response deadline',
  });
});
