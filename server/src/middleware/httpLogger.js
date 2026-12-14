import morgan from 'morgan';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { recordSystemTelemetryEntry } from '../services/systemHealth.service.js';

morgan.token('request-id', (req) => req.requestId || '-');

const format = ':request-id :method :url :status :res[content-length] - :response-time ms';

export const httpLogger = morgan(format, {
  skip: () => env.NODE_ENV === 'test',
  stream: {
    write: (message) => {
      const trimmed = message.trim();
      logger.info(trimmed);
      recordSystemTelemetryEntry({
        level: 'info',
        message: trimmed,
        statusCode: 200,
      });
    },
  },
});
