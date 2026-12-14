import { registerJob } from './index.js';
import {
  runDuePreventiveSchedules,
  runSlaEscalationScan,
} from '../services/maintenance.service.js';
import { logger } from '../utils/logger.js';

export function registerMaintenanceJobs() {
  registerJob('maintenance.sla_escalation', '*/15 * * * *', async () => {
    const result = await runSlaEscalationScan();
    if (result.resolutionEscalations > 0 || result.responseBreaches > 0) {
      logger.warn('Maintenance SLA scan escalated overdue tickets', result);
    }
  });

  registerJob('maintenance.preventive_due', '30 6 * * *', async () => {
    const result = await runDuePreventiveSchedules();
    logger.info('Preventive maintenance schedules checked', {
      generatedCount: result.generatedCount,
    });
  });
}
