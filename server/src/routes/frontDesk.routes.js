import { Router } from 'express';
import * as frontDeskController from '../controllers/frontDesk.controller.js';
import { registerRouteDocs } from '../docs/swagger.js';
import {
  authenticate,
  authorize,
  authorizeAny,
  branchScope,
  requireStaff,
} from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { upload } from '../services/upload.service.js';
import {
  acknowledgeHandoverSchema,
  bookingIdParamSchema,
  checkInSchema,
  checkOutSchema,
  createHandoverSchema,
  dashboardQuerySchema,
  earlyDepartureSchema,
  extendStaySchema,
  folioChargeSchema,
  folioPaymentSchema,
  frontDeskPaymentIntentSchema,
  lateCheckoutDecisionSchema,
  lateCheckoutRequestSchema,
  listHandoversQuerySchema,
  roomChangeSchema,
  walkInCheckInSchema,
  walkInPaymentIntentSchema,
} from '../validators/frontDesk.validator.js';

const router = Router();

router.use(authenticate, requireStaff);

router.get(
  '/dashboard',
  branchScope({ queryKey: 'branchId' }),
  authorize('checkin.execute'),
  validate(dashboardQuerySchema),
  frontDeskController.getDashboard
);

router.post(
  '/upload-id',
  authorize('checkin.execute'),
  upload.single('idDocument'),
  frontDeskController.uploadIdDocument
);

router.post(
  '/walk-in/payment-intent',
  branchScope({ bodyKey: 'branchId' }),
  authorize('checkin.execute'),
  validate(walkInPaymentIntentSchema),
  frontDeskController.createWalkInPaymentIntent
);

router.post(
  '/walk-in',
  branchScope({ bodyKey: 'branchId' }),
  authorize('checkin.execute'),
  validate(walkInCheckInSchema),
  frontDeskController.walkInCheckIn
);

router.get(
  '/handovers',
  branchScope({ queryKey: 'branchId' }),
  authorize('checkin.execute'),
  validate(listHandoversQuerySchema),
  frontDeskController.listHandovers
);

router.post(
  '/handovers',
  branchScope({ bodyKey: 'branchId' }),
  authorize('checkin.execute'),
  validate(createHandoverSchema),
  frontDeskController.createHandover
);

router.post(
  '/handovers/:id/acknowledge',
  authorize('checkin.execute'),
  validate(acknowledgeHandoverSchema),
  frontDeskController.acknowledgeHandover
);

router.get(
  '/bookings/:id/check-in-preview',
  authorize('checkin.execute'),
  validate(bookingIdParamSchema),
  frontDeskController.getCheckInPreview
);

router.post(
  '/bookings/:id/payment-intent',
  authorize('checkin.execute'),
  validate(frontDeskPaymentIntentSchema),
  frontDeskController.createBookingPaymentIntent
);

router.post(
  '/bookings/:id/check-in',
  authorize('checkin.execute'),
  validate(checkInSchema),
  frontDeskController.checkIn
);

router.get(
  '/bookings/:id/registration-card.pdf',
  authorize('checkin.execute'),
  validate(bookingIdParamSchema),
  frontDeskController.getRegistrationCardPdf
);

router.get(
  '/bookings/:id/folio',
  authorizeAny('checkin.execute', 'billing.read'),
  validate(bookingIdParamSchema),
  frontDeskController.getFolio
);

router.post(
  '/bookings/:id/folio/charges',
  authorizeAny('checkin.execute', 'billing.write'),
  validate(folioChargeSchema),
  frontDeskController.postCharge
);

router.post(
  '/bookings/:id/folio/payments',
  authorizeAny('checkin.execute', 'billing.write'),
  validate(folioPaymentSchema),
  frontDeskController.recordPayment
);

router.post(
  '/bookings/:id/check-out',
  authorize('checkin.execute'),
  validate(checkOutSchema),
  frontDeskController.checkOut
);

router.post(
  '/bookings/:id/late-checkout',
  authorize('checkin.execute'),
  validate(lateCheckoutRequestSchema),
  frontDeskController.requestLateCheckout
);

router.patch(
  '/bookings/:id/late-checkout',
  authorize('checkin.execute'),
  validate(lateCheckoutDecisionSchema),
  frontDeskController.decideLateCheckout
);

router.post(
  '/bookings/:id/room-change',
  authorize('checkin.execute'),
  validate(roomChangeSchema),
  frontDeskController.roomChange
);

router.post(
  '/bookings/:id/extend-stay',
  authorize('checkin.execute'),
  validate(extendStaySchema),
  frontDeskController.extendStay
);

