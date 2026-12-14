import { DOMAIN_EVENTS, onDomainEvent } from './domainEvents.js';
import {
  issueFeedbackTokenForBooking,
  recordServiceRatingFeedback,
} from '../services/feedback.service.js';
import { Booking, ServiceRequest } from '../models/index.js';
import { logger } from '../utils/logger.js';

let registered = false;

export function registerFeedbackEventListeners() {
  if (registered) return;
  registered = true;

  onDomainEvent(DOMAIN_EVENTS.FEEDBACK_REQUEST_SCHEDULED, async (payload) => {
    if (!payload?.bookingId) return;
    try {
      await issueFeedbackTokenForBooking(payload.bookingId, { sendEmail: true });
    } catch (err) {
      logger.error('Failed issuing post-stay feedback token on checkout', {
        bookingId: payload.bookingId,
        error: err?.message,
      });
    }
  });

  onDomainEvent(DOMAIN_EVENTS.SERVICE_RATED, async (payload) => {
    if (!payload?.requestId || !payload?.rating) return;
    try {
      const reqDoc = await ServiceRequest.findById(payload.requestId).lean();
      if (!reqDoc) return;
      const booking = await Booking.findById(reqDoc.booking).lean();
      await recordServiceRatingFeedback({
        branchId: reqDoc.branch,
        requestId: reqDoc._id,
        bookingId: reqDoc.booking,
        guestId: reqDoc.guest,
        roomId: reqDoc.room || booking?.lines?.[0]?.assignedRooms?.[0] || null,
        roomTypeId: booking?.lines?.[0]?.roomType || null,
        department: reqDoc.department || 'General',
        staffId: reqDoc.deliveredBy || reqDoc.assignedTo || null,
        rating: payload.rating,
        comment: reqDoc.serviceRating?.comment || '',
        ratedBy: reqDoc.serviceRating?.ratedBy || null,
      });
    } catch (err) {
      logger.error('Failed linking service rating to feedback', {
        requestId: payload.requestId,
        error: err?.message,
      });
    }
  });
}
