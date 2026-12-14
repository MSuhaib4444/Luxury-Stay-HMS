import mongoose from 'mongoose';
import { USER_STATUSES } from './constants.js';

const refreshTokenFamilySchema = new mongoose.Schema(
  {
    familyId: { type: String, required: true },
    tokenHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    userAgent: { type: String, default: '' },
    ip: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now },
    lastUsedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const loginHistoryEntrySchema = new mongoose.Schema(
  {
    at: { type: Date, default: Date.now },
    ip: { type: String, default: '' },
    userAgent: { type: String, default: '' },
    success: { type: Boolean, required: true },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    firstName: { type: String, required: true, trim: true, maxlength: 80 },
    lastName: { type: String, required: true, trim: true, maxlength: 80 },
    phone: { type: String, trim: true, default: '' },
    jobTitle: { type: String, trim: true, maxlength: 80, default: '' },
    specialties: { type: [String], default: [] },
    avatarUrl: { type: String, trim: true, default: '' },
    role: { type: mongoose.Schema.Types.ObjectId, ref: 'Role', required: true },
    branches: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Branch' }],
    guestProfile: { type: mongoose.Schema.Types.ObjectId, ref: 'GuestProfile', default: null },
    status: { type: String, enum: USER_STATUSES, default: 'Active' },
    isEmailVerified: { type: Boolean, default: false },
    emailVerificationTokenHash: { type: String, default: '', select: false },
    emailVerificationExpiresAt: { type: Date, default: null, select: false },
    mustChangePassword: { type: Boolean, default: false },
    failedLoginAttempts: { type: Number, default: 0, min: 0 },
    lockUntil: { type: Date, default: null },
    passwordChangedAt: { type: Date, default: null },
    refreshTokenFamilies: { type: [refreshTokenFamilySchema], default: [], select: false },
    loginHistory: { type: [loginHistoryEntrySchema], default: [] },
    twoFactor: {
      enabled: { type: Boolean, default: false },
      secretEncrypted: { type: String, default: '', select: false },
      emailOtpHash: { type: String, default: '', select: false },
      emailOtpExpiresAt: { type: Date, default: null, select: false },
      challengeTokenHash: { type: String, default: '', select: false },
    },
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

userSchema.index({ status: 1, role: 1 });
userSchema.index({ branches: 1, status: 1 });
userSchema.index({ firstName: 'text', lastName: 'text', email: 'text' });

userSchema.statics.toSafeObject = function toSafeObject(doc) {
  if (!doc) return null;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  delete obj.passwordHash;
  delete obj.refreshTokenFamilies;
  delete obj.emailVerificationTokenHash;
  delete obj.emailVerificationExpiresAt;
  if (obj.twoFactor) {
    delete obj.twoFactor.secretEncrypted;
    delete obj.twoFactor.emailOtpHash;
    delete obj.twoFactor.emailOtpExpiresAt;
    delete obj.twoFactor.challengeTokenHash;
  }
  return obj;
};

const passwordResetTokenSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

passwordResetTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
passwordResetTokenSchema.index({ user: 1, usedAt: 1 });

export const User = mongoose.models.User || mongoose.model('User', userSchema);
export const PasswordResetToken =
  mongoose.models.PasswordResetToken ||
  mongoose.model('PasswordResetToken', passwordResetTokenSchema);
