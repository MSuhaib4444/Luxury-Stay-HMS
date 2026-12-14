import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export const REFRESH_COOKIE_NAME = 'ls_refresh_token';

function getAccessSecret() {
  if (env.JWT_ACCESS_SECRET) return env.JWT_ACCESS_SECRET;
  if (env.NODE_ENV === 'test') return 'test-only-access-secret-key-at-least-32-chars';
  throw new Error('JWT_ACCESS_SECRET is not configured');
}

function getRefreshSecret() {
  if (env.JWT_REFRESH_SECRET) return env.JWT_REFRESH_SECRET;
  if (env.NODE_ENV === 'test') return 'test-only-refresh-secret-key-at-least-32-chars';
  throw new Error('JWT_REFRESH_SECRET is not configured');
}

export function parseTtlToMs(ttl) {
  const match = /^(\d+)([smhd])$/.exec(String(ttl || '').trim());
  if (!match) return 7 * 24 * 60 * 60 * 1000;
  const amount = Number(match[1]);
  const unit = match[2];
  const multipliers = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };
  return amount * multipliers[unit];
}

export function signAccessToken(payload) {
  return jwt.sign(payload, getAccessSecret(), {
    expiresIn: env.ACCESS_TOKEN_TTL,
  });
}

export function verifyAccessToken(token) {
  return jwt.verify(token, getAccessSecret());
}

export function signRefreshToken(payload) {
  return jwt.sign(payload, getRefreshSecret(), {
    expiresIn: env.REFRESH_TOKEN_TTL,
  });
}

export function verifyRefreshToken(token) {
  return jwt.verify(token, getRefreshSecret());
}

export function getRefreshCookieOptions() {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/v1/auth',
    maxAge: parseTtlToMs(env.REFRESH_TOKEN_TTL),
  };
}
