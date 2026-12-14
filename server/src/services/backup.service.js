import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import mongoose from 'mongoose';
import {
  AuditLog,
  BackupRecord,
  Booking,
  Branch,
  Charge,
  ConsentRecord,
  CorporateRate,
  CreditNote,
  DataRequest,
  Folio,
  GuestProfile,
  HousekeepingTask,
  Invoice,
  LoyaltyAccount,
  LoyaltyTier,
  LoyaltyTransaction,
  MaintenanceTicket,
  Payment,
  PolicyTemplate,
  PromoCode,
  RatePlan,
  Role,
  Room,
  RoomType,
  Setting,
  User,
} from '../models/index.js';
import { env } from '../config/env.js';
import { audit } from '../utils/audit.js';
import { BadRequestError, NotFoundError, ValidationError } from '../utils/errors.js';
import { buildListQuery } from '../utils/query.js';
import { getSetting } from './settings.service.js';

const BACKUP_COLLECTION_MODELS = {
  branches: Branch,
  roles: Role,
  users: User,
  guestProfiles: GuestProfile,
  roomTypes: RoomType,
  rooms: Room,
  ratePlans: RatePlan,
  policyTemplates: PolicyTemplate,
  promoCodes: PromoCode,
  corporateRates: CorporateRate,
  bookings: Booking,
  folios: Folio,
  charges: Charge,
  payments: Payment,
  invoices: Invoice,
  creditNotes: CreditNote,
  housekeepingTasks: HousekeepingTask,
  maintenanceTickets: MaintenanceTicket,
  loyaltyTiers: LoyaltyTier,
  loyaltyAccounts: LoyaltyAccount,
  loyaltyTransactions: LoyaltyTransaction,
  consentRecords: ConsentRecord,
  dataRequests: DataRequest,
  settings: Setting,
  auditLogs: AuditLog,
};

