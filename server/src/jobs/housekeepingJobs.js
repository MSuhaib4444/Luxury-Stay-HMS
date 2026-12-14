import { registerJob } from './index.js';
import {
  generateDailyStayoverTasks,
  runDueDeepCleanSchedules,
} from '../services/housekeeping.service.js';
import { logger } from '../utils/logger.js';

export function registerHousekeepingJobs() {
  registerJob('housekeeping.daily_stayover', '0 6 * * *', async () => {
    const result = await generateDailyStayoverTasks();
    logger.info('Daily stay-over housekeeping tasks generated', {
      createdCount: result.createdCount,
      skippedDndCount: result.skippedDndCount,
    });
  });

  registerJob('housekeeping.deep_clean_due', '15 6 * * *', async () => {
    const result = await runDueDeepCleanSchedules();
    logger.info('Recurring deep-clean schedule run completed', {
      generatedCount: result.generatedCount,
    });
  });
}
