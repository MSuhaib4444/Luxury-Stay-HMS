import { Router } from 'express';
import * as reservationController from '../controllers/reservation.controller.js';
import { registerRouteDocs } from '../docs/swagger.js';
import {
  authenticate,
  authorize,
  authorizeAny,
  branchScope,
  requireStaff,
} from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  addBookingNoteSchema,
  assignRoomSchema,
  bookingIdParamSchema,
  calendarQuerySchema,
  cancelBookingSchema,
  confirmBookingSchema,
  convertToGroupSchema,
  createBookingSchema,
  dayListsQuerySchema,
  listBookingsQuerySchema,
  modifyBookingSchema,
  moveBookingSchema,
  specialRequestsSchema,
  transitionBookingStatusSchema,
} from '../validators/reservation.validator.js';

const router = Router();

function staffBranchScope(options = {}) {
  const scope = branchScope(options);
  return (req, res, next) => {
    if (req.user?.roleName === 'Guest') return next();
    return scope(req, res, next);
  };
}

router.use(authenticate);

router.get(
  '/calendar',
  requireStaff,
  branchScope({ queryKey: 'branchId' }),
  authorize('bookings.read'),
  validate(calendarQuerySchema),
  reservationController.getCalendar
);

router.get(
  '/day-lists',
  requireStaff,
  branchScope({ queryKey: 'branchId' }),
  authorize('bookings.read'),
  validate(dayListsQuerySchema),
  reservationController.getDayLists
);

router.get(
  '/',
  staffBranchScope({ queryKey: 'branchId' }),
  authorize('bookings.read'),
  validate(listBookingsQuerySchema),
  reservationController.list
);

router.post(
  '/',
  staffBranchScope({ bodyKey: 'branchId' }),
  authorize('bookings.create'),
  validate(createBookingSchema),
  reservationController.create
);

router.get(
  '/:id',
  staffBranchScope(),
  authorize('bookings.read'),
  validate(bookingIdParamSchema),
  reservationController.getById
);

router.get(
  '/:id/cancellation-preview',
  staffBranchScope(),
  authorize('bookings.read'),
  validate(bookingIdParamSchema),
  reservationController.getCancellationPreview
);

router.patch(
  '/:id',
  staffBranchScope(),
  authorizeAny('bookings.update', 'guest.self'),
  validate(modifyBookingSchema),
  reservationController.modify
);

router.patch(
  '/:id/special-requests',
  staffBranchScope(),
  authorizeAny('bookings.update', 'guest.self'),
  validate(specialRequestsSchema),
  reservationController.updateSpecialRequests
);

router.post(
  '/:id/validate-move',
  requireStaff,
  branchScope(),
  authorizeAny('bookings.update', 'checkin.execute'),
  validate(moveBookingSchema),
  reservationController.validateMove
);

router.post(
  '/:id/move',
  requireStaff,
  branchScope(),
  authorizeAny('bookings.update', 'checkin.execute'),
  validate(moveBookingSchema),
  reservationController.move
);

router.post(
  '/:id/notes',
  requireStaff,
  branchScope(),
  authorize('bookings.update'),
  validate(addBookingNoteSchema),
  reservationController.addNote
);

router.post(
  '/:id/resend-confirmation',
  requireStaff,
  branchScope(),
  authorizeAny('bookings.read', 'bookings.update'),
  validate(bookingIdParamSchema),
  reservationController.resendConfirmation
);

router.post(
  '/:id/convert-to-group',
  requireStaff,
  branchScope(),
  authorize('bookings.update'),
  validate(convertToGroupSchema),
  reservationController.convertToGroup
);

router.post(
  '/:id/confirm',
  staffBranchScope(),
  authorizeAny('bookings.create', 'bookings.update', 'guest.self'),
  validate(confirmBookingSchema),
  reservationController.confirm
);

router.post(
  '/:id/cancel',
  staffBranchScope(),
  authorize('bookings.cancel'),
  validate(cancelBookingSchema),
  reservationController.cancel
);

