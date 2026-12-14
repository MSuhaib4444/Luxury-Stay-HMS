import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { restoreBackupArchive } from '../services/backup.service.js';
import { logger } from '../utils/logger.js';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--file' && argv[i + 1]) {
      args.file = argv[i + 1];
      i += 1;
    } else if (token.startsWith('--file=')) {
      args.file = token.slice('--file='.length);
    } else if (token === '--confirm' && argv[i + 1]) {
      args.confirm = argv[i + 1];
      i += 1;
    } else if (token.startsWith('--confirm=')) {
      args.confirm = token.slice('--confirm='.length);
    }
  }
  return args;
}

export async function runRestoreCli(argv = process.argv.slice(2)) {
  const { file, confirm } = parseArgs(argv);
  if (!file) {
    throw new Error(
      'Missing --file argument. Example: npm run restore-backup -- --file <filename.json.gz> --confirm YES'
    );
  }
  if (confirm !== 'YES') {
    throw new Error('Restore aborted: pass --confirm YES to proceed with database restore');
  }

  await connectDatabase();
  try {
    const summary = await restoreBackupArchive({
      storageKey: file,
      confirmPhrase: 'CONFIRM_RESTORE',
    });
    logger.info('Backup archive restored cleanly via CLI', summary);
    return summary;
  } finally {
    await disconnectDatabase();
  }
}

const isMainModule =
  process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));

if (isMainModule) {
  runRestoreCli()
    .then(() => process.exit(0))
    .catch((err) => {
      logger.error('Backup restore CLI failed', { error: err.message });
      process.exit(1);
    });
}
