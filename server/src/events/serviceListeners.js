import { DOMAIN_EVENTS, onDomainEvent } from './domainEvents.js';
import { postDeliveredServiceToFolio } from '../services/guestServices.service.js';
import { logger } from '../utils/logger.js';

let registered = false;

export function registerServiceEventListeners() {
  if (registered) return;
  registered = true;

  onDomainEvent(DOMAIN_EVENTS.SERVICE_DELIVERED, async (payload) => {
    if (!payload?.requestId) return;
    try {
      await postDeliveredServiceToFolio(payload.requestId, payload.actorId || null);
    } catch (err) {
      logger.error('Service delivery folio auto-billing failed', {
        requestId: payload.requestId,
        error: err?.message,
      });
    }
  });
}
