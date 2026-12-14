import {
  ConsentRecord,
  GuestProfile,
  PasswordResetToken,
  Role,
  Setting,
  User,
} from '../models/index.js';
import { env } from '../config/env.js';
import { syncSystemRoles } from '../config/permissions.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../utils/errors.js';
import {
  DUMMY_PASSWORD_HASH,
  generateOtp,
  generateRandomToken,
  hashPassword,
  hashToken,
  validatePasswordPolicy,
  verifyPassword,
} from '../utils/password.js';
import {
  parseTtlToMs,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../utils/jwt.js';
import {
  renderGuestAccountInviteEmail,
  renderOtpEmail,
  renderPasswordResetEmail,
  renderVerificationEmail,
} from '../utils/emailTemplates.js';
import { sendMail } from './mail.service.js';
import { audit } from '../utils/audit.js';

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;
const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 30 * 60 * 1000;
const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_LOGIN_HISTORY = 25;

const INVALID_CREDENTIALS_MSG = 'Invalid email or password';

async function getRoleBySlug(slug, name) {
  let role = await Role.findOne({ slug });
  if (!role) {
    const roles = await syncSystemRoles();
    role = roles[name];
  }
  return role;
}

function buildAuthPayload(user, roleDoc) {
  return {
    sub: String(user._id),
    role: roleDoc?.name || user.role?.name || '',
    branches: (user.branches || []).map((b) => String(b)),
  };
}

async function issueSessionTokens(user, roleDoc, meta = {}) {
  const familyId = generateRandomToken(16);
  const accessToken = signAccessToken(buildAuthPayload(user, roleDoc));
  const refreshToken = signRefreshToken({
    sub: String(user._id),
    familyId,
    jti: generateRandomToken(8),
  });
  const tokenHash = hashToken(refreshToken);
  const expiresAt = new Date(Date.now() + parseTtlToMs(env.REFRESH_TOKEN_TTL));

  user.refreshTokenFamilies.push({
    familyId,
    tokenHash,
    expiresAt,
    revokedAt: null,
    userAgent: meta.userAgent || '',
    ip: meta.ip || '',
    createdAt: new Date(),
    lastUsedAt: new Date(),
  });

  if (user.refreshTokenFamilies.length > 20) {
    user.refreshTokenFamilies = user.refreshTokenFamilies.slice(-20);
  }

  await user.save();

  return { accessToken, refreshToken, familyId };
}

async function shouldEnforce2FA(user, roleDoc) {
  if (user.twoFactor?.enabled) return true;
  if (!['Super Admin', 'Branch Manager'].includes(roleDoc?.name)) return false;

  const setting = await Setting.findOne({ key: 'auth.enforceAdmin2FA', branch: null }).lean();
  return Boolean(setting?.value);
}

async function getSecurityPolicySettings() {
  try {
    const keys = ['auth.passwordMinLength', 'auth.lockoutThreshold', 'auth.lockoutDurationMinutes'];
    const docs = await Setting.find({ key: { $in: keys }, branch: null })
      .select('key value')
      .lean();
    const map = Object.fromEntries(docs.map((d) => [d.key, Number(d.value)]));
    return {
      passwordMinLength:
        Number(map['auth.passwordMinLength']) >= 8 ? Number(map['auth.passwordMinLength']) : 8,
      lockoutThreshold:
        Number(map['auth.lockoutThreshold']) >= 3
          ? Number(map['auth.lockoutThreshold'])
          : MAX_FAILED_ATTEMPTS,
      lockoutDurationMs:
        (Number(map['auth.lockoutDurationMinutes']) >= 5
          ? Number(map['auth.lockoutDurationMinutes'])
          : 15) *
        60 *
        1000,
    };
  } catch {
    return {
      passwordMinLength: 8,
      lockoutThreshold: MAX_FAILED_ATTEMPTS,
      lockoutDurationMs: LOCK_DURATION_MS,
    };
  }
}

function recordLoginAttempt(user, meta, success) {
  user.loginHistory.push({
    at: new Date(),
    ip: meta.ip || '',
    userAgent: meta.userAgent || '',
    success,
  });
  if (user.loginHistory.length > MAX_LOGIN_HISTORY) {
    user.loginHistory = user.loginHistory.slice(-MAX_LOGIN_HISTORY);
  }
}

export async function registerGuest(
  { email, password, firstName, lastName, phone, consents },
  meta = {}
) {
  const security = await getSecurityPolicySettings();
  validatePasswordPolicy(password, { minLength: security.passwordMinLength });

  const existing = await User.findOne({ email }).lean();
  if (existing) {
    throw new ConflictError('An account with this email already exists');
  }

  const guestRole = await getRoleBySlug('guest', 'Guest');
  const passwordHash = meta.precomputedPasswordHash || (await hashPassword(password));
  const rawVerifyToken = generateRandomToken(24);

  let guestProfile = await GuestProfile.findOne({ email });
  if (!guestProfile) {
    guestProfile = await GuestProfile.create({
      firstName,
      lastName,
      email,
      phone: phone || '',
      consents: {
        marketingEmail: Boolean(consents?.marketingEmail),
        smsUpdates: false,
        consentUpdatedAt: new Date(),
      },
    });
  } else if (consents?.marketingEmail !== undefined) {
    guestProfile.consents = {
      ...(guestProfile.consents?.toObject?.() || guestProfile.consents || {}),
      marketingEmail: Boolean(consents.marketingEmail),
      consentUpdatedAt: new Date(),
    };
  }

  const user = await User.create({
    email,
    passwordHash,
    firstName,
    lastName,
    phone: phone || '',
    role: guestRole._id,
    guestProfile: guestProfile._id,
    status: 'Active',
    isEmailVerified: false,
    emailVerificationTokenHash: hashToken(rawVerifyToken),
    emailVerificationExpiresAt: new Date(Date.now() + VERIFY_TTL_MS),
  });

  guestProfile.user = user._id;
  await guestProfile.save();

  const consentNow = new Date();
  await ConsentRecord.create([
    {
      guest: guestProfile._id,
      user: user._id,
      purpose: 'TermsOfStay',
      granted: consents?.termsAccepted !== false,
      source: 'Registration',
      ip: meta.ip || '',
      userAgent: String(meta.userAgent || '').slice(0, 300),
      recordedAt: consentNow,
    },
    {
      guest: guestProfile._id,
      user: user._id,
      purpose: 'PrivacyPolicy',
      granted: consents?.privacyAccepted !== false,
      source: 'Registration',
      ip: meta.ip || '',
      userAgent: String(meta.userAgent || '').slice(0, 300),
      recordedAt: consentNow,
    },
    {
      guest: guestProfile._id,
      user: user._id,
      purpose: 'DataProcessing',
      granted: consents?.dataProcessing !== false,
      source: 'Registration',
      ip: meta.ip || '',
      userAgent: String(meta.userAgent || '').slice(0, 300),
      recordedAt: consentNow,
    },
    {
      guest: guestProfile._id,
      user: user._id,
      purpose: 'MarketingEmail',
      granted: Boolean(consents?.marketingEmail),
      source: 'Registration',
      ip: meta.ip || '',
      userAgent: String(meta.userAgent || '').slice(0, 300),
      recordedAt: consentNow,
    },
  ]);

  const verifyUrl = `${env.CLIENT_URL}/verify-email?token=${rawVerifyToken}`;
  await sendMail({
    to: user.email,
    subject: 'Confirm your LuxuryStay Hospitality account',
    html: renderVerificationEmail({ firstName: user.firstName, verifyUrl }),
  });

  const populatedUser = await User.findById(user._id).populate('role');
  await audit(meta.req, 'auth.register', 'User', null, { userId: String(user._id) });

  return {
    user: User.toSafeObject(populatedUser),
    verificationPending: true,
  };
}

export async function verifyEmail(rawToken) {
  const tokenHash = hashToken(rawToken);
  const user = await User.findOne({
    emailVerificationTokenHash: tokenHash,
    emailVerificationExpiresAt: { $gt: new Date() },
    isDeleted: false,
  }).select('+emailVerificationTokenHash +emailVerificationExpiresAt');

  if (!user) {
    throw new UnauthorizedError('Invalid or expired verification token');
  }

  user.isEmailVerified = true;
  user.emailVerificationTokenHash = '';
  user.emailVerificationExpiresAt = null;
  await user.save();

  return { verified: true };
}

export async function resendVerification(email) {
  const user = await User.findOne({ email, isDeleted: false });
  if (!user || user.isEmailVerified) {
    return { sent: true };
  }

  const rawVerifyToken = generateRandomToken(24);
  user.emailVerificationTokenHash = hashToken(rawVerifyToken);
  user.emailVerificationExpiresAt = new Date(Date.now() + VERIFY_TTL_MS);
  await user.save();

  const verifyUrl = `${env.CLIENT_URL}/verify-email?token=${rawVerifyToken}`;
  await sendMail({
    to: user.email,
    subject: 'Confirm your LuxuryStay Hospitality account',
    html: renderVerificationEmail({ firstName: user.firstName, verifyUrl }),
  });

  return { sent: true };
}

export async function login({ email, password }, meta = {}) {
  const user = await User.findOne({ email, isDeleted: false })
    .select(
      '+passwordHash +refreshTokenFamilies +twoFactor.emailOtpHash +twoFactor.emailOtpExpiresAt +twoFactor.challengeTokenHash'
    )
    .populate('role');

  if (!user) {
    await verifyPassword(password, DUMMY_PASSWORD_HASH);
    throw new UnauthorizedError(INVALID_CREDENTIALS_MSG);
  }

  if (user.status !== 'Active') {
    throw new UnauthorizedError(`Account is ${user.status.toLowerCase()}`);
  }

  if (user.lockUntil && user.lockUntil.getTime() > Date.now()) {
    throw new UnauthorizedError('Account is temporarily locked due to failed login attempts');
  }

  if (user.lockUntil && user.lockUntil.getTime() <= Date.now()) {
    user.lockUntil = null;
    user.failedLoginAttempts = 0;
  }

  const isMatch = await verifyPassword(password, user.passwordHash);
  if (!isMatch) {
    const security = await getSecurityPolicySettings();
    user.failedLoginAttempts += 1;
    if (user.failedLoginAttempts >= security.lockoutThreshold) {
      user.lockUntil = new Date(Date.now() + security.lockoutDurationMs);
    }
    recordLoginAttempt(user, meta, false);
    await user.save();

    await audit(
      meta.req,
      user.lockUntil ? 'auth.account_locked' : 'auth.login_failed',
      'User',
      null,
      {
        failedLoginAttempts: user.failedLoginAttempts,
        lockUntil: user.lockUntil || null,
      },
      String(user._id)
    );

    if (user.lockUntil) {
      throw new UnauthorizedError('Account is temporarily locked due to failed login attempts');
    }
    throw new UnauthorizedError(INVALID_CREDENTIALS_MSG);
  }

  user.failedLoginAttempts = 0;
  user.lockUntil = null;

  if (await shouldEnforce2FA(user, user.role)) {
    const otp = generateOtp(6);
    const challengeToken = generateRandomToken(24);
    user.twoFactor.emailOtpHash = hashToken(otp);
    user.twoFactor.emailOtpExpiresAt = new Date(Date.now() + OTP_TTL_MS);
    user.twoFactor.challengeTokenHash = hashToken(challengeToken);
    await user.save();

    await sendMail({
      to: user.email,
      subject: 'Your LuxuryStay verification code',
      html: renderOtpEmail({ firstName: user.firstName, otp }),
    });

    return {
      requiresTwoFactor: true,
      challengeToken,
      ...(env.NODE_ENV === 'test' ? { devOtp: otp } : {}),
    };
  }

  recordLoginAttempt(user, meta, true);
  const { accessToken, refreshToken } = await issueSessionTokens(user, user.role, meta);
  await audit(meta.req, 'auth.login', 'User', null, { userId: String(user._id) });

  return {
    requiresTwoFactor: false,
    accessToken,
    refreshToken,
    mustChangePassword: Boolean(user.mustChangePassword),
    user: User.toSafeObject(user),
  };
}

export async function verifyLoginOtp({ challengeToken, otp }, meta = {}) {
  const challengeHash = hashToken(challengeToken);
  const user = await User.findOne({
    'twoFactor.challengeTokenHash': challengeHash,
    'twoFactor.emailOtpExpiresAt': { $gt: new Date() },
    isDeleted: false,
  })
    .select(
      '+refreshTokenFamilies +twoFactor.emailOtpHash +twoFactor.emailOtpExpiresAt +twoFactor.challengeTokenHash'
    )
    .populate('role');

  if (!user || user.status !== 'Active') {
    throw new UnauthorizedError('Invalid or expired verification challenge');
  }

  if (hashToken(otp) !== user.twoFactor.emailOtpHash) {
    throw new UnauthorizedError('Invalid verification code');
  }

  user.twoFactor.emailOtpHash = '';
  user.twoFactor.emailOtpExpiresAt = null;
  user.twoFactor.challengeTokenHash = '';
  recordLoginAttempt(user, meta, true);

  const { accessToken, refreshToken } = await issueSessionTokens(user, user.role, meta);
  await audit(
    meta.req,
    'auth.login_2fa',
    'User',
    null,
    { userId: String(user._id) },
    String(user._id)
  );
  return {
    accessToken,
    refreshToken,
    mustChangePassword: Boolean(user.mustChangePassword),
    user: User.toSafeObject(user),
  };
}

export async function refreshSession(rawRefreshToken, meta = {}) {
  if (!rawRefreshToken) {
    throw new UnauthorizedError('Refresh token missing');
  }

  let decoded;
  try {
    decoded = verifyRefreshToken(rawRefreshToken);
  } catch {
    throw new UnauthorizedError('Invalid or expired refresh token');
  }

  const user = await User.findById(decoded.sub).select('+refreshTokenFamilies').populate('role');

  if (!user || user.isDeleted || user.status !== 'Active') {
    throw new UnauthorizedError('Account is no longer active');
  }

  const family = user.refreshTokenFamilies.find((f) => f.familyId === decoded.familyId);
  if (!family) {
    throw new UnauthorizedError('Refresh session not found');
  }

  const incomingHash = hashToken(rawRefreshToken);

  if (family.revokedAt || family.tokenHash !== incomingHash) {
    family.revokedAt = new Date();
    await user.save();
    await audit(meta.req, 'auth.refresh_reuse_detected', 'User', null, {
      userId: String(user._id),
      familyId: family.familyId,
    });
    throw new UnauthorizedError('Refresh token reuse detected; session revoked');
  }

  if (family.expiresAt.getTime() <= Date.now()) {
    family.revokedAt = new Date();
    await user.save();
    throw new UnauthorizedError('Refresh session expired');
  }

  const accessToken = signAccessToken(buildAuthPayload(user, user.role));
  const nextRefreshToken = signRefreshToken({
    sub: String(user._id),
    familyId: family.familyId,
    jti: generateRandomToken(8),
  });
  family.tokenHash = hashToken(nextRefreshToken);
  family.expiresAt = new Date(Date.now() + parseTtlToMs(env.REFRESH_TOKEN_TTL));
  family.lastUsedAt = new Date();
  family.ip = meta.ip || family.ip;
  family.userAgent = meta.userAgent || family.userAgent;

  await user.save();

  return {
    accessToken,
    refreshToken: nextRefreshToken,
    user: User.toSafeObject(user),
  };
}

export async function logout(rawRefreshToken, req = null) {
  if (!rawRefreshToken) return;
  try {
    const decoded = verifyRefreshToken(rawRefreshToken);
    const user = await User.findById(decoded.sub).select('+refreshTokenFamilies');
    if (!user) return;
    const family = user.refreshTokenFamilies.find((f) => f.familyId === decoded.familyId);
    if (family && !family.revokedAt) {
      family.revokedAt = new Date();
      await user.save();
    }
    await audit(req, 'auth.logout', 'User', null, { familyId: decoded.familyId }, String(user._id));
  } catch {
    // ignore
  }
}

export async function logoutAll(userId, req = null) {
  const user = await User.findById(userId).select('+refreshTokenFamilies');
  if (!user) throw new NotFoundError('User not found');

  const now = new Date();
  user.refreshTokenFamilies.forEach((f) => {
    if (!f.revokedAt) f.revokedAt = now;
  });
  await user.save();
  await audit(req, 'auth.logout_all', 'User', null, { userId: String(user._id) }, String(user._id));
  return { revokedAll: true };
}

export async function forgotPassword(email) {
  const user = await User.findOne({ email, isDeleted: false });
  if (!user || user.status !== 'Active') {
    return { sent: true };
  }

  const rawToken = generateRandomToken(32);
  await PasswordResetToken.create({
    user: user._id,
    tokenHash: hashToken(rawToken),
    expiresAt: new Date(Date.now() + RESET_TTL_MS),
  });

  const resetUrl = `${env.CLIENT_URL}/reset-password?token=${rawToken}`;
  await sendMail({
    to: user.email,
    subject: 'Reset your LuxuryStay Hospitality password',
    html: renderPasswordResetEmail({ firstName: user.firstName, resetUrl }),
  });

  return {
    sent: true,
    ...(env.NODE_ENV === 'test' ? { devResetToken: rawToken } : {}),
  };
}

export async function resetPassword({ token, password }, req = null) {
  const security = await getSecurityPolicySettings();
  validatePasswordPolicy(password, { minLength: security.passwordMinLength });

  const tokenDoc = await PasswordResetToken.findOne({
    tokenHash: hashToken(token),
    usedAt: null,
    expiresAt: { $gt: new Date() },
  });

  if (!tokenDoc) {
    throw new UnauthorizedError('Invalid or expired password reset token');
  }

  const user = await User.findById(tokenDoc.user).select('+passwordHash +refreshTokenFamilies');
  if (!user || user.isDeleted) {
    throw new NotFoundError('User not found');
  }

  user.passwordHash = await hashPassword(password);
  user.passwordChangedAt = new Date();
  user.mustChangePassword = false;
  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  if (user.status === 'Pending') {
    user.status = 'Active';
    user.isEmailVerified = true;
  }
  user.refreshTokenFamilies.forEach((f) => {
    if (!f.revokedAt) f.revokedAt = new Date();
  });
  await user.save();

  tokenDoc.usedAt = new Date();
  await tokenDoc.save();
  await audit(
    req,
    'auth.password_reset',
    'User',
    null,
    { userId: String(user._id) },
    String(user._id)
  );

  return { reset: true };
}

export async function changePassword(userId, { currentPassword, newPassword }, req = null) {
  const security = await getSecurityPolicySettings();
  validatePasswordPolicy(newPassword, { minLength: security.passwordMinLength });

  const user = await User.findById(userId).select('+passwordHash +refreshTokenFamilies');
  if (!user || user.isDeleted) {
    throw new NotFoundError('User not found');
  }

  const valid = await verifyPassword(currentPassword, user.passwordHash);
  if (!valid) {
    throw new UnauthorizedError('Current password is incorrect');
  }

  user.passwordHash = await hashPassword(newPassword);
  user.passwordChangedAt = new Date();
  user.mustChangePassword = false;
  await user.save();
  await audit(
    req,
    'auth.password_change',
    'User',
    null,
    { userId: String(user._id) },
    String(user._id)
  );

  return { changed: true };
}

export async function getMe(userId) {
  const user = await User.findById(userId).populate('role').populate('branches', 'name code slug');
  if (!user || user.isDeleted) {
    throw new NotFoundError('User not found');
  }
  return User.toSafeObject(user);
}

export async function listSessions(userId) {
  const user = await User.findById(userId).select('+refreshTokenFamilies');
  if (!user) throw new NotFoundError('User not found');

  const now = Date.now();
  return user.refreshTokenFamilies
    .filter((f) => !f.revokedAt && f.expiresAt.getTime() > now)
    .map((f) => ({
      familyId: f.familyId,
      ip: f.ip,
      userAgent: f.userAgent,
      createdAt: f.createdAt,
      lastUsedAt: f.lastUsedAt,
      expiresAt: f.expiresAt,
    }));
}

export async function revokeSession(userId, familyId, req = null) {
  const user = await User.findById(userId).select('+refreshTokenFamilies');
  if (!user) throw new NotFoundError('User not found');

  const family = user.refreshTokenFamilies.find((f) => f.familyId === familyId);
  if (!family) {
    throw new NotFoundError('Session not found');
  }
  family.revokedAt = new Date();
  await user.save();
  await audit(req, 'auth.session_revoke', 'User', null, { familyId }, String(user._id));
  return { revoked: true };
}

export async function setTwoFactor(userId, enabled, req = null) {
  const user = await User.findById(userId).populate('role');
  if (!user) throw new NotFoundError('User not found');

  const before = Boolean(user.twoFactor.enabled);
  if (!enabled && ['Super Admin', 'Branch Manager'].includes(user.role?.name)) {
    const setting = await Setting.findOne({ key: 'auth.enforceAdmin2FA', branch: null }).lean();
    if (setting?.value) {
      throw new ForbiddenError(
        'Two-factor authentication is enforced by system policy for your role'
      );
    }
  }

  user.twoFactor.enabled = Boolean(enabled);
  await user.save();
  await audit(
    req,
    'auth.2fa_toggle',
    'User',
    { twoFactorEnabled: before },
    { twoFactorEnabled: user.twoFactor.enabled },
    String(user._id)
  );
  return { twoFactorEnabled: user.twoFactor.enabled };
}

export async function unlockUserAccount(targetUserId, actorReq) {
  const user = await User.findById(targetUserId);
  if (!user || user.isDeleted) {
    throw new NotFoundError('User not found');
  }

  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  if (user.status === 'Locked') {
    user.status = 'Active';
  }
  await user.save();
  await audit(actorReq, 'auth.unlock', 'User', null, { targetUserId: String(user._id) });

  return { unlocked: true };
}

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export async function inviteGuestAccountIfNeeded({
  guestProfile,
  booking,
  branchName,
  req = null,
}) {
  const email = guestProfile?.email?.trim().toLowerCase();
  if (!email) return { invited: false, reason: 'missing_email' };

  const existingUser = await User.findOne({ email, isDeleted: false }).lean();
  if (existingUser) {
    return { invited: false, reason: 'already_registered' };
  }

  const guestRole = await getRoleBySlug('guest', 'Guest');
  const randomPassword = `${generateRandomToken(16)}A1!`;
  const passwordHash = await hashPassword(randomPassword);

  const user = await User.create({
    email,
    passwordHash,
    firstName: guestProfile.firstName || 'Guest',
    lastName: guestProfile.lastName || 'Traveller',
    phone: guestProfile.phone || '',
    role: guestRole._id,
    guestProfile: guestProfile._id,
    status: 'Pending',
    isEmailVerified: true,
    mustChangePassword: false,
  });

  await GuestProfile.updateOne({ _id: guestProfile._id, user: null }, { $set: { user: user._id } });

  const rawToken = generateRandomToken(32);
  await PasswordResetToken.create({
    user: user._id,
    tokenHash: hashToken(rawToken),
    expiresAt: new Date(Date.now() + INVITE_TTL_MS),
  });

  const activateUrl = `${env.CLIENT_URL}/reset-password?token=${rawToken}&invite=1`;
  await sendMail({
    to: email,
    subject: `Activate your LuxuryStay Guest Portal — ${booking?.reference || 'Welcome'}`,
    html: renderGuestAccountInviteEmail({
      firstName: guestProfile.firstName,
      reference: booking?.reference || '',
      branchName: branchName || 'LuxuryStay Hospitality',
      activateUrl,
    }),
  });

  await audit(req, 'auth.guest_invite', 'User', null, {
    userId: String(user._id),
    bookingReference: booking?.reference || '',
  });

  return {
    invited: true,
    ...(env.NODE_ENV === 'test' ? { devInviteToken: rawToken } : {}),
  };
}
