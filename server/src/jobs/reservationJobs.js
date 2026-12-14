import { registerJob } from './index.js';
import {
  processNoShows,
  releaseExpiredHolds,
  sendPreArrivalReminders,
} from '../services/reservationJobs.service.js';
import { logger } from '../utils/logger.js';

export function registerReservationJobs() {
  registerJob('release-expired-booking-holds', '* * * * *', async () => {
    const res = await releaseExpiredHolds();
    if (res.releasedCount > 0) {
      logger.info('Released expired booking holds', res);
    }
  });

  registerJob('process-no-show-bookings', '*/15 * * * *', async () => {
    const res = await processNoShows();
    if (res.markedCount > 0) {
      logger.info('Processed no-show bookings', res);
    }
  });

  registerJob('send-pre-arrival-reminders', '0 * * * *', async () => {
    const res = await sendPreArrivalReminders();
    if (res.sentCount > 0) {
      logger.info('Sent pre-arrival reminders', res);
    }
  });
}