router.patch(
  '/:id/assign-room',
  requireStaff,
  branchScope(),
  authorizeAny('bookings.update', 'checkin.execute'),
  validate(assignRoomSchema),
  reservationController.assignRoom
);

router.patch(
  '/:id/status',
  requireStaff,
  branchScope(),
  authorizeAny('bookings.update', 'checkin.execute', 'bookings.cancel'),
  validate(transitionBookingStatusSchema),
  reservationController.transitionStatus
);

registerRouteDocs('/reservations', {
  get: {
    tags: ['Reservations'],
    summary: 'List reservations (own-only for guests, branch-scoped for staff)',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Paginated reservations list' } },
  },
  post: {
    tags: ['Reservations'],
    summary: 'Create a Pending or confirmed staff/guest reservation inside a MongoDB transaction',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Reservation created' } },
  },
});
registerRouteDocs('/reservations/calendar', {
  get: {
    tags: ['Reservations'],
    summary:
      'Fetch staff tape-chart calendar grid (7, 14, or 30 days) with rooms, OOO blocks, and bars',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Calendar grid payload' } },
  },
});
registerRouteDocs('/reservations/day-lists', {
  get: {
    tags: ['Reservations'],
    summary:
      'Fetch daily Arrivals, Departures, and In-house reservation lists with search and filters',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Day lists payload' } },
  },
});
registerRouteDocs('/reservations/{id}', {
  get: {
    tags: ['Reservations'],
    summary: 'Get reservation detail and recorded payment intents',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Reservation detail' } },
  },
  patch: {
    tags: ['Reservations'],
    summary: 'Modify reservation dates, room types, rate plans, or guests atomically',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Reservation updated' } },
  },
});
registerRouteDocs('/reservations/{id}/validate-move', {
  post: {
    tags: ['Reservations'],
    summary: 'Validate a calendar drag-move or stay-length resize before commit',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Validation result and price delta preview' } },
  },
});
registerRouteDocs('/reservations/{id}/move', {
  post: {
    tags: ['Reservations'],
    summary: 'Commit a calendar drag-move or stay-length resize atomically',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Reservation moved/resized' } },
  },
});
registerRouteDocs('/reservations/{id}/cancellation-preview', {
  get: {
    tags: ['Reservations'],
    summary: 'Preview frozen-policy cancellation fee and refund eligibility',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Cancellation fee preview' } },
  },
});
registerRouteDocs('/reservations/{id}/notes', {
  post: {
    tags: ['Reservations'],
    summary: 'Append a staff-only note onto a reservation',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Staff note added' } },
  },
});
registerRouteDocs('/reservations/{id}/resend-confirmation', {
  post: {
    tags: ['Reservations'],
    summary: 'Resend confirmation email with .ics itinerary to guest',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Confirmation sent' } },
  },
});
registerRouteDocs('/reservations/{id}/convert-to-group', {
  post: {
    tags: ['Reservations'],
    summary: 'Convert a reservation to a group booking and optionally add room lines',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Converted to group booking' } },
  },
});
registerRouteDocs('/reservations/{id}/cancel', {
  post: {
    tags: ['Reservations'],
    summary: 'Cancel reservation, apply policy fee, and release inventory',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Reservation cancelled' } },
  },
});
registerRouteDocs('/reservations/{id}/confirm', {
  post: {
    tags: ['Reservations'],
    summary: 'Confirm a Pending reservation using PayAtHotel guarantee',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Reservation confirmed' } },
  },
});
registerRouteDocs('/reservations/{id}/assign-room', {
  patch: {
    tags: ['Reservations'],
    summary: 'Assign or unassign specific physical rooms to a booking line',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Room assignment updated' } },
  },
});
registerRouteDocs('/reservations/{id}/status', {
  patch: {
    tags: ['Reservations'],
    summary: 'Transition booking status via validated state machine',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Status updated' } },
  },
});
registerRouteDocs('/reservations/{id}/special-requests', {
  patch: {
    tags: ['Reservations'],
    summary: 'Update special requests on a reservation',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Special requests updated' } },
  },
});

export default router;
