import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import {
  AuditLog,
  Booking,
  Charge,
  ConsentRecord,
  DataRequest,
  Feedback,
  Folio,
  GuestProfile,
  InventoryHold,
  Invoice,
  LoyaltyAccount,
  LoyaltyTransaction,
  Payment,
  ServiceRequest,
  User,
} from '../models/index.js';
import { env } from '../config/env.js';
import { audit } from '../utils/audit.js';
import { BadRequestError, ConflictError, NotFoundError, ValidationError } from '../utils/errors.js';
import { hashPassword } from '../utils/password.js';
import { buildListQuery } from '../utils/query.js';
import { redactSecrets } from '../utils/redact.js';
import { resolvePortalGuestProfile } from './portal.service.js';
import { nextSequence } from './sequence.service.js';
import { getSetting } from './settings.service.js';

const PORTAL_CONSENT_PURPOSES = [
  'MarketingEmail',
  'SmsAlerts',
  'LoyaltyProfiling',
  'DataProcessing',
  'TermsOfStay',
  'PrivacyPolicy',
];

const MS_PER_DAY = 86_400_000;

export async function recordPublicCookieConsent(req, payload) {
  const now = new Date();
  const visitorKey = payload.visitorKey || crypto.randomBytes(12).toString('hex');
  const guestId = req?.user?.guestProfile || null;
  const userId = req?.user?.id || null;
  const ip = req?.ip || '';
  const userAgent = String(req?.headers?.['user-agent'] || '').slice(0, 300);

  const records = await ConsentRecord.create([
    {
      guest: guestId,
      user: userId,
      visitorKey,
      purpose: 'CookieEssential',
      granted: true,
      source: payload.source || 'CookieBanner',
      ip,
      userAgent,
      recordedAt: now,
    },
    {
      guest: guestId,
      user: userId,
      visitorKey,
      purpose: 'CookieAnalytics',
      granted: Boolean(payload.analytics),
      source: payload.source || 'CookieBanner',
      ip,
      userAgent,
      recordedAt: now,
    },
    {
      guest: guestId,
      user: userId,
      visitorKey,
      purpose: 'CookiePersonalisation',
      granted: Boolean(payload.personalisation),
      source: payload.source || 'CookieBanner',
      ip,
      userAgent,
      recordedAt: now,
    },
  ]);

  return {
    visitorKey,
    preferences: {
      essential: true,
      analytics: Boolean(payload.analytics),
      personalisation: Boolean(payload.personalisation),
      savedAt: now.toISOString(),
    },
    records: records.map((r) => r.toObject()),
  };
}

export async function getGuestPrivacyOverview(req) {
  const guest = await resolvePortalGuestProfile(req);

  const [consents, dataRequests] = await Promise.all([
    ConsentRecord.find({
      $or: [{ guest: guest._id }, ...(req.user?.id ? [{ user: req.user.id }] : [])],
    })
      .sort({ recordedAt: -1 })
      .limit(100)
      .lean(),
    DataRequest.find({
      $or: [{ guest: guest._id }, ...(req.user?.id ? [{ user: req.user.id }] : [])],
    })
      .sort({ requestedAt: -1 })
      .limit(50)
      .lean(),
  ]);

  const latestByPurpose = {};
  for (const purpose of PORTAL_CONSENT_PURPOSES) {
    latestByPurpose[purpose] = null;
  }
  for (const row of consents) {
    if (latestByPurpose[row.purpose] === null) {
      latestByPurpose[row.purpose] = row;
    }
  }

  return {
    currentConsents: {
      MarketingEmail:
        latestByPurpose.MarketingEmail?.granted ?? Boolean(guest.consents?.marketingEmail),
      SmsAlerts: latestByPurpose.SmsAlerts?.granted ?? Boolean(guest.consents?.smsUpdates),
      LoyaltyProfiling: latestByPurpose.LoyaltyProfiling?.granted ?? true,
      DataProcessing: latestByPurpose.DataProcessing?.granted ?? true,
      TermsOfStay: latestByPurpose.TermsOfStay?.granted ?? true,
      PrivacyPolicy: latestByPurpose.PrivacyPolicy?.granted ?? true,
    },
    consentHistory: consents,
    dataRequests,
  };
}