router.post(
  '/bookings/:id/early-departure',
  authorize('checkin.execute'),
  validate(earlyDepartureSchema),
  frontDeskController.earlyDeparture
);

registerRouteDocs('/front-desk/dashboard', {
  get: {
    tags: ['FrontDesk'],
    summary: 'Front desk operations snapshot (arrivals, in-house, departures, alerts, handovers)',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Front desk dashboard data' } },
  },
});
registerRouteDocs('/front-desk/walk-in', {
  post: {
    tags: ['FrontDesk'],
    summary: 'Create walk-in booking and check guest in atomically',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Walk-in checked in' } },
  },
});
registerRouteDocs('/front-desk/walk-in/payment-intent', {
  post: {
    tags: ['FrontDesk'],
    summary: 'Create a simulated payment intent for a walk-in stay',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Walk-in payment intent created' } },
  },
});
registerRouteDocs('/front-desk/upload-id', {
  post: {
    tags: ['FrontDesk'],
    summary: 'Upload guest ID document scan at front desk',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'ID document uploaded' } },
  },
});
registerRouteDocs('/front-desk/handovers', {
  get: {
    tags: ['FrontDesk'],
    summary: 'List front desk shift handovers',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Shift handovers list' } },
  },
  post: {
    tags: ['FrontDesk'],
    summary: 'Create a front desk shift handover note',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Shift handover created' } },
  },
});
registerRouteDocs('/front-desk/handovers/{id}/acknowledge', {
  post: {
    tags: ['FrontDesk'],
    summary: 'Acknowledge a front desk shift handover',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Handover acknowledged' } },
  },
});
registerRouteDocs('/front-desk/bookings/{id}/check-in-preview', {
  get: {
    tags: ['FrontDesk'],
    summary: 'Preview check-in readiness, eligible rooms, and pre-auth requirements',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Check-in preview' } },
  },
});
registerRouteDocs('/front-desk/bookings/{id}/registration-card.pdf', {
  get: {
    tags: ['FrontDesk'],
    summary: 'Download guest registration card PDF',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Registration card PDF' } },
  },
});
registerRouteDocs('/front-desk/bookings/{id}/check-in', {
  post: {
    tags: ['FrontDesk'],
    summary: 'Execute validated guest check-in (Ready/Available room, ID, preauth, keys, folio)',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Checked-in booking and opened folio' } },
  },
});
registerRouteDocs('/front-desk/bookings/{id}/check-out', {
  post: {
    tags: ['FrontDesk'],
    summary: 'Execute check-out (folio settlement check or audited manager override)',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Checked-out booking and settled folio' } },
  },
});
registerRouteDocs('/front-desk/bookings/{id}/folio', {
  get: {
    tags: ['FrontDesk'],
    summary: 'Get stay folio from front desk view',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Booking folio' } },
  },
});
registerRouteDocs('/front-desk/bookings/{id}/folio/charges', {
  post: {
    tags: ['FrontDesk'],
    summary: 'Post a charge to booking folio from front desk',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Charge posted' } },
  },
});
registerRouteDocs('/front-desk/bookings/{id}/folio/payments', {
  post: {
    tags: ['FrontDesk'],
    summary: 'Record a payment on booking folio from front desk',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Payment recorded' } },
  },
});
registerRouteDocs('/front-desk/bookings/{id}/payment-intent', {
  post: {
    tags: ['FrontDesk'],
    summary: 'Create a simulated payment intent for a booking at front desk',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Payment intent created' } },
  },
});
registerRouteDocs('/front-desk/bookings/{id}/room-change', {
  post: {
    tags: ['FrontDesk'],
    summary: 'Move in-house guest to another room with housekeeping & rate adjustments',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Room changed' } },
  },
});
registerRouteDocs('/front-desk/bookings/{id}/extend-stay', {
  post: {
    tags: ['FrontDesk'],
    summary: 'Extend in-house guest stay nights',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Stay extended' } },
  },
});
registerRouteDocs('/front-desk/bookings/{id}/early-departure', {
  post: {
    tags: ['FrontDesk'],
    summary: 'Process early departure for an in-house booking',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Early departure processed' } },
  },
});
registerRouteDocs('/front-desk/bookings/{id}/late-checkout', {
  post: {
    tags: ['FrontDesk'],
    summary: 'Request or apply late checkout for a booking',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Late checkout requested' } },
  },
  patch: {
    tags: ['FrontDesk'],
    summary: 'Approve or update late checkout status/fee',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Late checkout updated' } },
  },
});

export default router;
