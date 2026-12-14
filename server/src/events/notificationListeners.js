import { DOMAIN_EVENTS, onDomainEvent } from './domainEvents.js';
import {
  dispatchEventNotifications,
  NOTIFICATION_RULES,
} from '../services/notification.service.js';
import { logger } from '../utils/logger.js';

let registered = false;

export function registerNotificationEventListeners() {
  if (registered) return;
  registered = true;

  for (const eventName of Object.keys(NOTIFICATION_RULES)) {
    onDomainEvent(eventName, async (payload) => {
      if (process.env.SEED_SUPPRESS_HISTORICAL_NOTIFICATIONS === 'true') {
        return;
      }
      try {
        await dispatchEventNotifications(eventName, payload);
      } catch (err) {
        logger.error('Notification rule dispatch failed', {
          eventName,
          error: err?.message || String(err),
        });
      }
    });
  }

  logger.info(
    `Notification event listeners registered (${Object.keys(NOTIFICATION_RULES).length} rules)`
  );
}

export { DOMAIN_EVENTS };
