import { Router } from 'express';
import * as publicController from '../controllers/public.controller.js';
import { registerRouteDocs } from '../docs/swagger.js';
import { optionalAuthenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { requireNotInMaintenance } from '../services/systemHealth.service.js';
import {
  publicTokenParamSchema,
  submitPublicTokenFeedbackSchema,
} from '../validators/feedback.validator.js';
import {
  confirmPublicBookingSchema,
  confirmPublicPaymentIntentSchema,
  contactEnquirySchema,
  cookieConsentSchema,
  createPublicBookingSchema,
  createPublicHoldSchema,
  createPublicPaymentIntentSchema,
  holdTokenParamSchema,
  publicAvailabilityQuerySchema,
  publicBookingIdSchema,
  publicRoomTypeDetailSchema,
  publicRoomTypesQuerySchema,
  publicServicesQuerySchema,
  updatePublicBookingSchema,
} from '../validators/public.validator.js';

const router = Router();

router.get('/highlights', publicController.getHighlights);
router.get('/branches', publicController.listBranches);
router.get('/branches/:idOrSlug', publicController.getBranchDetail);
router.get('/room-types', validate(publicRoomTypesQuerySchema), publicController.listRoomTypes);
router.get(
  '/room-types/:idOrSlug',
  validate(publicRoomTypeDetailSchema),
  publicController.getRoomTypeDetail
);
router.get('/rate-plans', publicController.listRatePlans);
router.get('/offers', publicController.listOffers);
router.get('/services', validate(publicServicesQuerySchema), publicController.listServices);
router.get('/testimonials', publicController.listTestimonials);
router.get(
  '/feedback/token/:token',
  validate(publicTokenParamSchema),
  publicController.verifyFeedbackToken
);
router.post(
  '/feedback/token/:token',
  validate(submitPublicTokenFeedbackSchema),
  publicController.submitFeedbackToken
);
router.get('/extras', publicController.listExtras);
router.get(
  '/availability',
  validate(publicAvailabilityQuerySchema),
  publicController.searchAvailability
);
router.post('/contact', validate(contactEnquirySchema), publicController.submitContact);
router.post(
  '/cookie-consent',
  optionalAuthenticate,
  validate(cookieConsentSchema),
  publicController.saveCookieConsent
);
router.get('/system-status', publicController.getSystemStatus);

router.post(
  '/holds',
  requireNotInMaintenance,
  validate(createPublicHoldSchema),
  publicController.createHold
);
router.get('/holds/:holdToken', validate(holdTokenParamSchema), publicController.getHold);
router.delete('/holds/:holdToken', validate(holdTokenParamSchema), publicController.releaseHold);

router.post(
  '/bookings',
  requireNotInMaintenance,
  optionalAuthenticate,
  validate(createPublicBookingSchema),
  publicController.createBooking
);
router.get(
  '/bookings/:id',
  optionalAuthenticate,
  validate(publicBookingIdSchema),
  publicController.getBooking
);
router.patch(
  '/bookings/:id',
  requireNotInMaintenance,
  optionalAuthenticate,
  validate(updatePublicBookingSchema),
  publicController.updateBooking
);
router.post(
  '/bookings/:id/confirm',
  requireNotInMaintenance,
  optionalAuthenticate,
  validate(confirmPublicBookingSchema),
  publicController.confirmPayAtHotel
);
router.get(
  '/bookings/:id/calendar.ics',
  optionalAuthenticate,
  validate(publicBookingIdSchema),
  publicController.downloadCalendarIcs
);

router.post(
  '/payments/intents',
  requireNotInMaintenance,
  optionalAuthenticate,
  validate(createPublicPaymentIntentSchema),
  publicController.createPaymentIntent
);
router.get(
  '/payments/intents/:id',
  optionalAuthenticate,
  validate(publicBookingIdSchema),
  publicController.getPaymentIntent
);
router.post(
  '/payments/intents/:id/confirm',
  requireNotInMaintenance,
  optionalAuthenticate,
  validate(confirmPublicPaymentIntentSchema),
  publicController.confirmPaymentIntent
);

registerRouteDocs('/public/highlights', {
  get: {
    tags: ['Public'],
    summary: 'Get public portfolio metrics, signature rooms, branches, and approved testimonials',
    responses: { 200: { description: 'Public highlights' } },
  },
});
registerRouteDocs('/public/branches', {
  get: {
    tags: ['Public'],
    summary: 'List active hotel branches without authentication',
    responses: { 200: { description: 'Active branches' } },
  },
});
registerRouteDocs('/public/branches/{idOrSlug}', {
  get: {
    tags: ['Public'],
    summary: 'Get branch details, active room types, and rate plans',
    responses: { 200: { description: 'Branch catalog' } },
  },
});
registerRouteDocs('/public/room-types', {
  get: {
    tags: ['Public'],
    summary: 'List active room types with optional filters and sorting',
    responses: { 200: { description: 'Filtered active room types' } },
  },
});
registerRouteDocs('/public/room-types/{idOrSlug}', {
  get: {
    tags: ['Public'],
    summary: 'Get room category details, rate plans, policies, and published reviews',
    responses: { 200: { description: 'Room type detail' } },
  },
});
registerRouteDocs('/public/rate-plans', {
  get: {
    tags: ['Public'],
    summary: 'List active rate plans (optionally filtered by branchId)',
    responses: { 200: { description: 'Active rate plans' } },
  },
});
registerRouteDocs('/public/offers', {
  get: {
    tags: ['Public'],
    summary: 'List active public promo codes, rate offers, and featured packages',
    responses: { 200: { description: 'Active public offers' } },
  },
});
registerRouteDocs('/public/services', {
  get: {
    tags: ['Public'],
    summary: 'List available guest services and branch facilities',
    responses: { 200: { description: 'Public services catalog' } },
  },
});
registerRouteDocs('/public/extras', {
  get: {
    tags: ['Public'],
    summary: 'List authoritative online booking extras catalog',
    responses: { 200: { description: 'Booking extras catalog' } },
  },
});
registerRouteDocs('/public/availability', {
  get: {
    tags: ['Public'],
    summary: 'Search availability with server rate plan quotes and alternative date suggestions',
    responses: { 200: { description: 'Availability results with quotes' } },
  },
});
registerRouteDocs('/public/contact', {
  post: {
    tags: ['Public'],
    summary: 'Submit a website contact enquiry and notify the branch front desk',
    responses: { 201: { description: 'Enquiry recorded' } },
  },
});
registerRouteDocs('/public/holds', {
  post: {
    tags: ['Public'],
    summary: 'Place a temporary atomic inventory hold for online booking checkout',
    responses: { 201: { description: 'Hold created' } },
  },
});
registerRouteDocs('/public/bookings', {
  post: {
    tags: ['Public'],
    summary: 'Create or update a pending online reservation from an active hold',
    responses: { 201: { description: 'Booking ready for review' } },
  },
});
registerRouteDocs('/public/bookings/{id}/confirm', {
  post: {
    tags: ['Public'],
    summary: 'Confirm a public pending reservation with PayAtHotel guarantee',
    responses: { 200: { description: 'Booking confirmed' } },
  },
});
registerRouteDocs('/public/bookings/{id}/calendar.ics', {
  get: {
    tags: ['Public'],
    summary: 'Download RFC-5545 calendar invite for a confirmed booking',
    responses: { 200: { description: 'Calendar file' } },
  },
});
registerRouteDocs('/public/payments/intents', {
  post: {
    tags: ['Public'],
    summary: 'Create a simulated payment intent for a public checkout booking',
    responses: { 201: { description: 'Payment intent created' } },
  },
});
registerRouteDocs('/public/payments/intents/{id}/confirm', {
  post: {
    tags: ['Public'],
    summary: 'Confirm a simulated payment intent for a public checkout booking',
    responses: { 200: { description: 'Payment outcome and confirmed booking' } },
  },
});
registerRouteDocs('/public/payments/intents/{id}', {
  get: {
    tags: ['Public'],
    summary: 'Get public payment intent status',
    responses: { 200: { description: 'Payment intent status' } },
  },
});
registerRouteDocs('/public/holds/{holdToken}', {
  get: {
    tags: ['Public'],
    summary: 'Get active inventory hold status',
    responses: { 200: { description: 'Hold status' } },
  },
  delete: {
    tags: ['Public'],
    summary: 'Release an active inventory hold',
    responses: { 200: { description: 'Hold released' } },
  },
});
registerRouteDocs('/public/bookings/{id}', {
  get: {
    tags: ['Public'],
    summary: 'Get public booking summary',
    responses: { 200: { description: 'Booking summary' } },
  },
  patch: {
    tags: ['Public'],
    summary: 'Update guest details or extras on a pending public booking',
    responses: { 200: { description: 'Booking updated' } },
  },
});
registerRouteDocs('/public/testimonials', {
  get: {
    tags: ['Public'],
    summary: 'List published guest testimonials',
    responses: { 200: { description: 'Testimonials list' } },
  },
});
registerRouteDocs('/public/feedback/token/{token}', {
  get: {
    tags: ['Public'],
    summary: 'Validate a post-stay feedback token',
    responses: { 200: { description: 'Feedback token context' } },
  },
  post: {
    tags: ['Public'],
    summary: 'Submit post-stay guest feedback using a token',
    responses: { 201: { description: 'Feedback submitted' } },
  },
});
registerRouteDocs('/public/cookie-consent', {
  post: {
    tags: ['Public'],
    summary: 'Record anonymous/guest cookie consent preferences',
    responses: { 200: { description: 'Cookie consent recorded' } },
  },
});
registerRouteDocs('/public/system-status', {
  get: {
    tags: ['Public'],
    summary: 'Get public system status and maintenance banner state',
    responses: { 200: { description: 'Public system status' } },
  },
});

export default router;
