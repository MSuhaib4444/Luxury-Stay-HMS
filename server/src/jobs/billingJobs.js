import { registerJob } from './index.js';
import { runNightAuditAllBranches } from '../services/nightAudit.service.js';
import { logger } from '../utils/logger.js';

export function registerBillingJobs() {
  registerJob('nightly-branch-audit', '59 23 * * *', async () => {
    const res = await runNightAuditAllBranches();
    logger.info('Nightly branch audit job finished', res);
  });
}
