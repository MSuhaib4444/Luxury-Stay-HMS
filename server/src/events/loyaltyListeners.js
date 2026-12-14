import { DOMAIN_EVENTS, onDomainEvent } from './domainEvents.js';
import { accrueLoyaltyOnCheckout } from '../services/loyalty.service.js';
import { logger } from '../utils/logger.js';

let registered = false;

export function registerLoyaltyEventListeners() {
  if (registered) return;
  registered = true;

  onDomainEvent(DOMAIN_EVENTS.LOYALTY_ACCRUAL_EARNED, async (payload) => {
    const result = await accrueLoyaltyOnCheckout(payload);
    if (!result.skipped) {
      logger.info('Loyalty points accrued on checkout', {
        bookingId: payload.bookingId,
        guestId: payload.guestId,
        pointsEarned: result.pointsEarned,
        tierUpgradedTo: result.tierUpgradedTo,
      });
    }
  });
}
