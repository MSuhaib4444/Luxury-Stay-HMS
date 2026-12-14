import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { redactSecrets } from '../utils/redact.js';
import { recordSystemTelemetryEntry } from '../services/systemHealth.service.js';

function mapError(err) {
  if (err instanceof AppError) {
    return {
      statusCode: err.statusCode,
      message: err.message,
      errors: err.errors || null,
    };
  }

  if (err instanceof ZodError) {
    return {
      statusCode: 422,
      message: 'Validation failed',
      errors: err.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
      })),
    };
  }

  if (err?.name === 'ValidationError' && err?.errors) {
    return {
      statusCode: 422,
      message: 'Validation failed',
      errors: Object.values(err.errors).map((e) => ({
        field: e.path,
        message: e.message,
      })),
    };
  }

  if (err?.name === 'CastError') {
    return {
      statusCode: 400,
      message: `Invalid ${err.path || 'identifier'}: ${err.value}`,
      errors: null,
    };
  }

  // Mongo duplicate key error -> 409 so the client can show a field-level conflict
  if (err?.code === 11000) {
    const fields = Object.keys(err.keyPattern || err.keyValue || {});
    const fieldLabel = fields.length > 0 ? fields.join(', ') : 'value';
    return {
      statusCode: 409,
      message: `Duplicate ${fieldLabel} already exists`,
      errors: fields.map((f) => ({ field: f, message: 'Already exists' })),
    };
  }

  if (err?.type === 'entity.parse.failed') {
    return {
      statusCode: 400,
      message: 'Malformed JSON payload',
      errors: null,
    };
  }

  return {
    statusCode: err?.statusCode || 500,
    message: err?.message || 'Internal server error',
    errors: null,
  };
}

export function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    data: null,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
}

export function errorHandler(err, req, res, _next) {
  const mapped = mapError(err);
  const safeMessage = redactSecrets(mapped.message);

  if (mapped.statusCode >= 500) {
    console.error(`[api] ${mapped.statusCode} ${req?.method} ${req?.originalUrl} -> ${safeMessage}`);
  } else if (mapped.statusCode >= 400 && env.NODE_ENV === 'development') {
    console.warn(`[api] ${mapped.statusCode} ${req?.method} ${req?.originalUrl}: ${safeMessage}`);
  }

  logger.error(safeMessage, {
    requestId: req?.requestId,
    statusCode: mapped.statusCode,
    method: req?.method,
    path: req?.originalUrl,
    ...(env.NODE_ENV !== 'production' && err?.stack ? { stack: redactSecrets(err.stack) } : {}),
  });

  recordSystemTelemetryEntry({
    level: mapped.statusCode >= 500 ? 'error' : 'warn',
    message: safeMessage,
    statusCode: mapped.statusCode,
    path: req?.originalUrl || '',
  });

  const body = {
    success: false,
    data: null,
    message:
      env.NODE_ENV === 'production' && mapped.statusCode >= 500
        ? 'Internal server error'
        : safeMessage,
  };

  if (mapped.errors) {
    body.errors = mapped.errors;
  }

  res.status(mapped.statusCode).json(body);
}
