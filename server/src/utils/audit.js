import mongoose from 'mongoose';
import { AuditLog } from '../models/index.js';
import { getSetting } from '../services/settings.service.js';
import { logger } from './logger.js';
import { redactSecrets } from './redact.js';

const MS_PER_DAY = 86_400_000;

export async function audit(req, action, entityType, before = null, after = null, entityId = '') {
  if (mongoose.connection.readyState !== 1) {
    return undefined;
  }

  try {
    const resolvedEntityId =
      entityId ||
      after?.id ||
      after?._id ||
      after?.userId ||
      after?.targetUserId ||
      before?._id ||
      '';

    const branchId = req?.branchId || req?.user?.branches?.[0] || null;
    let retentionDays = 730;
    try {
      const configured = await getSetting('governance.auditRetentionDays', null);
      if (Number(configured) >= 30) retentionDays = Number(configured);
    } catch {
      // ignore
    }

    const userAgentHeader = req?.headers?.['user-agent'] || '';

    await AuditLog.create({
      actor: req?.user?.id || null,
      actorRole: req?.user?.roleName || '',
      branch: branchId,
      action,
      entityType,
      entityId: resolvedEntityId ? String(resolvedEntityId) : '',
      before: before !== null && before !== undefined ? redactSecrets(before) : null,
      after: after !== null && after !== undefined ? redactSecrets(after) : null,
      ip: req?.ip || '',
      userAgent: String(userAgentHeader).slice(0, 300),
      requestId: req?.requestId || '',
      expiresAt: new Date(Date.now() + retentionDays * MS_PER_DAY),
    });
  } catch (err) {
    logger.warn('Failed to persist audit entry', { action, entityType, error: err.message });
  }

  return undefined;
}
