import http from 'node:http';
import app from './app.js';
import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { initSockets } from './sockets/index.js';
import { startJobs, stopJobs } from './jobs/index.js';
import { registerPricingSuggestionsJob } from './jobs/pricingSuggestions.job.js';
import { registerReservationJobs } from './jobs/reservationJobs.js';
import { registerBillingJobs } from './jobs/billingJobs.js';
import { registerHousekeepingJobs } from './jobs/housekeepingJobs.js';
import { registerMaintenanceJobs } from './jobs/maintenanceJobs.js';
import { registerServiceJobs } from './jobs/serviceJobs.js';
// notificationJobs self-registers on import (TODO: export a register function like the rest)
import './jobs/notificationJobs.js';
import { registerReportJobs } from './jobs/reportJobs.js';
import { registerLoyaltyJobs } from './jobs/loyaltyJobs.js';
import { registerGovernanceJobs } from './jobs/governanceJobs.js';
import { logger } from './utils/logger.js';

const server = http.createServer(app);
initSockets(server);
registerPricingSuggestionsJob();
registerReservationJobs();
registerBillingJobs();
registerHousekeepingJobs();
registerMaintenanceJobs();
registerServiceJobs();
registerReportJobs();
registerLoyaltyJobs();
registerGovernanceJobs();

let isShuttingDown = false;

async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  logger.info(`Received ${signal}. Starting graceful shutdown...`);
  stopJobs();

  try {
    await disconnectDatabase();
  } catch (err) {
    logger.error('Error while closing MongoDB connection', { error: err.message });
  }

  server.close((err) => {
    if (err) {
      logger.error('Error while closing HTTP server', { error: err.message });
      process.exit(1);
    }
    logger.info('HTTP server closed');
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

async function start() {
  try {
    await connectDatabase();
    startJobs();
    server.listen(env.PORT, () => {
      console.log(`[server] listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
      logger.info(`Luxury Stay HMS server listening on port ${env.PORT} (${env.NODE_ENV})`);
    });
  } catch (err) {
    console.error('[server] failed to start:', err.message);
    logger.error(err.message);
    process.exit(1);
  }
}

start();
