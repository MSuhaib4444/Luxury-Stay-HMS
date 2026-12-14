import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from '../utils/logger.js';
import { redactSecrets } from '../utils/redact.js';

const MAX_RETRIES = 5;
const BASE_DELAY_MS = 1000;

const READY_STATE_MAP = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

let listenersAttached = false;

export function getDbState() {
  return READY_STATE_MAP[mongoose.connection.readyState] || 'disconnected';
}

function attachConnectionListeners() {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on('connected', () => {
    logger.info('MongoDB connection established');
  });

  mongoose.connection.on('disconnected', () => {
    logger.warn('MongoDB disconnected');
  });

  mongoose.connection.on('error', (err) => {
    logger.error('MongoDB connection error', { error: redactSecrets(err.message) });
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function connectDatabase(uri = env.MONGODB_URI) {
  if (!uri) {
    throw new Error(
      'MONGODB_URI is not set. Add it to server/.env or your environment secrets before starting the server.'
    );
  }

  if (uri.startsWith('mongodb+srv://')) {
    // Windows/local DNS stubs often refuse SRV queries in Node's c-ares resolver
    dns.setServers(['8.8.8.8', '1.1.1.1']);
  }

  attachConnectionListeners();

  const options = {
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 45000,
    autoIndex: env.NODE_ENV === 'development',
  };

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt += 1) {
    try {
      logger.info(`Connecting to MongoDB (attempt ${attempt}/${MAX_RETRIES})...`);
      await mongoose.connect(uri, options);
      console.log(`[db] connected to MongoDB (${mongoose.connection.name})`);
      return mongoose.connection;
    } catch (err) {
      console.warn(`[db] connection attempt ${attempt}/${MAX_RETRIES} failed: ${err.message}`);
      logger.error(`MongoDB connection attempt ${attempt}/${MAX_RETRIES} failed`, {
        error: redactSecrets(err.message),
      });

      if (attempt === MAX_RETRIES) {
        const helpMessage = [
          `Failed to connect to MongoDB after ${MAX_RETRIES} attempts.`,
          'Likely causes:',
          '  1. Wrong database username or password in MONGODB_URI.',
          '  2. Your current IP address is not allowlisted in MongoDB Atlas Network Access.',
          '  3. Malformed MONGODB_URI format (check special characters in password are URL-encoded).',
        ].join('\n');
        throw new Error(helpMessage);
      }

      const delayMs = BASE_DELAY_MS * 2 ** (attempt - 1);
      await sleep(delayMs);
    }
  }

  return mongoose.connection;
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info('MongoDB connection closed gracefully');
  }
}