export async function updateGuestConsents(req, payload = {}) {
  const guest = await resolvePortalGuestProfile(req);
  const now = new Date();
  const rowsToInsert = [];

  const before = {
    marketingEmail: Boolean(guest.consents?.marketingEmail),
    smsUpdates: Boolean(guest.consents?.smsUpdates),
  };

  for (const purpose of ['MarketingEmail', 'SmsAlerts', 'LoyaltyProfiling', 'DataProcessing']) {
    if (payload[purpose] !== undefined) {
      rowsToInsert.push({
        guest: guest._id,
        user: req.user.id,
        purpose,
        granted: Boolean(payload[purpose]),
        source: 'PrivacyCentre',
        ip: req?.ip || '',
        userAgent: String(req?.headers?.['user-agent'] || '').slice(0, 300),
        recordedAt: now,
      });
    }
  }

  if (rowsToInsert.length === 0) {
    throw new ValidationError('Provide at least one consent preference to update');
  }

  await ConsentRecord.create(rowsToInsert);

  guest.consents = {
    ...(guest.consents?.toObject?.() || guest.consents || {}),
    ...(payload.MarketingEmail !== undefined
      ? { marketingEmail: Boolean(payload.MarketingEmail) }
      : {}),
    ...(payload.SmsAlerts !== undefined ? { smsUpdates: Boolean(payload.SmsAlerts) } : {}),
    consentUpdatedAt: now,
  };
  await guest.save();

  await audit(req, 'privacy.consent_update', 'ConsentRecord', before, payload, String(guest._id));
  return getGuestPrivacyOverview(req);
}

export async function buildGuestPersonalDataBundle(guestId) {
  const guest = await GuestProfile.findById(guestId).lean();
  if (!guest) throw new NotFoundError('Guest profile not found');

  const user = guest.user
    ? await User.findById(guest.user)
        .select('firstName lastName email phone status isEmailVerified createdAt updatedAt')
        .lean()
    : null;

  const [bookings, folios, invoices, loyalty, loyaltyTxns, feedback, services, consents, requests] =
    await Promise.all([
      Booking.find({ guest: guestId })
        .populate('branch', 'name code address')
        .select('-publicAccessTokenHash')
        .lean(),
      Folio.find({ guest: guestId }).lean(),
      Invoice.find({ guest: guestId }).lean(),
      LoyaltyAccount.findOne({ guest: guestId }).populate('tier', 'name slug').lean(),
      LoyaltyTransaction.find({ guest: guestId }).sort({ createdAt: -1 }).lean(),
      Feedback.find({ guest: guestId }).lean(),
      ServiceRequest.find({ guest: guestId }).lean(),
      ConsentRecord.find({ guest: guestId }).sort({ recordedAt: -1 }).lean(),
      DataRequest.find({ guest: guestId }).sort({ requestedAt: -1 }).lean(),
    ]);

  const folioIds = folios.map((f) => f._id);
  const [charges, payments] = folioIds.length
    ? await Promise.all([
        Charge.find({ folio: { $in: folioIds } }).lean(),
        Payment.find({ folio: { $in: folioIds } }).lean(),
      ])
    : [[], []];

  const safeGuest = { ...guest };
  if (safeGuest.idDocument) {
    safeGuest.idDocument = {
      type: safeGuest.idDocument.type || '',
      maskedNumber: safeGuest.idDocument.maskedNumber || '',
      last4: safeGuest.idDocument.last4 || '',
      country: safeGuest.idDocument.country || '',
      expiryDate: safeGuest.idDocument.expiryDate || null,
    };
  }

  return redactSecrets({
    exportedAt: new Date().toISOString(),
    dataController: 'LuxuryStay Hospitality Group',
    profile: safeGuest,
    account: user,
    consents,
    loyalty: { account: loyalty, transactions: loyaltyTxns },
    stays: bookings,
    financialRecords: { folios, charges, payments, invoices },
    serviceRequests: services,
    feedback,
    dataRequests: requests,
  });
}

