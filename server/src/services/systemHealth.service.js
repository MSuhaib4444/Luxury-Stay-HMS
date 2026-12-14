import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import {
  AuditLog,
  BackupRecord,
  DataRequest,
  HousekeepingTask,
  MaintenanceTicket,
  Refund,
} from '../models/index.js';
import { getDbState } from '../config/db.js';
import { env } from '../config/env.js';
import { getJobStatuses } from '../jobs/index.js';
import { audit } from '../utils/audit.js';
import { AppError } from '../utils/errors.js';
import { redactSecrets } from '../utils/redact.js';
import { getEffectiveSettings, updateSettings } from './settings.service.js';

const REQUEST_METRICS_WINDOW_SIZE = 24;
let recentLogRing = [];

export function recordSystemTelemetryEntry(entry) {
  recentLogRing.push({
    timestamp: new Date().toISOString(),
    level: entry.level || 'info',
    message: String(redactSecrets(entry.message || '')),
    statusCode: entry.statusCode || 200,
    path: entry.path || '',
  });
  if (recentLogRing.length > 200) {
    recentLogRing = recentLogRing.slice(-200);
  }
}

function readLogLinesFromDisk(limit = 400) {
  const logDir = path.resolve(env.LOG_DIR || 'logs');
  if (!fs.existsSync(logDir)) return [];

  const files = fs
    .readdirSync(logDir)
    .filter((f) => f.endsWith('.log'))
    .map((f) => ({
      name: f,
      fullPath: path.join(logDir, f),
      mtimeMs: fs.statSync(path.join(logDir, f)).mtimeMs,
    }))
    .sort((a, b) => b.mtimeMs - a.mtimeMs);

  const entries = [];
  for (const file of files.slice(0, 4)) {
    const content = fs.readFileSync(file.fullPath, 'utf8');
    const lines = content.split(/\r?\n/).filter(Boolean).reverse();
    for (const line of lines) {
      try {
        const parsed = JSON.parse(line);
        entries.push({
          timestamp: parsed.timestamp || new Date(file.mtimeMs).toISOString(),
          level: parsed.level || 'info',
          message: String(redactSecrets(parsed.message || '')),
          requestId: parsed.requestId || '',
          statusCode: parsed.statusCode || null,
          path: parsed.path || '',
          sourceFile: file.name,
        });
      } catch {
        entries.push({
          timestamp: new Date(file.mtimeMs).toISOString(),
          level: file.name.startsWith('error') ? 'error' : 'info',
          message: String(redactSecrets(line)),
          sourceFile: file.name,
        });
      }
      if (entries.length >= limit) break;
    }
    if (entries.length >= limit) break;
  }

  return entries;
}

