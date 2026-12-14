import { Booking, Branch, Charge, Folio, NightAudit, Payment, Room } from '../models/index.js';
import { DOMAIN_EVENTS, emitDomainEvent } from '../events/domainEvents.js';
import { emitToBranch } from '../sockets/index.js';
import { audit } from '../utils/audit.js';
import { toBranchCalendarDay } from '../utils/dates.js';
import { ConflictError, NotFoundError, ValidationError } from '../utils/errors.js';
import { buildListQuery } from '../utils/query.js';
import { postNightlyRoomCharge, recalculateFolioTotals } from './billing.service.js';
import { processNoShows } from './reservationJobs.service.js';
import { nextSequence } from './sequence.service.js';
import { ensureBranchAccess } from './roomType.service.js';
import { shortYear } from './reservation.service.js';
import { resolveStaffBranch } from './staffReservation.service.js';

export async function runNightAudit(
  reqOrSystem,
  { branchId = null, businessDate = null, isManual = true } = {}
) {
  const branch = reqOrSystem?.user
    ? await resolveStaffBranch(reqOrSystem, branchId)
    : await Branch.findOne({ _id: branchId, isDeleted: false }).lean();

  if (!branch) throw new NotFoundError('Branch not found');

  const tz = branch.timezone || 'UTC';
  const businessDay = toBranchCalendarDay(businessDate || new Date(), tz);
  const nextDay = new Date(businessDay.getTime() + 86_400_000);

  // Bail out early if this business date is already closed so retries don't double-post room charges
  const existingAudit = await NightAudit.findOne({
    branch: branch._id,
    businessDate: businessDay,
  }).lean();

  if (existingAudit && existingAudit.isClosed) {
    console.log('[night-audit] day already closed, returning existing audit:', existingAudit.auditNumber);
    return {
      audit: existingAudit,
      idempotentReplay: true,
    };
  }

  const inHouseBookings = await Booking.find({
    branch: branch._id,
    isDeleted: false,
    status: 'Checked-in',
    checkIn: { $lt: nextDay },
    checkOut: { $gt: businessDay },
  });

  let processedBookings = 0;
  let postedCount = 0;
  let skippedAlreadyPosted = 0;
  let totalPostedMinor = 0;
  const bookingRefs = [];
  const yr = shortYear(new Date());

  for (const booking of inHouseBookings) {
    processedBookings += 1;
    let folio = await Folio.findOne({ booking: booking._id });
    if (!folio) {
      const folioNumber =
        booking.masterFolioRef || (await nextSequence('FOL', { padLength: 6, year: yr }));
      folio = await Folio.create({
        folioNumber,
        branch: booking.branch,
        booking: booking._id,
        guest: booking.guest,
        currency: booking.priceSnapshot?.currency || branch.currency || 'USD',
        chargesTotalMinor: 0,
        paymentsTotalMinor: 0,
        balanceMinor: 0,
        status: 'Open',
      });
    }

    const res = await postNightlyRoomCharge({
      booking,
      branch,
      folio,
      nightDate: businessDay,
      actorId: reqOrSystem?.user?.id || null,
    });

    if (res.skipped) {
      skippedAlreadyPosted += 1;
    } else {
      postedCount += 1;
      totalPostedMinor += res.postedMinor || 0;
      bookingRefs.push(booking.reference);
      await recalculateFolioTotals(folio._id);
    }
  }

  const endOfBusinessDay = new Date(businessDay.getTime() + 23 * 3_600_000 + 59 * 60_000);
  const effectiveSweepNow = new Date(Math.max(Date.now(), endOfBusinessDay.getTime()));
  const noShowResult = await processNoShows({
    branchId: branch._id,
    now: effectiveSweepNow,
  });

  const pastDueOrCheckedOutIds = (
    await Booking.find({
      branch: branch._id,
      isDeleted: false,
      $or: [{ status: 'Checked-out' }, { status: 'Checked-in', checkOut: { $lte: nextDay } }],
    })
      .select('_id')
      .lean()
  ).map((b) => b._id);

  const unpaidFolios = pastDueOrCheckedOutIds.length
    ? await Folio.find({
        branch: branch._id,
        booking: { $in: pastDueOrCheckedOutIds },
        balanceMinor: { $gt: 0 },
      })
        .select('_id balanceMinor')
        .lean()
    : [];

  const unpaidFolioIds = unpaidFolios.map((f) => f._id);
  const unpaidBalanceTotalMinor = unpaidFolios.reduce((s, f) => s + (f.balanceMinor || 0), 0);

  if (unpaidFolioIds.length > 0) {
    await Folio.updateMany({ _id: { $in: unpaidFolioIds } }, { $set: { flaggedUnpaid: true } });
  }

  const [dayCharges, dayPayments, occupiedRooms, totalRooms] = await Promise.all([
    Charge.find({
      branch: branch._id,
      voided: { $ne: true },
      $or: [
        { serviceDate: businessDay },
        { serviceDate: null, createdAt: { $gte: businessDay, $lt: nextDay } },
      ],
    })
      .select('category totalMinor serviceChargeMinor taxMinor discountMinor')
      .lean(),
    Payment.find({
      branch: branch._id,
      status: { $in: ['Succeeded', 'Partially Refunded', 'Refunded'] },
      $or: [
        { businessDate: businessDay },
        { businessDate: null, createdAt: { $gte: businessDay, $lt: nextDay } },
      ],
    })
      .select('amountMinor isRefund')
      .lean(),
    Room.countDocuments({
      branch: branch._id,
      status: 'Occupied',
      isActive: true,
      isArchived: { $ne: true },
    }),
    Room.countDocuments({
      branch: branch._id,
      isActive: true,
      isArchived: { $ne: true },
    }),
  ]);

  let roomRevenueMinor = 0;
  let ancillaryRevenueMinor = 0;
  let taxMinor = 0;
  let serviceChargeMinor = 0;
  let discountsMinor = 0;

  for (const ch of dayCharges) {
    if (ch.category === 'Room') roomRevenueMinor += ch.totalMinor || 0;
    else if (ch.category === 'Tax') taxMinor += ch.totalMinor || 0;
    else if (ch.category === 'ServiceCharge') serviceChargeMinor += ch.totalMinor || 0;
    else if (ch.category === 'Discount') discountsMinor += Math.abs(ch.totalMinor || 0);
    else ancillaryRevenueMinor += ch.totalMinor || 0;

    serviceChargeMinor += ch.serviceChargeMinor || 0;
    taxMinor += ch.taxMinor || 0;
    discountsMinor += ch.discountMinor || 0;
  }

  const paymentsCollectedMinor = dayPayments
    .filter((p) => !p.isRefund && p.amountMinor > 0)
    .reduce((s, p) => s + p.amountMinor, 0);
  const refundsMinor = dayPayments
    .filter((p) => p.isRefund || p.amountMinor < 0)
    .reduce((s, p) => s + Math.abs(p.amountMinor || 0), 0);

  const summary = {
    roomRevenueMinor,
    ancillaryRevenueMinor,
    taxMinor,
    serviceChargeMinor,
    discountsMinor,
    paymentsCollectedMinor,
    refundsMinor,
    netRevenueMinor: roomRevenueMinor + ancillaryRevenueMinor,
    unpaidBalanceTotalMinor,
    occupiedRooms,
    totalRooms,
  };

  const steps = {
    roomCharges: {
      processedBookings,
      postedCount,
      skippedAlreadyPosted,
      totalPostedMinor,
      bookingRefs,
    },
    noShows: {
      markedCount: noShowResult.markedCount || 0,
      bookingIds: noShowResult.bookingIds || [],
    },
    unpaidFolios: {
      flaggedCount: unpaidFolios.length,
      totalBalanceMinor: unpaidBalanceTotalMinor,
      folioIds: unpaidFolioIds,
    },
    dayClosed: true,
  };

  let auditDoc;
  if (existingAudit) {
    auditDoc = await NightAudit.findByIdAndUpdate(
      existingAudit._id,
      {
        $set: {
          status: 'Completed',
          isClosed: true,
          closedAt: new Date(),
          runBy: reqOrSystem?.user?.id || null,
          isManual,
          steps,
          summary,
        },
      },
      { new: true }
    ).lean();
  } else {
    const auditNumber = await nextSequence(`AUD-${(branch.code || 'HMS').toUpperCase()}`, {
      padLength: 5,
      year: yr,
    });
    const created = await NightAudit.create({
      auditNumber,
      branch: branch._id,
      businessDate: businessDay,
      status: 'Completed',
      isClosed: true,
      closedAt: new Date(),
      runBy: reqOrSystem?.user?.id || null,
      isManual,
      steps,
      summary,
    });
    auditDoc = created.toObject();
  }

  await audit(
    reqOrSystem || null,
    'billing.night_audit',
    'NightAudit',
    null,
    {
      auditNumber: auditDoc.auditNumber,
      businessDate: businessDay.toISOString().slice(0, 10),
      postedCount,
      noShowsMarked: steps.noShows.markedCount,
      unpaidFlagged: steps.unpaidFolios.flaggedCount,
      isManual,
    },
    String(auditDoc._id)
  );

  await emitDomainEvent(DOMAIN_EVENTS.NIGHT_AUDIT_COMPLETED, {
    branchId: String(branch._id),
    auditId: String(auditDoc._id),
    auditNumber: auditDoc.auditNumber,
    businessDate: businessDay.toISOString().slice(0, 10),
    postedCount,
    noShowsMarked: steps.noShows.markedCount,
  });

  if (steps.unpaidFolios.flaggedCount > 0) {
    await emitDomainEvent(DOMAIN_EVENTS.UNPAID_FOLIOS_FLAGGED, {
      branchId: String(branch._id),
      auditId: String(auditDoc._id),
      businessDate: businessDay.toISOString().slice(0, 10),
      flaggedCount: steps.unpaidFolios.flaggedCount,
    });
  }

  emitToBranch(branch._id, 'reservation:updated', {
    branchId: String(branch._id),
    action: 'night_audit_completed',
  });

  return {
    audit: auditDoc,
    idempotentReplay: false,
  };
}