function renderDataBundlePdf(bundle) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.rect(0, 0, doc.page.width, 96).fill('#16263D');
    doc
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor('#D8BC84')
      .text('LUXURYSTAY HOSPITALITY · GDPR SUBJECT ACCESS REPORT', 48, 26);
    doc.font('Times-Bold').fontSize(22).fillColor('#FAF6EF').text('Personal Data Archive', 48, 44);
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#EFE7DA')
      .text(`Generated ${bundle.exportedAt}`, 48, 74);

    let y = 120;
    const heading = (txt) => {
      if (y > 730) {
        doc.addPage();
        y = 48;
      }
      doc.font('Times-Bold').fontSize(13).fillColor('#0E1A2B').text(txt, 48, y);
      y += 18;
      doc.strokeColor('#E4DCCD').lineWidth(1).moveTo(48, y).lineTo(547, y).stroke();
      y += 10;
    };
    const line = (label, value) => {
      if (y > 750) {
        doc.addPage();
        y = 48;
      }
      doc
        .font('Helvetica-Bold')
        .fontSize(9)
        .fillColor('#7B8594')
        .text(label, 48, y, { width: 150 });
      doc
        .font('Helvetica')
        .fontSize(9.5)
        .fillColor('#0E1A2B')
        .text(String(value ?? '—'), 210, y, { width: 335 });
      y += 18;
    };

    const g = bundle.profile || {};
    heading('1. Personal Identity & Preferences');
    line('Full Name', `${g.firstName || ''} ${g.lastName || ''}`.trim());
    line('Email', g.email || '—');
    line('Phone', g.phone || '—');
    line('Nationality', g.nationality || '—');
    line(
      'Masked ID',
      g.idDocument?.maskedNumber ? `${g.idDocument.type} ${g.idDocument.maskedNumber}` : 'None'
    );
    line('Preferences', JSON.stringify(g.preferences || {}));

    y += 10;
    heading(`2. Reservations (${bundle.stays?.length || 0})`);
    for (const s of (bundle.stays || []).slice(0, 25)) {
      line(
        s.reference,
        `${s.branch?.name || 'Property'} · ${String(s.checkIn || '').slice(0, 10)} to ${String(
          s.checkOut || ''
        ).slice(0, 10)} · ${s.status}`
      );
    }

    y += 10;
    heading(
      `3. Financial & Tax Records (${bundle.financialRecords?.invoices?.length || 0} invoices)`
    );
    for (const inv of (bundle.financialRecords?.invoices || []).slice(0, 25)) {
      line(inv.invoiceNumber, `${inv.status} · Total ${inv.totalMinor} minor (${inv.currency})`);
    }

    y += 10;
    heading(`4. Consent Ledger (${bundle.consents?.length || 0})`);
    for (const c of (bundle.consents || []).slice(0, 25)) {
      line(
        c.purpose,
        `${c.granted ? 'Granted' : 'Withdrawn'} via ${c.source} (${String(c.recordedAt || '').slice(0, 10)})`
      );
    }

    doc.end();
  });
}