export async function getSystemHealth() {
  const dbState = getDbState();
  let dbLatencyMs = null;
  if (dbState === 'connected' && mongoose.connection.db) {
    const pingStart = Date.now();
    await mongoose.connection.db.admin().ping();
    dbLatencyMs = Date.now() - pingStart;
  }

  const mem = process.memoryUsage();
  const [
    lastBackup,
    pendingDataRequests,
    openMaintenanceTickets,
    pendingHousekeepingTasks,
    pendingRefunds,
    recentAuditCount24h,
  ] = await Promise.all([
    BackupRecord.findOne({ status: { $in: ['Completed', 'Failed'] } })
      .sort({ createdAt: -1 })
      .lean(),
    DataRequest.countDocuments({ status: { $in: ['Pending', 'InProgress'] } }),
    MaintenanceTicket.countDocuments({ status: { $nin: ['Closed', 'Verified'] } }),
    HousekeepingTask.countDocuments({ status: { $in: ['Pending', 'Assigned', 'In Progress'] } }),
    Refund.countDocuments({ status: 'Pending' }),
    AuditLog.countDocuments({ createdAt: { $gte: new Date(Date.now() - 86_400_000) } }),
  ]);

  const diskLogs = readLogLinesFromDisk(300);
  const combinedLogs = diskLogs.length > 0 ? diskLogs : [...recentLogRing].reverse();
  const errorEntries = combinedLogs.filter((l) => l.level === 'error');
  const errorRatePercent =
    combinedLogs.length > 0
      ? Number(((errorEntries.length / combinedLogs.length) * 100).toFixed(2))
      : 0;

  const now = Date.now();
  const sparkline = [];
  for (let i = REQUEST_METRICS_WINDOW_SIZE / 2 - 1; i >= 0; i -= 1) {
    const bucketStart = now - (i + 1) * 3_600_000;
    const bucketEnd = now - i * 3_600_000;
    const bucketLogs = combinedLogs.filter((l) => {
      const ts = new Date(l.timestamp).getTime();
      return ts >= bucketStart && ts < bucketEnd;
    });
    const bucketErrors = bucketLogs.filter((l) => l.level === 'error').length;
    sparkline.push({
      label: new Date(bucketEnd).toISOString().slice(11, 16),
      requests: bucketLogs.length,
      errors: bucketErrors,
      latencyMs: dbLatencyMs ?? 12,
    });
  }

  return {
    status: dbState === 'connected' ? 'healthy' : 'degraded',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    nodeVersion: process.version,
    environment: env.NODE_ENV,
    database: {
      state: dbState,
      latencyMs: dbLatencyMs,
    },
    memory: {
      rssMb: Math.round(mem.rss / 1_048_576),
      heapUsedMb: Math.round(mem.heapUsed / 1_048_576),
      heapTotalMb: Math.round(mem.heapTotal / 1_048_576),
      systemLoad1m: Number((os.loadavg?.()[0] || 0).toFixed(2)),
    },
    errorMetrics: {
      totalSampled: combinedLogs.length,
      errorCount: errorEntries.length,
      errorRatePercent,
      recentAuditEvents24h: recentAuditCount24h,
    },
    lastBackup: lastBackup
      ? {
          _id: String(lastBackup._id),
          status: lastBackup.status,
          type: lastBackup.type,
          sizeBytes: lastBackup.sizeBytes,
          durationMs: lastBackup.durationMs,
          completedAt: lastBackup.completedAt || lastBackup.createdAt,
        }
      : null,
    jobs: getJobStatuses(),
    queues: {
      pendingDataRequests,
      openMaintenanceTickets,
      pendingHousekeepingTasks,
      pendingRefunds,
    },
    sparkline,
  };
}

export async function readRedactedLogs(query = {}) {
  const limit = Math.min(200, Math.max(10, Number(query.limit) || 100));
  const levelFilter = query.level ? String(query.level).toLowerCase() : '';
  const searchFilter = query.search ? String(query.search).toLowerCase() : '';

  const diskLogs = readLogLinesFromDisk(500);
  const raw = diskLogs.length > 0 ? diskLogs : [...recentLogRing].reverse();

  const filtered = raw.filter((item) => {
    if (levelFilter && levelFilter !== 'all' && String(item.level).toLowerCase() !== levelFilter) {
      return false;
    }
    if (searchFilter) {
      const hay = `${item.message} ${item.path || ''} ${item.requestId || ''}`.toLowerCase();
      if (!hay.includes(searchFilter)) return false;
    }
    return true;
  });

  return {
    items: filtered.slice(0, limit).map((item) => redactSecrets(item)),
    totalMatched: filtered.length,
  };
}

export async function getMaintenanceStatus() {
  const { resolved } = await getEffectiveSettings(null);
  return {
    maintenanceMode: Boolean(resolved['system.maintenanceMode']),
    message:
      resolved['system.maintenanceMessage'] ||
      'Scheduled luxury digital concierge maintenance in progress.',
    startAt: resolved['system.maintenanceStartAt'] || '',
    endAt: resolved['system.maintenanceEndAt'] || '',
    timestamp: new Date().toISOString(),
  };
}

export async function updateMaintenanceSettings(req, payload) {
  await updateSettings(req, {
    scope: 'global',
    values: {
      'system.maintenanceMode': Boolean(payload.maintenanceMode),
      'system.maintenanceMessage': String(payload.message || ''),
      'system.maintenanceStartAt': String(payload.startAt || ''),
      'system.maintenanceEndAt': String(payload.endAt || ''),
    },
  });

  await audit(req, 'system.maintenance_update', 'Setting', null, payload, 'system.maintenance');

  return getMaintenanceStatus();
}

export async function requireNotInMaintenance(_req, _res, next) {
  try {
    const status = await getMaintenanceStatus();
    if (status.maintenanceMode) {
      return next(new AppError(status.message || 'System is under scheduled maintenance', 503));
    }
    return next();
  } catch (err) {
    return next(err);
  }
}
