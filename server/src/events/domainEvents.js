import { EventEmitter } from 'node:events';
import { logger } from '../utils/logger.js';

export const DOMAIN_EVENTS = {
  ROOM_STATUS_CHANGED: 'room.status.changed',
  BOOKING_CREATED: 'booking.created',
  BOOKING_CONFIRMED: 'booking.confirmed',
  BOOKING_MODIFIED: 'booking.modified',
  BOOKING_CANCELLED: 'booking.cancelled',
  BOOKING_CHECKED_IN: 'booking.checked_in',
  BOOKING_CHECKED_OUT: 'booking.checked_out',
  BOOKING_ROOM_CHANGED: 'booking.room_changed',
  BOOKING_REMINDER_DUE: 'booking.reminder.due',
  CHECKOUT_REMINDER_DUE: 'booking.checkout_reminder.due',
  ARRIVAL_DUE: 'front_desk.arrival.due',
  LATE_CHECKOUT_REQUESTED: 'front_desk.late_checkout.requested',
  LATE_CHECKOUT_DECIDED: 'front_desk.late_checkout.decided',
  OCCUPANCY_THRESHOLD_REACHED: 'pricing.occupancy.threshold',
  REFUND_REQUESTED: 'billing.refund.requested',
  UNPAID_FOLIOS_FLAGGED: 'billing.unpaid_folios.flagged',
  HOUSEKEEPING_TASK_REQUESTED: 'housekeeping.task.requested',
  HOUSEKEEPING_TASK_ASSIGNED: 'housekeeping.task.assigned',
  HOUSEKEEPING_TASK_COMPLETED: 'housekeeping.task.completed',
  HOUSEKEEPING_TASK_INSPECTED: 'housekeeping.task.inspected',
  HOUSEKEEPING_TASK_REJECTED: 'housekeeping.task.rejected',
  MAINTENANCE_TICKET_DRAFTED: 'maintenance.ticket.drafted',
  MAINTENANCE_TICKET_CREATED: 'maintenance.ticket.created',
  MAINTENANCE_TICKET_ASSIGNED: 'maintenance.ticket.assigned',
  MAINTENANCE_TICKET_STATUS_CHANGED: 'maintenance.ticket.status_changed',
  MAINTENANCE_SLA_ESCALATED: 'maintenance.sla.escalated',
  MAINTENANCE_BOOKING_CONFLICT: 'maintenance.booking.conflict',
  SUPPLY_LOW_STOCK: 'housekeeping.supply.low_stock',
  FEEDBACK_REQUEST_SCHEDULED: 'feedback.request.scheduled',
  LOYALTY_ACCRUAL_EARNED: 'loyalty.accrual.earned',
  HANDOVER_CREATED: 'front_desk.handover.created',
  HANDOVER_ACKNOWLEDGED: 'front_desk.handover.acknowledged',
  NIGHT_AUDIT_COMPLETED: 'billing.night_audit.completed',
  INVOICE_FINALISED: 'billing.invoice.finalised',
  CREDIT_NOTE_ISSUED: 'billing.credit_note.issued',
  REFUND_APPROVED: 'billing.refund.approved',
  CASH_UP_RECONCILED: 'billing.cash_up.reconciled',
  SERVICE_DELIVERED: 'service.delivered',
  SERVICE_REQUEST_CREATED: 'service.request.created',
  SERVICE_RATED: 'service.rated',
  WAKEUP_CALL_DUE: 'service.wakeup.due',
  FEEDBACK_LOW_RATING: 'feedback.low_rating',
};

// Bump default listener cap (10) since multiple modules subscribe to booking/folio events
const bus = new EventEmitter();
bus.setMaxListeners(50);

export function onDomainEvent(eventName, listener) {
  bus.on(eventName, listener);
  return () => bus.off(eventName, listener);
}

export function offDomainEvent(eventName, listener) {
  bus.off(eventName, listener);
}

export async function emitDomainEvent(eventName, payload) {
  const listeners = bus.rawListeners(eventName);
  if (listeners.length === 0) return;

  await Promise.all(
    listeners.map(async (listener) => {
      try {
        await listener(payload);
      } catch (err) {
        // Isolate listener failures so one broken side-effect doesn't abort the main request
        console.error(`[events] listener failed for ${eventName}:`, err?.message || err);
        logger.error('Domain event listener error', {
          eventName,
          error: err?.message || String(err),
        });
      }
    })
  );
}
