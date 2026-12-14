import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { ValidationError } from './errors.js';

const BCRYPT_ROUNDS = env.NODE_ENV === 'test' ? 6 : 12;

const COMMON_PASSWORDS = new Set([
  'password',
  'password1',
  'password123',
  'password123!',
  '12345678',
  '123456789',
  '1234567890',
  'qwerty123',
  'qwerty123!',
  'admin123',
  'admin123!',
  'welcome1',
  'welcome1!',
  'letmein1',
  'luxurystay',
  'luxurystay123',
  'changeme1',
  'pass@123',
]);

// Pre-computed hash for constant-time comparison when an email does not exist
export const DUMMY_PASSWORD_HASH = bcrypt.hashSync('ConstantTime#Dummy99', BCRYPT_ROUNDS);

export function validatePasswordPolicy(password, { minLength = 8 } = {}) {
  const effectiveMin = Math.max(8, Math.min(64, Number(minLength) || 8));
  const errors = [];
  if (typeof password !== 'string' || password.length < effectiveMin) {
    errors.push(`Password must be at least ${effectiveMin} characters long`);
  }
  if (!/[A-Z]/.test(password || '')) {
    errors.push('Password must contain at least one uppercase letter');
  }
  if (!/[a-z]/.test(password || '')) {
    errors.push('Password must contain at least one lowercase letter');
  }
  if (!/[0-9]/.test(password || '')) {
    errors.push('Password must contain at least one number');
  }
  if (!/[^A-Za-z0-9]/.test(password || '')) {
    errors.push('Password must contain at least one special character');
  }
  if (COMMON_PASSWORDS.has(String(password || '').toLowerCase())) {
    errors.push('Password is too common; please choose a stronger password');
  }

  if (errors.length > 0) {
    throw new ValidationError(
      errors[0],
      errors.map((message) => ({ field: 'password', message }))
    );
  }
}

export function hashPassword(plainText) {
  return bcrypt.hash(plainText, BCRYPT_ROUNDS);
}

export function verifyPassword(plainText, hash) {
  return bcrypt.compare(plainText, hash);
}

export function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

export function generateRandomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

export function generateOtp(digits = 6) {
  const max = 10 ** digits;
  const min = 10 ** (digits - 1);
  return String(crypto.randomInt(min, max));
}
