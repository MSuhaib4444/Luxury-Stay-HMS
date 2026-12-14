import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { env } from '../config/env.js';
import { registerBillingEventListeners } from '../events/billingListeners.js';
import { registerFeedbackEventListeners } from '../events/feedbackListeners.js';
import { registerHousekeepingEventListeners } from '../events/housekeepingListeners.js';
import { registerLoyaltyEventListeners } from '../events/loyaltyListeners.js';
import { registerNotificationEventListeners } from '../events/notificationListeners.js';
import { registerServiceEventListeners } from '../events/serviceListeners.js';
import * as models from '../models/index.js';
import { invalidateSettingsCache } from '../services/settings.service.js';
import { logger } from '../utils/logger.js';
import { redactSecrets } from '../utils/redact.js';
import { installSimulatedClock, realNowMs, uninstallSimulatedClock } from './lib/clock.js';
import { assertSeedAllowed, parseSeedArgs } from './lib/context.js';
import { createRng } from './lib/random.js';
import { seedFoundation } from './steps/01-foundation.js';
import { seedPricing } from './steps/02-pricing.js';
import { seedGuests } from './steps/03-guests.js';
import { seedHistoryAndLive } from './steps/04-history-and-live.js';
import { generateDemoAccessDocs } from './steps/05-docs.js';

// Marker doc stored in Counter so re-running `npm run seed` skips cleanly unless --reset is passed
const SEED_MARKER_ID = 'SEED_STATE_V1';

function getOwnedModels() {
  return Object.values(models).filter(
    (m) => m && typeof m.deleteMany === 'function' && m.collection
  );
}

// Pull only host + db name for stdout logging; never print connection credentials
export function describeSafeDatabaseTarget(connection = mongoose.connection) {
  const host =
    connection?.host || connection?.client?.options?.hosts?.[0]?.toString() || 'unknown-host';
  const dbName = connection?.name || connection?.db?.databaseName || 'unknown-db';
  return { host, dbName, label: `${host}/${dbName}` };
}

// Build indexes up front so unique constraints fire early during seed
export async function ensureSeedIndexes() {
  const ownedModels = getOwnedModels();
  await Promise.all(
    ownedModels.map(async (Model) => {
      try {
        await Model.syncIndexes();
      } catch {
        await Model.createIndexes();
      }
    })
  );
  return ownedModels.length;
}

function registerAllListeners() {
  registerBillingEventListeners();
  registerHousekeepingEventListeners();
  registerServiceEventListeners();
  registerFeedbackEventListeners();
  registerNotificationEventListeners();
  registerLoyaltyEventListeners();
}

export async function resetSeedCollections() {
  const modelEntries = getOwnedModels();
  await Promise.all(modelEntries.map((Model) => Model.collection.deleteMany({})));
  invalidateSettingsCache();
  return modelEntries.length;
}