export function resolveBackupDir() {
  const dir = path.resolve(env.BACKUP_DIR || 'backups');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export async function createBackupArchive({
  initiatedBy = null,
  type = 'Manual',
  req = null,
} = {}) {
  const startedAt = Date.now();
  const backupDoc = await BackupRecord.create({
    type,
    status: 'Running',
    initiatedBy,
    format: 'json.gz',
  });

  try {
    const collectionsData = {};
    const collectionsSummary = {};

    for (const [key, Model] of Object.entries(BACKUP_COLLECTION_MODELS)) {
      const docs = await Model.find({}).lean();
      collectionsData[key] = docs;
      collectionsSummary[key] = docs.length;
    }

    const payload = {
      version: 1,
      backupId: String(backupDoc._id),
      createdAt: new Date().toISOString(),
      environment: env.NODE_ENV,
      collectionsSummary,
      collections: collectionsData,
    };

    const jsonBuffer = Buffer.from(JSON.stringify(payload), 'utf8');
    const compressed = zlib.gzipSync(jsonBuffer, { level: zlib.constants.Z_BEST_SPEED });
    const checksum = crypto.createHash('sha256').update(compressed).digest('hex');

    const safeStamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `luxurystay-backup-${safeStamp}-${String(backupDoc._id).slice(-6)}.json.gz`;
    const backupDir = resolveBackupDir();
    const targetPath = path.join(backupDir, filename);

    fs.writeFileSync(targetPath, compressed);

    const retentionConfigured = await getSetting('governance.backupRetentionCount', null);
    const keepCount = Math.max(1, Number(retentionConfigured) || 14);

    const allCompleted = await BackupRecord.find({
      status: 'Completed',
      _id: { $ne: backupDoc._id },
    })
      .sort({ createdAt: -1 })
      .lean();

    let retentionDeletedCount = 0;
    const stale = allCompleted.slice(Math.max(0, keepCount - 1));
    if (stale.length > 0) {
      for (const oldRec of stale) {
        if (oldRec.storageKey) {
          const oldPath = path.join(backupDir, path.basename(oldRec.storageKey));
          if (fs.existsSync(oldPath)) {
            fs.unlinkSync(oldPath);
          }
        }
      }
      const delRes = await BackupRecord.deleteMany({
        _id: { $in: stale.map((s) => s._id) },
      });
      retentionDeletedCount = delRes.deletedCount || stale.length;
    }

    backupDoc.status = 'Completed';
    backupDoc.sizeBytes = compressed.length;
    backupDoc.durationMs = Date.now() - startedAt;
    backupDoc.storageKey = filename;
    backupDoc.checksum = checksum;
    backupDoc.collectionsSummary = collectionsSummary;
    backupDoc.retentionDeletedCount = retentionDeletedCount;
    backupDoc.completedAt = new Date();
    await backupDoc.save();

    if (req) {
      await audit(
        req,
        'backup.create',
        'BackupRecord',
        null,
        {
          storageKey: filename,
          sizeBytes: compressed.length,
          durationMs: backupDoc.durationMs,
          checksum,
        },
        String(backupDoc._id)
      );
    }

    return { backup: backupDoc.toObject() };
  } catch (err) {
    backupDoc.status = 'Failed';
    backupDoc.durationMs = Date.now() - startedAt;
    backupDoc.error = err.message || 'Backup export failed';
    backupDoc.completedAt = new Date();
    await backupDoc.save();
    throw err;
  }
}

export async function listBackups(query = {}) {
  const { page, limit, skip } = buildListQuery(query, {
    defaultSort: '-createdAt',
    allowedSorts: ['createdAt', 'sizeBytes', 'status'],
  });
  const filter = {};
  if (query.status) filter.status = query.status;

  const [items, total] = await Promise.all([
    BackupRecord.find(filter)
      .populate('initiatedBy', 'firstName lastName email')
      .populate('restoredBy', 'firstName lastName email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    BackupRecord.countDocuments(filter),
  ]);

  return {
    items,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function getBackupDownloadBuffer(req, backupId) {
  const record = await BackupRecord.findById(backupId).lean();
  if (!record || !record.storageKey) {
    throw new NotFoundError('Backup archive not found');
  }
  const safeFilename = path.basename(record.storageKey);
  const fullPath = path.join(resolveBackupDir(), safeFilename);
  if (!fs.existsSync(fullPath)) {
    throw new NotFoundError('Backup file no longer exists on disk');
  }

  const buffer = fs.readFileSync(fullPath);
  await audit(
    req,
    'backup.download',
    'BackupRecord',
    null,
    { storageKey: safeFilename, checksum: record.checksum },
    String(record._id)
  );

  return { filename: safeFilename, buffer };
}

export async function restoreBackupArchive({
  backupId = null,
  storageKey = '',
  confirmPhrase = '',
  req = null,
}) {
  if (confirmPhrase !== 'CONFIRM_RESTORE') {
    throw new ValidationError(
      'Explicit confirmation phrase "CONFIRM_RESTORE" is required before restoring'
    );
  }

  let record = null;
  if (backupId) {
    record = await BackupRecord.findById(backupId);
    if (!record) throw new NotFoundError('Backup record not found');
  }

  const targetKey = path.basename(storageKey || record?.storageKey || '');
  if (!targetKey) {
    throw new BadRequestError('Backup file reference is required');
  }

  const fullPath = path.join(resolveBackupDir(), targetKey);
  if (!fs.existsSync(fullPath)) {
    throw new NotFoundError(`Backup archive not found at ${targetKey}`);
  }

  const compressed = fs.readFileSync(fullPath);
  const actualChecksum = crypto.createHash('sha256').update(compressed).digest('hex');
  if (record?.checksum && actualChecksum !== record.checksum) {
    throw new BadRequestError('Backup checksum verification failed; archive may be corrupted');
  }

  const parsed = JSON.parse(zlib.gunzipSync(compressed).toString('utf8'));
  if (!parsed?.collections || typeof parsed.collections !== 'object') {
    throw new BadRequestError('Invalid backup payload structure');
  }

  const restoredCounts = {};
  for (const [key, Model] of Object.entries(BACKUP_COLLECTION_MODELS)) {
    const docs = parsed.collections[key];
    if (!Array.isArray(docs) || docs.length === 0) {
      restoredCounts[key] = 0;
      continue;
    }
    const ops = docs.map((doc) => ({
      replaceOne: {
        filter: { _id: new mongoose.Types.ObjectId(String(doc._id)) },
        replacement: doc,
        upsert: true,
      },
    }));
    await Model.bulkWrite(ops, { ordered: false });
    restoredCounts[key] = docs.length;
  }

  if (record) {
    record.restoredAt = new Date();
    record.restoredBy = req?.user?.id || null;
    await record.save();
  }

  if (req) {
    await audit(
      req,
      'backup.restore',
      'BackupRecord',
      null,
      { storageKey: targetKey, restoredCounts },
      record ? String(record._id) : targetKey
    );
  }

  return {
    storageKey: targetKey,
    checksum: actualChecksum,
    restoredCounts,
  };
}
