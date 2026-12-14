import { registerJob } from './index.js';
import { expireInactiveLoyaltyPoints } from '../services/loyalty.service.js';
import { logger } from '../utils/logger.js';

export function registerLoyaltyJobs() {
  registerJob('loyalty-points-expiry', '30 2 * * *', async () => {
    const result = await expireInactiveLoyaltyPoints();
    if (result.expiredAccounts > 0) {
      logger.info('Expired inactive loyalty points', result);
    }
  });
}
