import mongoose from 'mongoose';

const auditLogSchema = new mongoose.Schema(
  {
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    actorRole: { type: String, default: '' },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null },
    action: { type: String, required: true, trim: true },
    entityType: { type: String, required: true, trim: true },
    entityId: { type: String, trim: true, default: '' },
    before: { type: mongoose.Schema.Types.Mixed, default: null },
    after: { type: mongoose.Schema.Types.Mixed, default: null },
    ip: { type: String, default: '' },
    userAgent: { type: String, trim: true, maxlength: 300, default: '' },
    requestId: { type: String, default: '' },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 730 * 24 * 60 * 60 * 1000), // 2 years retention
    },
  },
  { timestamps: true }
);

auditLogSchema.index({ branch: 1, createdAt: -1 });
auditLogSchema.index({ entityType: 1, entityId: 1, createdAt: -1 });
auditLogSchema.index({ actor: 1, createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });
auditLogSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

// Audit log records are append-only and immutable after creation
for (const hook of ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne']) {
  auditLogSchema.pre(hook, function preventAuditMutation() {
    throw new Error('Audit log entries are immutable and cannot be modified');
  });
}

const dataRequestSchema = new mongoose.Schema(
  {
    requestNumber: { type: String, trim: true, uppercase: true, sparse: true },
    guest: { type: mongoose.Schema.Types.ObjectId, ref: 'GuestProfile', default: null },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    subjectEmail: { type: String, lowercase: true, trim: true, default: '' },
    type: { type: String, enum: ['Export', 'Rectification', 'Erasure'], required: true },
    status: {
      type: String,
      enum: ['Pending', 'InProgress', 'Completed', 'Rejected'],
      default: 'Pending',
    },
    requestedAt: { type: Date, default: Date.now },
    slaDueAt: {
      type: Date,
      default: () => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30-day GDPR SLA
    },
    correctionFields: { type: mongoose.Schema.Types.Mixed, default: null },
    processedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    completedAt: { type: Date, default: null },
    notes: { type: String, trim: true, default: '' },
    rejectionReason: { type: String, trim: true, default: '' },
    auditSummary: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
);

dataRequestSchema.index({ status: 1, slaDueAt: 1, requestedAt: 1 });
dataRequestSchema.index({ guest: 1, requestedAt: -1 });

const consentRecordSchema = new mongoose.Schema(
  {
    guest: { type: mongoose.Schema.Types.ObjectId, ref: 'GuestProfile', default: null },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    visitorKey: { type: String, trim: true, default: '' },
    purpose: {
      type: String,
      enum: [
        'MarketingEmail',
        'SmsAlerts',
        'LoyaltyProfiling',
        'TermsOfStay',
        'PrivacyPolicy',
        'DataProcessing',
        'CookieEssential',
        'CookieAnalytics',
        'CookiePersonalisation',
      ],
      required: true,
    },
    granted: { type: Boolean, required: true },
    source: { type: String, trim: true, default: 'Web' },
    ip: { type: String, default: '' },
    userAgent: { type: String, trim: true, maxlength: 300, default: '' },
    recordedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

consentRecordSchema.index({ guest: 1, purpose: 1, recordedAt: -1 });
consentRecordSchema.index({ visitorKey: 1, recordedAt: -1 });

const backupRecordSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['Manual', 'Scheduled'], default: 'Manual' },
    status: { type: String, enum: ['Running', 'Completed', 'Failed'], default: 'Running' },
    initiatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    sizeBytes: { type: Number, min: 0, default: 0 },
    durationMs: { type: Number, min: 0, default: 0 },
    storageKey: { type: String, trim: true, default: '' },
    checksum: { type: String, trim: true, default: '' },
    format: { type: String, trim: true, default: 'json.gz' },
    collectionsSummary: { type: mongoose.Schema.Types.Mixed, default: {} },
    retentionDeletedCount: { type: Number, min: 0, default: 0 },
    completedAt: { type: Date, default: null },
    restoredAt: { type: Date, default: null },
    restoredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    error: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
);

backupRecordSchema.index({ status: 1, createdAt: -1 });

const settingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null },
    valueType: { type: String, enum: ['string', 'number', 'boolean', 'json'], default: 'string' },
    value: { type: mongoose.Schema.Types.Mixed, required: true },
    category: { type: String, trim: true, default: 'General' },
    description: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
);

settingSchema.index({ key: 1, branch: 1 }, { unique: true });

const masterDataItemSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null },
    category: {
      type: String,
      enum: ['id_types', 'nationalities', 'departments', 'payment_methods', 'service_categories'],
      required: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    code: { type: String, required: true, uppercase: true, trim: true, maxlength: 40 },
    sortOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

masterDataItemSchema.index({ category: 1, branch: 1, code: 1 }, { unique: true });
masterDataItemSchema.index({ category: 1, sortOrder: 1 });

const savedReportSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 400, default: '' },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null },
    baseReport: {
      type: String,
      enum: [
        'occupancy_adr_revpar',
        'revenue_breakdown',
        'bookings_pace',
        'cancellations_noshow',
        'guest_demographics',
        'operations_performance',
        'feedback_summary',
        'tax_summary',
        'night_audit_summary',
      ],
      required: true,
    },
    columns: [{ type: String, trim: true }],
    filters: { type: mongoose.Schema.Types.Mixed, default: {} },
    groupBy: { type: String, trim: true, default: '' },
    datePreset: {
      type: String,
      enum: ['last_7d', 'last_14d', 'last_30d', 'last_90d', 'mtd', 'custom'],
      default: 'last_30d',
    },
    customStartDate: { type: Date, default: null },
    customEndDate: { type: Date, default: null },
    isShared: { type: Boolean, default: true },
    schedule: {
      enabled: { type: Boolean, default: false },
      frequency: { type: String, enum: ['None', 'Daily', 'Weekly'], default: 'None' },
      format: { type: String, enum: ['csv', 'xlsx', 'pdf'], default: 'csv' },
      recipients: [{ type: String, lowercase: true, trim: true }],
      lastRunAt: { type: Date, default: null },
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

savedReportSchema.index({ branch: 1, createdBy: 1, updatedAt: -1 });
savedReportSchema.index({ 'schedule.enabled': 1, 'schedule.frequency': 1 });

export const AuditLog = mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema);
export const DataRequest =
  mongoose.models.DataRequest || mongoose.model('DataRequest', dataRequestSchema);
export const ConsentRecord =
  mongoose.models.ConsentRecord || mongoose.model('ConsentRecord', consentRecordSchema);
export const BackupRecord =
  mongoose.models.BackupRecord || mongoose.model('BackupRecord', backupRecordSchema);
export const Setting = mongoose.models.Setting || mongoose.model('Setting', settingSchema);
export const MasterDataItem =
  mongoose.models.MasterDataItem || mongoose.model('MasterDataItem', masterDataItemSchema);
export const SavedReport =
  mongoose.models.SavedReport || mongoose.model('SavedReport', savedReportSchema);
