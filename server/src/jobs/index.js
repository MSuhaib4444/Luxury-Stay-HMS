import cron from 'node-cron';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

const registry = [];

export function registerJob(name, expression, handler) {
  registry.push({
    name,
    expression,
    handler,
    task: null,
    lastRunAt: null,
    lastCompletedAt: null,
    lastDurationMs: null,
    lastStatus: 'idle',
    lastError: '',
    runCount: 0,
  });
}

export function startJobs() {
  if (!env.ENABLE_JOBS) {
    logger.info('Background jobs disabled (ENABLE_JOBS=false)');
    return [];
  }

  for (const job of registry) {
    if (job.task) continue;
    job.task = cron.schedule(job.expression, async () => {
      const startedAt = Date.now();
      job.lastRunAt = new Date();
      job.lastStatus = 'running';
      job.runCount += 1;
      logger.info(`Job started: ${job.name}`);
      try {
        await job.handler();
        job.lastCompletedAt = new Date();
        job.lastDurationMs = Date.now() - startedAt;
        job.lastStatus = 'ok';
        job.lastError = '';
        logger.info(`Job completed: ${job.name} (${job.lastDurationMs}ms)`);
      } catch (err) {
        job.lastCompletedAt = new Date();
        job.lastDurationMs = Date.now() - startedAt;
        job.lastStatus = 'error';
        job.lastError = err.message || 'Unknown job failure';
        console.error(`[jobs] ${job.name} failed:`, err.message);
        logger.error(`Job failed: ${job.name}`, { error: err.message });
      }
    });
    logger.info(`Scheduled job registered: ${job.name} (${job.expression})`);
  }

  return registry;
}

export function getJobStatuses() {
  return registry.map((j) => ({
    name: j.name,
    expression: j.expression,
    enabled: Boolean(env.ENABLE_JOBS),
    scheduled: Boolean(j.task),
    lastRunAt: j.lastRunAt,
    lastCompletedAt: j.lastCompletedAt,
    lastDurationMs: j.lastDurationMs,
    lastStatus: j.lastStatus,
    lastError: j.lastError,
    runCount: j.runCount,
  }));
}

export function stopJobs() {
  for (const job of registry) {
    if (job.task) {
      job.task.stop();
      job.task = null;
    }
  }
}