// Runs through the actual service layer so folios, audit logs, and room statuses stay consistent.
// Blocked in production unless --allow-production is passed explicitly.
export async function runSeed({
  reset = false,
  allowProduction = false,
  nodeEnv = process.env.NODE_ENV || env.NODE_ENV,
  generateDocs = true,
  docsOutputDir,
  onProgress = null,
} = {}) {
  assertSeedAllowed({ nodeEnv, allowProduction });

  const report = (step, detail) => {
    if (typeof onProgress === 'function') {
      onProgress(step, detail);
    }
  };

  const prevSuppressMail = process.env.SEED_SUPPRESS_MAIL;
  const prevFastPay = process.env.SEED_FAST_PAYMENTS;
  const prevLogLevel = logger.level;
  process.env.SEED_SUPPRESS_MAIL = 'true';
  process.env.SEED_FAST_PAYMENTS = 'true';
  logger.level = 'error';

  installSimulatedClock();
  registerAllListeners();

  try {
    report('indexes', 'Building database indexes across owned collections...');
    const indexedModelsCount = await ensureSeedIndexes();
    report('indexes:done', `Verified indexes for ${indexedModelsCount} models.`);

    if (reset) {
      report('reset', 'Clearing collections owned by LuxuryStay HMS...');
      const clearedCount = await resetSeedCollections();
      report('reset:done', `Cleared ${clearedCount} owned collections.`);
    }

    const existingMarker = await models.Counter.findById(SEED_MARKER_ID).lean();
    const existingBranches = await models.Branch.countDocuments({
      code: { $in: ['KHI', 'LHE', 'DXB'] },
      isDeleted: false,
    });
    const existingBookings = await models.Booking.countDocuments({ isDeleted: false });

    let alreadySeeded = false;
    let liveSummary = null;

    if (!reset && existingMarker && existingBranches === 3 && existingBookings > 0) {
      alreadySeeded = true;
      report('skip', 'Seed marker and dataset already present, skipping data creation.');
    } else {
      const rng = createRng(20261205);
      const todayUtc = new Date(
        Date.UTC(
          new Date(realNowMs()).getUTCFullYear(),
          new Date(realNowMs()).getUTCMonth(),
          new Date(realNowMs()).getUTCDate()
        )
      );

      report(
        'foundation',
        'Seeding roles, 3 branches (Karachi, Lahore, Dubai), taxes, policies, 15 room types, 120 rooms, 40 staff & catalogs...'
      );
      const foundation = await seedFoundation();

      report(
        'pricing',
        'Seeding seasonal calendars, weekend/LOS/loyalty rules, 15 rate plans, 2 corporate accounts & 8 promo codes...'
      );
      const pricing = await seedPricing({
        adminUser: foundation.adminUser,
        branches: foundation.branches,
        staffByBranch: foundation.staffByBranch,
        todayUtc,
      });

      report(
        'guests',
        'Seeding 80 guests (5 portal personas, 10 nationalities, 4 duplicate pairs & 1 flagged Do-Not-Rent profile)...'
      );
      const guests = await seedGuests({
        adminUser: foundation.adminUser,
        branches: foundation.branches,
        staffByBranch: foundation.staffByBranch,
        demoPasswordHash: foundation.demoPasswordHash,
        rng,
      });

      report(
        'history',
        'Seeding 6 months of operational history, invoices, feedback, maintenance, housekeeping, night audits & live today state...'
      );
      liveSummary = await seedHistoryAndLive({
        adminUser: foundation.adminUser,
        branches: foundation.branches,
        roomTypesByBranch: foundation.roomTypesByBranch,
        roomsByBranch: foundation.roomsByBranch,
        staffByBranch: foundation.staffByBranch,
        serviceCatalogByBranch: foundation.serviceCatalogByBranch,
        ratePlansByBranch: pricing.ratePlansByBranch,
        allGuests: guests.allGuests,
        personasByKey: guests.personasByKey,
        flaggedGuest: guests.flaggedGuest,
        duplicatePrimaries: guests.duplicatePrimaries,
        rng,
        onProgress: report,
      });

      await models.Counter.findOneAndUpdate(
        { _id: SEED_MARKER_ID },
        { $set: { seq: 1 } },
        { upsert: true }
      );
    }

    let docsResult = null;
    if (generateDocs) {
      report('docs', 'Generating docs/DEMO-ACCESS.md and printable docs/DEMO-ACCESS.pdf...');
      docsResult = await generateDemoAccessDocs({
        nodeEnv,
        allowProduction,
        ...(docsOutputDir ? { outputDir: docsOutputDir } : {}),
      });
    }

    return {
      alreadySeeded,
      reset,
      indexedModelsCount,
      liveSummary,
      docs: docsResult
        ? {
            mdPath: docsResult.mdPath,
            pdfPath: docsResult.pdfPath,
            counts: docsResult.snapshot.counts,
            accountsCount: docsResult.snapshot.accounts.length,
            dateRange: docsResult.snapshot.dateRange,
          }
        : null,
    };
  } finally {
    uninstallSimulatedClock();
    delete process.env.SEED_SUPPRESS_HISTORICAL_NOTIFICATIONS;
    logger.level = prevLogLevel;
    if (prevSuppressMail === undefined) delete process.env.SEED_SUPPRESS_MAIL;
    else process.env.SEED_SUPPRESS_MAIL = prevSuppressMail;
    if (prevFastPay === undefined) delete process.env.SEED_FAST_PAYMENTS;
    else process.env.SEED_FAST_PAYMENTS = prevFastPay;
  }
}

