import mongoose from 'mongoose';

export const NOTIFICATION_CATEGORIES = [
  'Reservations',
  'FrontDesk',
  'Housekeeping',
  'Maintenance',
  'Finance',
  'GuestServices',
  'Feedback',
  'System',
];

const notificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null },
    channel: { type: String, enum: ['InApp', 'Email', 'SMS', 'WhatsApp'], default: 'InApp' },
    category: {
      type: String,
      enum: NOTIFICATION_CATEGORIES,
      default: 'System',
    },
    eventType: { type: String, trim: true, default: '' },
    priority: { type: String, enum: ['Normal', 'High', 'Critical'], default: 'Normal' },
    isCritical: { type: Boolean, default: false },
    dedupeKey: { type: String, trim: true, default: '' },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    body: { type: String, required: true, trim: true, maxlength: 1000 },
    type: { type: String, trim: true, default: 'General' },
    link: { type: String, trim: true, default: '' },
    meta: { type: mongoose.Schema.Types.Mixed, default: {} },
    announcementId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Announcement',
      default: null,
    },
    isRead: { type: Boolean, default: false },
    readAt: { type: Date, default: null },
  },
  { timestamps: true }
);

notificationSchema.index({ user: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ user: 1, category: 1, createdAt: -1 });
notificationSchema.index({ user: 1, dedupeKey: 1, createdAt: -1 });
notificationSchema.index({ branch: 1, createdAt: -1 });

const categoryChannelPrefSchema = new mongoose.Schema(
  {
    inApp: { type: Boolean, default: true },
    email: { type: Boolean, default: true },
    sms: { type: Boolean, default: false },
  },
  { _id: false }
);

const notificationPreferenceSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    categories: {
      Reservations: { type: categoryChannelPrefSchema, default: () => ({}) },
      FrontDesk: { type: categoryChannelPrefSchema, default: () => ({}) },
      Housekeeping: { type: categoryChannelPrefSchema, default: () => ({}) },
      Maintenance: { type: categoryChannelPrefSchema, default: () => ({}) },
      Finance: { type: categoryChannelPrefSchema, default: () => ({}) },
      GuestServices: { type: categoryChannelPrefSchema, default: () => ({}) },
      Feedback: { type: categoryChannelPrefSchema, default: () => ({}) },
      System: { type: categoryChannelPrefSchema, default: () => ({}) },
    },
    quietHours: {
      enabled: { type: Boolean, default: false },
      start: { type: String, default: '22:00' },
      end: { type: String, default: '07:00' },
    },
  },
  { timestamps: true }
);

const emailTemplateSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null },
    name: { type: String, trim: true, default: '' },
    category: { type: String, trim: true, default: 'Guest' },
    description: { type: String, trim: true, default: '' },
    subject: { type: String, required: true, trim: true },
    htmlBody: { type: String, required: true },
    textBody: { type: String, trim: true, default: '' },
    variables: [{ type: String, trim: true }],
    sampleData: { type: mongoose.Schema.Types.Mixed, default: {} },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

emailTemplateSchema.index({ key: 1, branch: 1 }, { unique: true });

const announcementSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    message: { type: String, required: true, trim: true },
    audience: {
      type: String,
      enum: ['AllStaff', 'BranchStaff', 'Guests', 'All'],
      default: 'AllStaff',
    },
    targetRoles: [{ type: String, trim: true }],
    severity: { type: String, enum: ['Info', 'Warning', 'Critical'], default: 'Info' },
    showBanner: { type: Boolean, default: true },
    isPinned: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    startsAt: { type: Date, default: Date.now },
    endsAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

announcementSchema.index({ branch: 1, isActive: 1, startsAt: 1, endsAt: 1 });

const loyaltyTierSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    minPoints: { type: Number, required: true, unique: true, min: 0 },
    minNights: { type: Number, default: 0, min: 0 },
    minSpendMinor: { type: Number, default: 0, min: 0 },
    pointsMultiplier: { type: Number, required: true, min: 1, default: 1 },
    discountPercent: { type: Number, default: 0, min: 0, max: 50 },
    lateCheckoutHours: { type: Number, default: 0, min: 0, max: 12 },
    upgradePriority: { type: Number, default: 1, min: 0, max: 10 },
    sortOrder: { type: Number, default: 0 },
    perks: [{ type: String, trim: true }],
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const loyaltyAccountSchema = new mongoose.Schema(
  {
    guest: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GuestProfile',
      required: true,
      unique: true,
    },
    tier: { type: mongoose.Schema.Types.ObjectId, ref: 'LoyaltyTier', required: true },
    accountNumber: { type: String, required: true, unique: true, uppercase: true, trim: true },
    pointsBalance: { type: Number, required: true, default: 0, min: 0 },
    lifetimePoints: { type: Number, required: true, default: 0, min: 0 },
    qualifiedNights: { type: Number, default: 0, min: 0 },
    qualifiedSpendMinor: { type: Number, default: 0, min: 0 },
    pointsExpiresAt: { type: Date, default: null },
    lastActivityAt: { type: Date, default: () => new Date() },
    tierEvaluatedAt: { type: Date, default: () => new Date() },
  },
  { timestamps: true }
);

loyaltyAccountSchema.index({ pointsExpiresAt: 1, pointsBalance: 1 });

const loyaltyTransactionSchema = new mongoose.Schema(
  {
    account: { type: mongoose.Schema.Types.ObjectId, ref: 'LoyaltyAccount', required: true },
    guest: { type: mongoose.Schema.Types.ObjectId, ref: 'GuestProfile', required: true },
    booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', default: null },
    type: { type: String, enum: ['Earn', 'Redeem', 'Expire', 'Adjust'], required: true },
    points: { type: Number, required: true },
    balanceAfter: { type: Number, required: true, min: 0 },
    redemptionType: {
      type: String,
      enum: ['', 'BillDiscount', 'UpgradeRequest'],
      default: '',
    },
    discountMinor: { type: Number, default: 0, min: 0 },
    sourceRef: { type: String, trim: true, default: '' },
    reason: { type: String, trim: true, default: '' },
    adjustedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    description: { type: String, trim: true, default: '' },
    expiresAt: { type: Date, default: null },
  },
  { timestamps: true }
);

loyaltyTransactionSchema.index({ account: 1, createdAt: -1 });
loyaltyTransactionSchema.index({ guest: 1, createdAt: -1 });
loyaltyTransactionSchema.index(
  { booking: 1, type: 1 },
  {
    unique: true,
    partialFilterExpression: { type: 'Earn', booking: { $type: 'objectId' } },
  }
);

const contactEnquirySchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, trim: true, maxlength: 40, default: '' },
    subject: { type: String, required: true, trim: true, maxlength: 160 },
    message: { type: String, required: true, trim: true, maxlength: 3000 },
    status: {
      type: String,
      enum: ['New', 'InProgress', 'Resolved'],
      default: 'New',
    },
    ip: { type: String, default: '' },
  },
  { timestamps: true }
);

contactEnquirySchema.index({ branch: 1, status: 1, createdAt: -1 });
contactEnquirySchema.index({ email: 1, createdAt: -1 });

export const Notification =
  mongoose.models.Notification || mongoose.model('Notification', notificationSchema);
export const NotificationPreference =
  mongoose.models.NotificationPreference ||
  mongoose.model('NotificationPreference', notificationPreferenceSchema);
export const EmailTemplate =
  mongoose.models.EmailTemplate || mongoose.model('EmailTemplate', emailTemplateSchema);
export const Announcement =
  mongoose.models.Announcement || mongoose.model('Announcement', announcementSchema);
export const LoyaltyTier =
  mongoose.models.LoyaltyTier || mongoose.model('LoyaltyTier', loyaltyTierSchema);
export const LoyaltyAccount =
  mongoose.models.LoyaltyAccount || mongoose.model('LoyaltyAccount', loyaltyAccountSchema);
export const LoyaltyTransaction =
  mongoose.models.LoyaltyTransaction ||
  mongoose.model('LoyaltyTransaction', loyaltyTransactionSchema);
export const ContactEnquiry =
  mongoose.models.ContactEnquiry || mongoose.model('ContactEnquiry', contactEnquirySchema);
