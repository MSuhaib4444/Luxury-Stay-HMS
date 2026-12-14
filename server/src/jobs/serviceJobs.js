import { registerJob } from './index.js';
import {
  generatePreArrivalOccasionRequests,
  processDueWakeUpCalls,
} from '../services/guestServices.service.js';
import { logger } from '../utils/logger.js';

export function registerServiceJobs() {
  registerJob('services.wakeup_due', '* * * * *', async () => {
    const res = await processDueWakeUpCalls();
    if (res.surfacedCount > 0) {
      logger.info('Surfaced due wake-up calls', res);
    }
  });

  registerJob('services.occasion_pre_arrival', '0 7 * * *', async () => {
    const res = await generatePreArrivalOccasionRequests();
    if (res.createdCount > 0) {
      logger.info('Generated pre-arrival special occasion welcome amenities', {
        createdCount: res.createdCount,
      });
    }
  });
}
