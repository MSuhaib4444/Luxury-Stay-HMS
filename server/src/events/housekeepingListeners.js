import { DOMAIN_EVENTS, onDomainEvent } from './domainEvents.js';
import { createTask } from '../services/housekeeping.service.js';
import { logger } from '../utils/logger.js';

let registered = false;

async function handleHousekeepingTaskRequested(payload) {
  if (!payload?.roomId || !payload?.branchId) return;

  const taskType = payload.taskType || 'CheckoutClean';
  const sourceRef = payload.bookingId
    ? `booking:${payload.bookingId}:${taskType}:room:${payload.roomId}`
    : '';

  const priorityTag =
    taskType === 'CheckoutClean'
      ? 'Checkout'
      : taskType === 'SpecialRequest'
        ? 'MakeUpRoom'
        : 'Standard';

  await createTask({
    branchId: payload.branchId,
    roomId: payload.roomId,
    bookingId: payload.bookingId || null,
    taskType,
    priority: payload.priority || (taskType === 'CheckoutClean' ? 'High' : 'Medium'),
    priorityTag,
    notes: payload.reference ? `From ${payload.reference}` : '',
    sourceType: taskType,
    sourceRef,
  });
}

async function handleBookingCheckedOut(payload) {
  if (!payload?.branchId || !payload?.bookingId) return;
  const roomIds = Array.isArray(payload.roomIds)
    ? payload.roomIds
    : payload.rooms?.map((r) => r.roomId).filter(Boolean) || [];

  for (const roomId of roomIds) {
    const sourceRef = `booking:${payload.bookingId}:CheckoutClean:room:${roomId}`;
    await createTask({
      branchId: payload.branchId,
      roomId,
      bookingId: payload.bookingId,
      taskType: 'CheckoutClean',
      priority: 'High',
      priorityTag: 'Checkout',
      notes: payload.reference ? `Checkout clean for ${payload.reference}` : 'Checkout clean',
      sourceType: 'CheckoutClean',
      sourceRef,
    });
  }
}

export function registerHousekeepingEventListeners() {
  if (registered) return;
  registered = true;

  onDomainEvent(DOMAIN_EVENTS.HOUSEKEEPING_TASK_REQUESTED, async (payload) => {
    try {
      await handleHousekeepingTaskRequested(payload);
    } catch (err) {
      logger.error('Housekeeping listener error (HOUSEKEEPING_TASK_REQUESTED)', {
        error: err?.message,
        roomId: payload?.roomId,
      });
    }
  });

  onDomainEvent(DOMAIN_EVENTS.BOOKING_CHECKED_OUT, async (payload) => {
    try {
      await handleBookingCheckedOut(payload);
    } catch (err) {
      logger.error('Housekeeping listener error (BOOKING_CHECKED_OUT)', {
        error: err?.message,
        bookingId: payload?.bookingId,
      });
    }
  });
}
