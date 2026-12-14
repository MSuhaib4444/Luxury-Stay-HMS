import { registerJob } from './index.js';
import { createBackupArchive } from '../services/backup.service.js';
import { runGovernanceRetentionJob } from '../services/privacy.service.js';
import { logger } from '../utils/logger.js';

export function registerGovernanceJobs() {
  registerJob('governance-scheduled-backup', '0 3 * * *', async () => {
    const result = await createBackupArchive({ type: 'Scheduled' });
    logger.info('Scheduled database backup archive completed', {
      storageKey: result.backup?.storageKey,
      sizeBytes: result.backup?.sizeBytes,
      retentionDeletedCount: result.backup?.retentionDeletedCount || 0,
    });
  });

  registerJob('governance-retention-cleanup', '15 3 * * *', async () => {
    const stats = await runGovernanceRetentionJob();
    logger.info('Governance retention cleanup run completed', stats);
  });
}
