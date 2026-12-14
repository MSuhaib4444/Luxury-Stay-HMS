import { BOOKING_EXTRAS_CATALOG } from '../services/extras.service.js';
import * as feedbackService from '../services/feedback.service.js';
import * as privacyService from '../services/privacy.service.js';
import * as publicSiteService from '../services/publicSite.service.js';
import * as reservationService from '../services/reservation.service.js';
import * as systemHealthService from '../services/systemHealth.service.js';
import { asyncHandler } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const getHighlights = asyncHandler(async (_req, res) => {
  const data = await publicSiteService.getPublicHighlights();
  return sendSuccess(res, { data });
});

export const listBranches = asyncHandler(async (_req, res) => {
  const data = await reservationService.listPublicBranches();
  return sendSuccess(res, { data });
});

export const getBranchDetail = asyncHandler(async (req, res) => {
  const data = await reservationService.getPublicBranchDetail(req.params.idOrSlug);
  return sendSuccess(res, { data });
});

export const listRoomTypes = asyncHandler(async (req, res) => {
  const data = await publicSiteService.listFilteredPublicRoomTypes(req.query);
  return sendSuccess(res, { data });
});

export const getRoomTypeDetail = asyncHandler(async (req, res) => {
  const data = await publicSiteService.getPublicRoomTypeDetail(req.params.idOrSlug, req.query);
  return sendSuccess(res, { data });
});

export const listRatePlans = asyncHandler(async (req, res) => {
  const data = await reservationService.listPublicRatePlans(req.query);
  return sendSuccess(res, { data });
});

export const listOffers = asyncHandler(async (_req, res) => {
  const data = await publicSiteService.getPublicOffers();
  return sendSuccess(res, { data });
});

export const listServices = asyncHandler(async (req, res) => {
  const data = await publicSiteService.getPublicServices(req.query);
  return sendSuccess(res, { data });
});

export const listExtras = asyncHandler(async (_req, res) => {
  return sendSuccess(res, { data: { items: BOOKING_EXTRAS_CATALOG } });
});

export const searchAvailability = asyncHandler(async (req, res) => {
  const data = await publicSiteService.searchPublicAvailability(req.query);
  return sendSuccess(res, { data });
});

export const submitContact = asyncHandler(async (req, res) => {
  const data = await publicSiteService.submitContactEnquiry(req, req.body);
  return sendSuccess(res, {
    statusCode: 201,
    data,
    message: 'Your enquiry has been received by our concierge team.',
  });
});

export const createHold = asyncHandler(async (req, res) => {
  const data = await publicSiteService.createPublicHold(req.body);
  return sendSuccess(res, {
    statusCode: 201,
    data,
    message: 'Inventory hold placed',
  });
});

export const getHold = asyncHandler(async (req, res) => {
  const data = await publicSiteService.getPublicHold(req.params.holdToken);
  return sendSuccess(res, { data });
});

export const releaseHold = asyncHandler(async (req, res) => {
  const data = await publicSiteService.releasePublicHold(req.params.holdToken);
  return sendSuccess(res, { data, message: 'Hold released' });
});

export const createBooking = asyncHandler(async (req, res) => {
  const data = await publicSiteService.createOrUpdatePublicBooking(req, req.body);
  return sendSuccess(res, {
    statusCode: 201,
    data,
    message: 'Reservation prepared for review',
  });
});

export const getBooking = asyncHandler(async (req, res) => {
  const data = await publicSiteService.getPublicBooking(req, req.params.id);
  return sendSuccess(res, { data });
});

export const updateBooking = asyncHandler(async (req, res) => {
  const data = await publicSiteService.updatePublicBooking(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'Reservation updated' });
});

export const confirmPayAtHotel = asyncHandler(async (req, res) => {
  const data = await publicSiteService.confirmPublicBookingPayAtHotel(req, req.params.id, req.body);
  return sendSuccess(res, { data, message: 'Reservation confirmed with Pay at Hotel guarantee' });
});

export const downloadCalendarIcs = asyncHandler(async (req, res) => {
  const { reference, ics } = await publicSiteService.getPublicBookingIcs(req, req.params.id);
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${reference}.ics"`);
  return res.status(200).send(ics);
});

export const createPaymentIntent = asyncHandler(async (req, res) => {
  const data = await publicSiteService.createPublicPaymentIntent(req, req.body);
  return sendSuccess(res, {
    statusCode: data.idempotentReplay ? 200 : 201,
    data,
    message: 'Payment intent ready',
  });
});

export const getPaymentIntent = asyncHandler(async (req, res) => {
  const data = await publicSiteService.getPublicPaymentIntent(req, req.params.id);
  return sendSuccess(res, { data });
});

export const confirmPaymentIntent = asyncHandler(async (req, res) => {
  const data = await publicSiteService.confirmPublicPaymentIntent(req, req.params.id, req.body);
  const msg = data.requiresAction
    ? '3-D Secure verification required'
    : data.intent?.status === 'Failed'
      ? data.intent.failureMessage || 'Payment failed'
      : 'Payment confirmed';
  return sendSuccess(res, { data, message: msg });
});

export const listTestimonials = asyncHandler(async (req, res) => {
  const data = await publicSiteService.getPublicTestimonials(req.query);
  return sendSuccess(res, { data });
});

export const verifyFeedbackToken = asyncHandler(async (req, res) => {
  const data = await feedbackService.verifyPublicFeedbackToken(req.params.token);
  return sendSuccess(res, { data });
});

export const submitFeedbackToken = asyncHandler(async (req, res) => {
  const data = await feedbackService.submitPublicTokenFeedback(req.params.token, req.body);
  return sendSuccess(res, {
    statusCode: 201,
    data,
    message: 'Thank you for sharing your reflections on your stay',
  });
});

export const saveCookieConsent = asyncHandler(async (req, res) => {
  const data = await privacyService.recordPublicCookieConsent(req, req.body);
  return sendSuccess(res, {
    statusCode: 201,
    data,
    message: 'Cookie preferences saved',
  });
});

export const getSystemStatus = asyncHandler(async (_req, res) => {
  const data = await systemHealthService.getMaintenanceStatus();
  return sendSuccess(res, { data });
});
