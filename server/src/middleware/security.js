import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import hpp from 'hpp';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { TooManyRequestsError } from '../utils/errors.js';

export function sanitizeValue(value) {
  if (Array.isArray(value)) {
    return value.map(sanitizeValue);
  }

  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const clean = {};
    for (const [key, val] of Object.entries(value)) {
      if (key.startsWith('$') || key.includes('.')) {
        continue;
      }
      clean[key] = sanitizeValue(val);
    }
    return clean;
  }

  return value;
}

// Mutate req.query/req.params in place because newer Express makes req.query a read-only getter
function mutateCleanObject(target, cleaned) {
  if (!target || typeof target !== 'object') return;
  for (const key of Object.keys(target)) {
    delete target[key];
  }
  Object.assign(target, cleaned);
}

export function noSqlSanitizer(req, _res, next) {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeValue(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    mutateCleanObject(req.query, sanitizeValue(req.query));
  }
  if (req.params && typeof req.params === 'object') {
    mutateCleanObject(req.params, sanitizeValue(req.params));
  }
  next();
}

export const corsMiddleware = cors({
  origin(origin, callback) {
    const allowed = env.CLIENT_URL.split(',').map((u) => u.trim());
    if (!origin || allowed.includes(origin)) {
      return callback(null, true);
    }
    console.warn(`[cors] blocked origin: ${origin}`);
    return callback(new Error(`Origin ${origin} not allowed by CORS`));
  },
  credentials: true,
});

export const globalRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  handler: (_req, _res, next) => next(new TooManyRequestsError('Too many requests from this IP')),
});

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  handler: (_req, _res, next) =>
    next(new TooManyRequestsError('Too many authentication attempts, please wait 15 minutes')),
});

export function securityMiddleware() {
  return [helmet(), corsMiddleware, compression(), hpp(), globalRateLimiter];
}