export async function downloadGuestPrivacyExport(req, format = 'json') {
  const guest = await resolvePortalGuestProfile(req);
  const bundle = await buildGuestPersonalDataBundle(guest._id);

  await audit(req, 'privacy.self_export', 'GuestProfile', null, { format }, String(guest._id));

  if (format === 'pdf') {
    const buffer = await renderDataBundlePdf(bundle);
    return {
      contentType: 'application/pdf',
      filename: `luxurystay-personal-data-${new Date().toISOString().slice(0, 10)}.pdf`,
      body: buffer,
    };
  }

  return {
    contentType: 'application/json; charset=utf-8',
    filename: `luxurystay-personal-data-${new Date().toISOString().slice(0, 10)}.json`,
    body: JSON.stringify(bundle, null, 2),
  };
}

export async function submitGuestDataRequest(req, { type, notes = '', correctionFields = null }) {
  const guest = await resolvePortalGuestProfile(req);

  if (type === 'Erasure') {
    const openErasure = await DataRequest.findOne({
      guest: guest._id,
      type: 'Erasure',
      status: { $in: ['Pending', 'InProgress'] },
    }).lean();
    if (openErasure) {
      throw new ConflictError('An active account erasure request is already in progress');
    }
  }

  if (
    type === 'Rectification' &&
    (!correctionFields || Object.keys(correctionFields).length === 0)
  ) {
    throw new ValidationError('Specify which personal fields you wish to correct');
  }

  const yr = String(new Date().getUTCFullYear()).slice(-2);
  const requestNumber = await nextSequence('DSR', { padLength: 5, year: yr });
  const now = new Date();
  const slaDueAt = new Date(now.getTime() + 30 * MS_PER_DAY);

  const created = await DataRequest.create({
    requestNumber,
    guest: guest._id,
    user: req.user.id,
    subjectEmail: guest.email || req.user.email || '',
    type,
    status: 'Pending',
    requestedAt: now,
    slaDueAt,
    correctionFields: correctionFields || null,
    notes: notes.trim(),
  });

  await audit(
    req,
    'privacy.request_create',
    'DataRequest',
    null,
    { requestNumber, type, guestId: String(guest._id) },
    String(created._id)
  );

  return { request: created.toObject() };
}