const isMainModule =
  process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));

if (isMainModule) {
  const { reset, allowProduction } = parseSeedArgs(process.argv.slice(2));
  const startedAt = Date.now();
  const writeLine = (line) => process.stdout.write(`${line}\n`);

  try {
    assertSeedAllowed({
      nodeEnv: process.env.NODE_ENV || env.NODE_ENV,
      allowProduction,
    });
  } catch (err) {
    process.stderr.write(`Seed blocked: ${err.message}\n`);
    process.exit(1);
  }

  writeLine(`[seed] Mode: ${reset ? 'reset & seed' : 'safe seed (skip if populated)'}`);
  writeLine('[seed] Connecting to MongoDB using MONGODB_URI from server/.env...');

  connectDatabase()
    .then((connection) => {
      const target = describeSafeDatabaseTarget(connection);
      writeLine(`[seed] Connected to database host="${target.host}" db="${target.dbName}"`);
      return runSeed({
        reset,
        allowProduction,
        onProgress: (step, detail) => {
          writeLine(`[seed:${step}] ${detail}`);
        },
      });
    })
    .then(async (result) => {
      const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
      const counts = result.docs?.counts || {};
      const target = describeSafeDatabaseTarget(mongoose.connection);
      const summaryLines = [
        '',
        `=== LuxuryStay HMS Seed ${result.alreadySeeded ? '(Already Seeded - Skipped)' : result.reset ? '(Reset & Seeded)' : '(Seeded)'} in ${elapsedSec}s ===`,
        `Target Database: ${target.host} / ${target.dbName}`,
        `Branches: ${counts.branches ?? '-'} | Room Types: ${counts.roomTypes ?? '-'} | Rooms: ${counts.rooms ?? '-'}`,
        `Staff: ${counts.staff ?? '-'} | Guests: ${counts.guests ?? '-'} | Demo Login Accounts: ${result.docs?.accountsCount ?? '-'}`,
        `Bookings: ${counts.bookings ?? '-'} (${result.docs?.dateRange?.start ?? '?'} .. ${result.docs?.dateRange?.end ?? '?'})`,
        `Invoices: ${counts.invoices ?? '-'} | Credit Notes: ${counts.creditNotes ?? '-'} | Refunds: ${counts.refundsTotal ?? '-'} (Pending: ${counts.refundsPending ?? '-'})`,
        `Feedback: ${counts.feedback ?? '-'} (Open Complaints: ${counts.openComplaints ?? '-'}) | Tickets: ${counts.tickets ?? '-'} | HK Tasks: ${counts.tasks ?? '-'}`,
        `Services: ${counts.services ?? '-'} | Wake-Ups Due: ${counts.wakeUpCallsDue ?? '-'} | Pending Yield Suggestions: ${counts.pendingSuggestions ?? '-'}`,
        `Generated: ${result.docs?.mdPath || 'skipped'} & ${result.docs?.pdfPath || 'skipped'}`,
        '================================================================',
        '',
      ];
      process.stdout.write(`${summaryLines.join('\n')}\n`);
      await disconnectDatabase();
      process.exit(0);
    })
    .catch(async (err) => {
      const safeMessage = redactSecrets(err?.message || String(err));
      logger.error('Seed execution failed', { error: safeMessage });
      process.stderr.write(`\n[seed] ERROR: ${safeMessage}\n`);
      await disconnectDatabase().catch(() => {});
      process.exit(1);
    });
}
