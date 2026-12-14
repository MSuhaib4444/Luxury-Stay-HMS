import mongoose from 'mongoose';

const staffNoteSchema = new mongoose.Schema(
  {
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    note: { type: String, required: true, trim: true, maxlength: 1000 },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const mergeHistorySchema = new mongoose.Schema(
  {
    mergedProfileId: { type: mongoose.Schema.Types.ObjectId, required: true },
    mergedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    mergedAt: { type: Date, default: Date.now },
    reason: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const guestProfileSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    firstName: { type: String, required: true, trim: true, maxlength: 80 },
    lastName: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, lowercase: true, trim: true, sparse: true, unique: true },
    phone: { type: String, trim: true, default: '' },
    nationality: { type: String, trim: true, default: '' },
    dateOfBirth: { type: Date, default: null },
    idDocument: {
      type: {
        type: String,
        enum: ['Passport', 'NationalID', 'DriversLicense', 'Other', ''],
        default: '',
      },
      maskedNumber: { type: String, trim: true, default: '' },
      fullNumber: { type: String, trim: true, default: '', select: false },
      last4: { type: String, trim: true, default: '' },
      country: { type: String, trim: true, default: '' },
      expiryDate: { type: Date, default: null },
    },
    preferences: {
      bedType: { type: String, trim: true, default: '' },
      floorPreference: { type: String, trim: true, default: '' },
      dietary: { type: [String], default: [] },
      pillowType: { type: String, trim: true, default: '' },
      quietRoom: { type: Boolean, default: false },
      smoking: { type: Boolean, default: false },
      language: { type: String, trim: true, default: 'English' },
      occasions: { type: [String], default: [] },
      notes: { type: String, trim: true, default: '' },
    },
    tags: [{ type: String, trim: true }],
    isVip: { type: Boolean, default: false },
    vipTier: {
      type: String,
      enum: ['None', 'Silver', 'Gold', 'Platinum', 'Patron'],
      default: 'None',
    },
    doNotRent: { type: Boolean, default: false },
    doNotRentReason: { type: String, trim: true, default: '' },
    staffNotes: { type: [staffNoteSchema], default: [] },
    consents: {
      marketingEmail: { type: Boolean, default: false },
      smsAlerts: { type: Boolean, default: false },
      updatedAt: { type: Date, default: null },
    },
    loyaltyAccount: { type: mongoose.Schema.Types.ObjectId, ref: 'LoyaltyAccount', default: null },
    mergedInto: { type: mongoose.Schema.Types.ObjectId, ref: 'GuestProfile', default: null },
    mergeHistory: { type: [mergeHistorySchema], default: [] },
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

guestProfileSchema.index({ doNotRent: 1, vipTier: 1 });
guestProfileSchema.index({ 'idDocument.last4': 1 });
guestProfileSchema.index({ tags: 1 });
guestProfileSchema.index({ firstName: 'text', lastName: 'text', email: 'text', phone: 'text' });

guestProfileSchema.statics.maskIdNumber = function maskIdNumber(raw) {
  const str = String(raw || '').trim();
  if (!str) {
    return { maskedNumber: '', last4: '' };
  }
  const last4 = str.slice(-4);
  const maskLen = Math.max(4, str.length - 4);
  return {
    maskedNumber: `${'*'.repeat(maskLen)}${last4}`,
    last4,
  };
};

export const GuestProfile =
  mongoose.models.GuestProfile || mongoose.model('GuestProfile', guestProfileSchema);