export async function listDataRequestsAdmin(query = {}) {
  const { page, limit, skip } = buildListQuery(query, {
    defaultSort: '-requestedAt',
    allowedSorts: ['requestedAt', 'slaDueAt', 'status'],
  });
  const filter = {};
  if (query.status) filter.status = query.status;
  if (query.type) filter.type = query.type;

  const [rawItems, total] = await Promise.all([
    DataRequest.find(filter)
      .populate('guest', 'firstName lastName email phone isDeleted')
      .populate('processedBy', 'firstName lastName email')
      .sort({ slaDueAt: 1, requestedAt: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    DataRequest.countDocuments(filter),
  ]);

  const nowMs = Date.now();
  const items = rawItems.map((row) => {
    const dueMs = row.slaDueAt
      ? new Date(row.slaDueAt).getTime()
      : row.requestedAt.getTime() + 30 * MS_PER_DAY;
    const isResolved = ['Completed', 'Rejected'].includes(row.status);
    const slaRemainingDays = Math.ceil((dueMs - nowMs) / MS_PER_DAY);
    return {
      ...row,
      slaRemainingDays,
      isOverdue: !isResolved && dueMs < nowMs,
    };
  });

  return {
    items,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function anonymiseGuestIdentity(
  req,
  guestId,
  reason = 'GDPR erasure request fulfilled'
) {
  const guest = await GuestProfile.findById(guestId);
  if (!guest) throw new NotFoundError('Guest profile not found');

  const shortToken = String(guest._id).slice(-6).toLowerCase();
  const anonymisedEmail = `redacted-${shortToken}-${Date.now()}@anonymised.local`;
  const beforeSummary = {
    firstName: guest.firstName,
    lastName: guest.lastName,
    email: guest.email,
    hasUser: Boolean(guest.user),
  };

  const now = new Date();
  guest.firstName = 'Anonymised';
  guest.lastName = 'Guest';
  guest.email = anonymisedEmail;
  guest.phone = '';
  guest.nationality = '';
  guest.dateOfBirth = null;
  guest.idDocument = {
    type: '',
    maskedNumber: '',
    fullNumber: '',
    last4: '',
    country: '',
    expiryDate: null,
  };
  guest.preferences = {};
  guest.staffNotes = [];
  guest.tags = [];
  guest.isVip = false;
  guest.vipTier = 'None';
  guest.consents = { marketingEmail: false, smsUpdates: false, consentUpdatedAt: now };
  guest.isDeleted = true;
  guest.deletedAt = now;
  await guest.save();

  if (guest.user) {
    const randomPw = await hashPassword(crypto.randomBytes(18).toString('hex'));
    await User.updateOne(
      { _id: guest.user },
      {
        $set: {
          firstName: 'Anonymised',
          lastName: 'Guest',
          email: anonymisedEmail,
          phone: '',
          passwordHash: randomPw,
          status: 'Inactive',
          isDeleted: true,
          deletedAt: now,
          refreshTokenFamilies: [],
          'twoFactor.enabled': false,
          'twoFactor.emailOtpHash': '',
          'twoFactor.challengeTokenHash': '',
        },
      }
    );
  }

  await Booking.updateMany(
    { guest: guest._id },
    {
      $set: {
        'contact.firstName': 'Anonymised',
        'contact.lastName': 'Guest',
        'contact.email': anonymisedEmail,
        'contact.phone': '',
        'preCheckIn.idDocument.maskedNumber': '',
        'preCheckIn.idDocument.last4': '',
        'preCheckIn.idDocument.country': '',
        'preCheckIn.idDocument.documentUrl': '',
        'preCheckIn.signedName': 'Redacted',
      },
    }
  );

  // Keep finalised invoices untouched so tax & accounting ledgers stay reconciled and immutable.
  const preservedInvoiceCount = await Invoice.countDocuments({ guest: guest._id });
  console.log('[privacy] guest erasure completed', { guestId: String(guest._id), preservedInvoiceCount });

  await audit(
    req,
    'privacy.erasure_completed',
    'GuestProfile',
    beforeSummary,
    { anonymised: true, preservedInvoiceCount, reason },
    String(guest._id)
  );

  return {
    guestId: String(guest._id),
    anonymisedEmail,
    preservedInvoiceCount,
  };
}

export async function processDataRequestAdmin(req, requestId, payload) {
  const doc = await DataRequest.findById(requestId);
  if (!doc) throw new NotFoundError('Data subject request not found');

  if (['Completed', 'Rejected'].includes(doc.status)) {
    throw new ConflictError(`Request is already ${doc.status}`);
  }

  const before = doc.toObject();
  const now = new Date();
  doc.processedBy = req.user.id;
  if (payload.notes) doc.notes = payload.notes.trim();

  if (payload.action === 'InProgress') {
    doc.status = 'InProgress';
    await doc.save();
    await audit(
      req,
      'privacy.request_in_progress',
      'DataRequest',
      before,
      doc.toObject(),
      String(doc._id)
    );
    return { request: doc.toObject() };
  }

  if (payload.action === 'Reject') {
    if (!payload.rejectionReason || payload.rejectionReason.trim().length < 3) {
      throw new ValidationError('Provide a rejection reason (min 3 chars)');
    }
    doc.status = 'Rejected';
    doc.rejectionReason = payload.rejectionReason.trim();
    doc.completedAt = now;
    await doc.save();
    await audit(
      req,
      'privacy.request_rejected',
      'DataRequest',
      before,
      doc.toObject(),
      String(doc._id)
    );
    return { request: doc.toObject() };
  }

  if (payload.action === 'Complete') {
    if (doc.type === 'Rectification' && doc.guest) {
      const fields = { ...(doc.correctionFields || {}), ...(payload.overrideFields || {}) };
      const guest = await GuestProfile.findById(doc.guest);
      if (guest && !guest.isDeleted) {
        const prevGuest = {
          firstName: guest.firstName,
          lastName: guest.lastName,
          phone: guest.phone,
          nationality: guest.nationality,
        };
        for (const k of ['firstName', 'lastName', 'phone', 'nationality']) {
          if (fields[k] !== undefined) guest[k] = String(fields[k]).trim();
        }
        await guest.save();
        if (guest.user) {
          await User.updateOne(
            { _id: guest.user },
            {
              $set: {
                ...(fields.firstName !== undefined
                  ? { firstName: String(fields.firstName).trim() }
                  : {}),
                ...(fields.lastName !== undefined
                  ? { lastName: String(fields.lastName).trim() }
                  : {}),
                ...(fields.phone !== undefined ? { phone: String(fields.phone).trim() } : {}),
              },
            }
          );
        }
        await audit(
          req,
          'privacy.rectification_applied',
          'GuestProfile',
          prevGuest,
          fields,
          String(guest._id)
        );
        doc.auditSummary = 'Personal fields updated on guest profile and account';
      }
    } else if (doc.type === 'Erasure' && doc.guest) {
      const result = await anonymiseGuestIdentity(req, doc.guest, doc.notes || 'DSR erasure');
      doc.auditSummary = `Anonymised guest PII; preserved ${result.preservedInvoiceCount} tax invoice(s)`;
    } else if (doc.type === 'Export') {
      doc.auditSummary = 'Export bundle prepared for data subject';
      await audit(
        req,
        'privacy.export_fulfilled',
        'DataRequest',
        null,
        { requestNumber: doc.requestNumber },
        String(doc._id)
      );
    }

    doc.status = 'Completed';
    doc.completedAt = now;
    await doc.save();
    await audit(
      req,
      'privacy.request_completed',
      'DataRequest',
      before,
      doc.toObject(),
      String(doc._id)
    );
    return { request: doc.toObject() };
  }

  throw new BadRequestError(`Unsupported action "${payload.action}"`);
}

export async function runGovernanceRetentionJob(now = new Date()) {
  const [inactiveDays, logDays] = await Promise.all([
    getSetting('governance.inactiveGuestRetentionDays', null),
    getSetting('governance.logRetentionDays', null),
  ]);

  const cookieCutoff = new Date(now.getTime() - (Number(inactiveDays) || 1095) * MS_PER_DAY);
  const holdCutoff = new Date(now.getTime() - 30 * MS_PER_DAY);
  const logCutoffMs = now.getTime() - (Number(logDays) || 30) * MS_PER_DAY;

  const [auditDel, consentDel, holdDel] = await Promise.all([
    AuditLog.deleteMany({ expiresAt: { $lte: now } }),
    ConsentRecord.deleteMany({
      guest: null,
      purpose: { $in: ['CookieEssential', 'CookieAnalytics', 'CookiePersonalisation'] },
      recordedAt: { $lte: cookieCutoff },
    }),
    InventoryHold.deleteMany({
      status: { $in: ['Expired', 'Released'] },
      expiresAt: { $lte: holdCutoff },
    }),
  ]);

  let prunedLogFiles = 0;
  const logDir = path.resolve(env.LOG_DIR);
  if (fs.existsSync(logDir)) {
    for (const file of fs.readdirSync(logDir)) {
      if (!file.endsWith('.log') && !file.endsWith('.gz')) continue;
      const fullPath = path.join(logDir, file);
      const stat = fs.statSync(fullPath);
      if (stat.isFile() && stat.mtimeMs < logCutoffMs) {
        fs.unlinkSync(fullPath);
        prunedLogFiles += 1;
      }
    }
  }

  return {
    deletedAuditLogs: auditDel.deletedCount || 0,
    deletedCookieConsents: consentDel.deletedCount || 0,
    deletedExpiredHolds: holdDel.deletedCount || 0,
    prunedLogFiles,
  };
}