export async function runNightAuditAllBranches() {
  const branches = await Branch.find({ isDeleted: false, isActive: true }).select('_id').lean();
  let completedCount = 0;
  for (const br of branches) {
    await runNightAudit(null, { branchId: String(br._id), isManual: false });
    completedCount += 1;
  }
  return { completedCount };
}

export async function listNightAudits(req, query = {}) {
  const branch = await resolveStaffBranch(req, query.branchId);
  const { page, limit, skip } = buildListQuery(query);

  const [items, total] = await Promise.all([
    NightAudit.find({ branch: branch._id })
      .populate('runBy', 'firstName lastName')
      .sort({ businessDate: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    NightAudit.countDocuments({ branch: branch._id }),
  ]);

  return {
    branch: { _id: branch._id, name: branch.name, code: branch.code, currency: branch.currency },
    items,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function reopenNightAuditDay(req, auditId, { reason }) {
  if (!reason || reason.trim().length < 3) {
    throw new ValidationError('Provide a reason to reopen a closed business day');
  }
  const auditDoc = await NightAudit.findById(auditId);
  if (!auditDoc) throw new NotFoundError('Night audit record not found');
  ensureBranchAccess(req, auditDoc.branch);

  if (!auditDoc.isClosed) {
    throw new ConflictError('Business day is already open');
  }

  auditDoc.isClosed = false;
  auditDoc.status = 'Reopened';
  auditDoc.steps.dayClosed = false;
  auditDoc.reopenHistory.push({
    reopenedBy: req.user.id,
    reason: reason.trim(),
    reopenedAt: new Date(),
  });
  await auditDoc.save();

  await audit(
    req,
    'billing.night_audit_reopen',
    'NightAudit',
    { isClosed: true },
    { isClosed: false, reason: reason.trim() },
    String(auditDoc._id)
  );

  return { audit: auditDoc.toObject() };
}
