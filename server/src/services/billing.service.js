import mongoose from 'mongoose';
import {
  Booking,
  Branch,
  CashUp,
  Charge,
  CorporateRate,
  CreditNote,
  Folio,
  GuestProfile,
  Invoice,
  NightAudit,
  Payment,
  PaymentIntent,
  Refund,
  ServiceCharge,
  TaxRule,
} from '../models/index.js';
import { DOMAIN_EVENTS, emitDomainEvent } from '../events/domainEvents.js';
import { emitToBranch } from '../sockets/index.js';
import { audit } from '../utils/audit.js';
import { toBranchCalendarDay } from '../utils/dates.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../utils/errors.js';
import { calcPercent, formatMoney, roundByMode } from '../utils/money.js';
import { buildListQuery } from '../utils/query.js';
import { getPaymentProvider } from './payments/paymentProvider.js';
import { nextSequence } from './sequence.service.js';
import { getEffectiveSettings } from './settings.service.js';
import { ensureBranchAccess } from './roomType.service.js';
import { shortYear } from './reservation.service.js';
import { resolveStaffBranch } from './staffReservation.service.js';

const AR_DUE_DAYS = 30;

function mapCategoryToRuleScope(category) {
  if (category === 'Room') return 'Room';
  return 'Service';
}

export function calculateChargeFinancials({
  unitPriceMinor,
  quantity = 1,
  discountMinor = 0,
  category = 'Other',
  taxRules = [],
  serviceCharges = [],
  roundingRule = 'HalfUp',
  applyBranchTaxes = true,
  explicitTaxMinor = 0,
}) {
  const qty = Math.max(1, Number.parseInt(quantity, 10) || 1);
  const grossMinor = unitPriceMinor * qty;
  const clampedDiscount = Math.max(0, Math.min(Math.max(0, grossMinor), discountMinor || 0));
  const netBaseMinor = grossMinor - clampedDiscount;

  if (!applyBranchTaxes || netBaseMinor <= 0) {
    const manualTax = explicitTaxMinor || 0;
    return {
      grossMinor,
      discountMinor: clampedDiscount,
      netBaseMinor,
      serviceChargeMinor: 0,
      inclusiveTaxMinor: 0,
      exclusiveTaxMinor: manualTax,
      taxMinor: manualTax,
      taxBreakdown: [],
      totalMinor: netBaseMinor + manualTax,
    };
  }

  const scope = mapCategoryToRuleScope(category);
  let serviceChargeMinor = 0;
  for (const sc of serviceCharges) {
    if (!sc.isActive) continue;
    if (sc.appliesTo?.length && !sc.appliesTo.includes(scope)) continue;
    const pctPart = sc.ratePercent ? calcPercent(netBaseMinor, sc.ratePercent, roundingRule) : 0;
    const flatPart = (sc.flatMinor || 0) * qty;
    serviceChargeMinor += pctPart + flatPart;
  }

  const scopedTaxes = (taxRules || []).filter(
    (t) => t.isActive !== false && (!t.appliesTo?.length || t.appliesTo.includes(scope))
  );
  const inclusiveTaxes = scopedTaxes.filter((t) => t.isInclusive);
  const exclusiveNonCompound = scopedTaxes.filter((t) => !t.isInclusive && !t.isCompound);
  const exclusiveCompound = scopedTaxes.filter((t) => !t.isInclusive && t.isCompound);

  const taxBreakdown = [];
  let inclusiveTaxMinor = 0;

  if (inclusiveTaxes.length > 0) {
    const totalInclusivePct = inclusiveTaxes.reduce((sum, t) => sum + (t.ratePercent || 0), 0);
    const totalExtracted =
      totalInclusivePct > 0
        ? roundByMode((netBaseMinor * totalInclusivePct) / (100 + totalInclusivePct), roundingRule)
        : 0;
    let allocated = 0;
    inclusiveTaxes.forEach((t, idx) => {
      const amt =
        idx === inclusiveTaxes.length - 1
          ? totalExtracted - allocated
          : totalInclusivePct > 0
            ? roundByMode((totalExtracted * t.ratePercent) / totalInclusivePct, roundingRule)
            : 0;
      allocated += amt;
      inclusiveTaxMinor += amt;
      taxBreakdown.push({
        code: t.code,
        name: t.name,
        ratePercent: t.ratePercent,
        isInclusive: true,
        isCompound: false,
        amountMinor: amt,
      });
    });
  }

  let exclusiveNonCompoundMinor = 0;
  for (const t of exclusiveNonCompound) {
    const amt = calcPercent(netBaseMinor, t.ratePercent, roundingRule);
    exclusiveNonCompoundMinor += amt;
    taxBreakdown.push({
      code: t.code,
      name: t.name,
      ratePercent: t.ratePercent,
      isInclusive: false,
      isCompound: false,
      amountMinor: amt,
    });
  }

  let exclusiveCompoundMinor = 0;
  const compoundBase = netBaseMinor + serviceChargeMinor + exclusiveNonCompoundMinor;
  for (const t of exclusiveCompound) {
    const amt = calcPercent(compoundBase, t.ratePercent, roundingRule);
    exclusiveCompoundMinor += amt;
    taxBreakdown.push({
      code: t.code,
      name: t.name,
      ratePercent: t.ratePercent,
      isInclusive: false,
      isCompound: true,
      amountMinor: amt,
    });
  }

  const exclusiveTaxMinor = exclusiveNonCompoundMinor + exclusiveCompoundMinor;
  const taxMinor = inclusiveTaxMinor + exclusiveTaxMinor;
  const totalMinor = netBaseMinor + serviceChargeMinor + exclusiveTaxMinor;

  return {
    grossMinor,
    discountMinor: clampedDiscount,
    netBaseMinor,
    serviceChargeMinor,
    inclusiveTaxMinor,
    exclusiveTaxMinor,
    taxMinor,
    taxBreakdown,
    totalMinor,
  };
}

export async function recalculateFolioTotals(folioOrId, session = null) {
  const folio =
    typeof folioOrId === 'string' || folioOrId instanceof mongoose.Types.ObjectId
      ? await Folio.findById(folioOrId).session(session)
      : folioOrId;
  if (!folio) throw new NotFoundError('Folio not found');

  const [charges, payments] = await Promise.all([
    Charge.find({ folio: folio._id, voided: { $ne: true } })
      .select('totalMinor')
      .session(session)
      .lean(),
    Payment.find({
      folio: folio._id,
      status: { $in: ['Succeeded', 'Partially Refunded', 'Refunded'] },
    })
      .select('amountMinor')
      .session(session)
      .lean(),
  ]);

  const chargesTotalMinor = charges.reduce((sum, c) => sum + (c.totalMinor || 0), 0);
  const paymentsTotalMinor = payments.reduce((sum, p) => sum + (p.amountMinor || 0), 0);
  folio.chargesTotalMinor = chargesTotalMinor;
  folio.paymentsTotalMinor = paymentsTotalMinor;
  folio.balanceMinor = chargesTotalMinor - paymentsTotalMinor;

  if (folio.status !== 'Closed') {
    if (folio.balanceMinor <= 0 && folio.status === 'Open') {
      folio.status = 'Settled';
      folio.settledAt = folio.settledAt || new Date();
    } else if (folio.balanceMinor > 0 && folio.status === 'Settled') {
      folio.status = 'Open';
      folio.settledAt = null;
    }
  }

  await folio.save({ session });
  return folio;
}

export async function assertBusinessDayOpen(
  req,
  branchId,
  targetDate,
  timeZone = 'UTC',
  { overrideClosedDay = false, overrideReason = '' } = {}
) {
  const businessDay = toBranchCalendarDay(targetDate || new Date(), timeZone);
  const closedAudit = await NightAudit.findOne({
    branch: branchId,
    businessDate: businessDay,
    isClosed: true,
  })
    .select('auditNumber businessDate')
    .lean();

  if (!closedAudit) return businessDay;

  if (!overrideClosedDay) {
    throw new ConflictError(
      `Business day ${businessDay.toISOString().slice(0, 10)} is closed by Night Audit (${closedAudit.auditNumber}); manager override required`
    );
  }
  if (!req?.user?.permissions?.includes('billing.override')) {
    throw new ForbiddenError(
      'Manager permission (billing.override) is required to post to a closed business day'
    );
  }
  if (!overrideReason || overrideReason.trim().length < 3) {
    throw new ValidationError('Provide an override reason (min 3 chars) to post to a closed day');
  }

  await audit(
    req,
    'billing.closed_day_override',
    'NightAudit',
    { businessDate: businessDay.toISOString().slice(0, 10) },
    {
      auditNumber: closedAudit.auditNumber,
      reason: overrideReason.trim(),
    },
    String(closedAudit._id)
  );

  return businessDay;
}

export function computeSplitBillingSummary(folio, charges = [], payments = []) {
  const splitAccounts = folio.splitAccounts || [];
  if (splitAccounts.length === 0) return [];

  const activeCharges = charges.filter((c) => !c.voided);
  const activePayments = payments.filter((p) =>
    ['Succeeded', 'Partially Refunded', 'Refunded'].includes(p.status)
  );

  const directChargeTotals = new Map();
  let unassignedMinor = 0;

  for (const ch of activeCharges) {
    if (ch.splitId && splitAccounts.some((s) => s.splitId === ch.splitId)) {
      directChargeTotals.set(
        ch.splitId,
        (directChargeTotals.get(ch.splitId) || 0) + (ch.totalMinor || 0)
      );
    } else {
      unassignedMinor += ch.totalMinor || 0;
    }
  }

  const totalPct = splitAccounts.reduce((s, acc) => s + (acc.sharePercent || 0), 0);
  let distributedUnassigned = 0;

  return splitAccounts.map((acc, idx) => {
    const directMinor = directChargeTotals.get(acc.splitId) || 0;
    let shareOfUnassignedMinor = 0;
    if (totalPct > 0 && unassignedMinor !== 0) {
      if (idx === splitAccounts.length - 1) {
        shareOfUnassignedMinor = unassignedMinor - distributedUnassigned;
      } else {
        shareOfUnassignedMinor = roundByMode(
          (unassignedMinor * (acc.sharePercent || 0)) / totalPct,
          'HalfUp'
        );
        distributedUnassigned += shareOfUnassignedMinor;
      }
    } else if (acc.fixedAmountMinor > 0) {
      shareOfUnassignedMinor = acc.fixedAmountMinor;
    }

    const allocatedMinor = directMinor + shareOfUnassignedMinor;
    const paidMinor = activePayments
      .filter((p) => p.splitId === acc.splitId)
      .reduce((s, p) => s + (p.amountMinor || 0), 0);
    const balanceMinor = allocatedMinor - paidMinor;

    return {
      splitId: acc.splitId,
      payerName: acc.payerName,
      payerEmail: acc.payerEmail || '',
      payerType: acc.payerType || 'Guest',
      companyCode: acc.companyCode || '',
      sharePercent: acc.sharePercent || 0,
      directChargeMinor: directMinor,
      shareOfUnassignedMinor,
      allocatedMinor,
      paidMinor,
      balanceMinor,
      status: balanceMinor <= 0 ? 'Settled' : 'Open',
    };
  });
}

export async function postNightlyRoomCharge({
  booking,
  branch,
  folio,
  nightDate,
  actorId = null,
  session = null,
}) {
  const tz = branch?.timezone || 'UTC';
  const nightDay = toBranchCalendarDay(nightDate, tz);
  const nightIso = nightDay.toISOString().slice(0, 10);
  const sourceType = 'night_audit_room';
  const sourceRef = `${booking._id}:${nightIso}`;

  const [existingUpfront, existingNightCharge] = await Promise.all([
    Charge.findOne({ folio: folio._id, sourceType: 'booking_room', voided: { $ne: true } })
      .select('_id')
      .session(session)
      .lean(),
    Charge.findOne({ sourceType, sourceRef }).select('_id').session(session).lean(),
  ]);

  if (existingUpfront || existingNightCharge) {
    return { skipped: true, postedMinor: 0, charge: null };
  }

  const snap = booking.priceSnapshot || {};
  const totalNights = Math.max(1, booking.nights || 1);

  let nightlyNetRoomMinor = 0;
  let nightlyExclusiveTaxMinor = 0;
  let nightlyServiceMinor = 0;
  let matchedDailyRates = false;

  for (const line of booking.lines || []) {
    const rateMatch = (line.nightlyRates || []).find(
      (r) => r.date && new Date(r.date).toISOString().slice(0, 10) === nightIso
    );
    if (rateMatch) {
      nightlyNetRoomMinor += (rateMatch.finalNightMinor || 0) * (line.quantity || 1);
      matchedDailyRates = true;
    }
  }

  if (!matchedDailyRates) {
    const roomNetTotal = Math.max(
      0,
      (snap.roomSubtotalMinor || 0) - (snap.discountTotalMinor || 0)
    );
    nightlyNetRoomMinor = Math.floor(roomNetTotal / totalNights);
    const exTaxTotal = snap.exclusiveTaxMinor ?? snap.taxTotalMinor ?? 0;
    nightlyExclusiveTaxMinor = Math.floor(exTaxTotal / totalNights);
    nightlyServiceMinor = Math.floor((snap.serviceChargeMinor || 0) / totalNights);
  } else {
    const netRoomStay = Math.max(0, (snap.roomSubtotalMinor || 0) - (snap.discountTotalMinor || 0));
    const ratio = netRoomStay > 0 ? nightlyNetRoomMinor / netRoomStay : 1 / totalNights;
    const exTaxTotal = snap.exclusiveTaxMinor ?? snap.taxTotalMinor ?? 0;
    nightlyExclusiveTaxMinor = roundByMode(exTaxTotal * ratio, 'HalfUp');
    nightlyServiceMinor = roundByMode((snap.serviceChargeMinor || 0) * ratio, 'HalfUp');
  }

  const totalMinor = nightlyNetRoomMinor + nightlyServiceMinor + nightlyExclusiveTaxMinor;

  const [created] = await Charge.create(
    [
      {
        folio: folio._id,
        branch: booking.branch,
        category: 'Room',
        description: `Nightly room charge (${nightIso} — ${booking.reference})`,
        serviceDate: nightDay,
        quantity: 1,
        unitPriceMinor: nightlyNetRoomMinor,
        discountMinor: 0,
        serviceChargeMinor: nightlyServiceMinor,
        taxMinor: nightlyExclusiveTaxMinor,
        exclusiveTaxMinor: nightlyExclusiveTaxMinor,
        totalMinor,
        sourceType,
        sourceRef,
        postedBy: actorId,
      },
    ],
    { session }
  );

  return { skipped: false, postedMinor: totalMinor, charge: created };
}

export async function listFolios(req, query = {}) {
  const branch = await resolveStaffBranch(req, query.branchId);
  const { page, limit, skip } = buildListQuery(query);

  const filter = { branch: branch._id };
  if (query.status && ['Open', 'Settled', 'Closed'].includes(query.status)) {
    filter.status = query.status;
  }
  if (query.flaggedUnpaid === 'true' || query.flaggedUnpaid === true) {
    filter.flaggedUnpaid = true;
  }
  if (query.cityLedgerOnly === 'true' || query.cityLedgerOnly === true) {
    filter.cityLedgerStatus = { $ne: 'None' };
  }

  if (query.search?.trim()) {
    const regex = new RegExp(query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const [matchedBookings, matchedGuests] = await Promise.all([
      Booking.find({ branch: branch._id, reference: regex }).select('_id').lean(),
      GuestProfile.find({
        $or: [{ firstName: regex }, { lastName: regex }, { email: regex }],
      })
        .select('_id')
        .lean(),
    ]);
    filter.$or = [
      { folioNumber: regex },
      { companyCode: regex },
      { booking: { $in: matchedBookings.map((b) => b._id) } },
      { guest: { $in: matchedGuests.map((g) => g._id) } },
    ];
  }

  const [items, total] = await Promise.all([
    Folio.find(filter)
      .populate('guest', 'firstName lastName email phone vipTier isVip')
      .populate('booking', 'reference status checkIn checkOut nights guaranteeType')
      .populate('corporateAccount', 'companyCode companyName')
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Folio.countDocuments(filter),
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

export async function getFolioDetail(req, folioIdOrBookingId) {
  let folio = await Folio.findById(folioIdOrBookingId)
    .populate('guest', 'firstName lastName email phone vipTier isVip idDocument.maskedNumber')
    .populate({
      path: 'booking',
      populate: [
        { path: 'lines.roomType', select: 'name code' },
        { path: 'lines.assignedRooms', select: 'roomNumber floor status' },
      ],
    })
    .populate('corporateAccount', 'companyCode companyName contactEmail')
    .lean();

  if (!folio) {
    folio = await Folio.findOne({ booking: folioIdOrBookingId })
      .populate('guest', 'firstName lastName email phone vipTier isVip idDocument.maskedNumber')
      .populate({
        path: 'booking',
        populate: [
          { path: 'lines.roomType', select: 'name code' },
          { path: 'lines.assignedRooms', select: 'roomNumber floor status' },
        ],
      })
      .populate('corporateAccount', 'companyCode companyName contactEmail')
      .lean();
  }
  if (!folio) throw new NotFoundError('Folio not found');
  ensureBranchAccess(req, folio.branch);

  const [branch, charges, payments, refunds, paymentIntents, invoices, creditNotes, settingsRes] =
    await Promise.all([
      Branch.findById(folio.branch)
        .select('name code timezone currency address email phone')
        .lean(),
      Charge.find({ folio: folio._id })
        .populate('postedBy', 'firstName lastName')
        .populate('voidedBy', 'firstName lastName')
        .populate('managerApprovedBy', 'firstName lastName')
        .sort({ serviceDate: 1, createdAt: 1 })
        .lean(),
      Payment.find({ folio: folio._id })
        .populate('receivedBy', 'firstName lastName')
        .populate('markedReceivedBy', 'firstName lastName')
        .populate('corporateRate', 'companyCode companyName')
        .sort({ createdAt: -1 })
        .lean(),
      Refund.find({ folio: folio._id })
        .populate('requestedBy', 'firstName lastName')
        .populate('approvedBy', 'firstName lastName')
        .populate('rejectedBy', 'firstName lastName')
        .sort({ createdAt: -1 })
        .lean(),
      PaymentIntent.find({
        $or: [{ folio: folio._id }, { booking: folio.booking?._id || folio.booking }],
      })
        .select('-cardSummary.cardholderName')
        .sort({ createdAt: -1 })
        .lean(),
      Invoice.find({ folio: folio._id }).sort({ issuedAt: -1 }).lean(),
      CreditNote.find({ folio: folio._id })
        .populate('issuedBy', 'firstName lastName')
        .sort({ issuedAt: -1 })
        .lean(),
      getEffectiveSettings(folio.branch),
    ]);

  const splitSummary = computeSplitBillingSummary(folio, charges, payments);

  return {
    folio,
    branch,
    booking: folio.booking,
    guest: folio.guest,
    charges,
    payments,
    refunds,
    paymentIntents,
    invoices,
    creditNotes,
    splitSummary,
    approvalThresholdMinor:
      settingsRes.resolved?.['finance.managerApprovalThresholdMinor'] ?? 10000,
  };
}

export async function postFolioCharge(req, folioId, payload) {
  const folio = await Folio.findById(folioId);
  if (!folio) throw new NotFoundError('Folio not found');
  ensureBranchAccess(req, folio.branch);

  if (folio.status === 'Closed' && !payload.overrideClosedDay) {
    throw new ConflictError('Cannot post charges to a closed folio without manager override');
  }

  const [branch, settingsRes, taxRules, serviceCharges] = await Promise.all([
    Branch.findById(folio.branch).lean(),
    getEffectiveSettings(folio.branch),
    TaxRule.find({ branch: folio.branch, isActive: true }).lean(),
    ServiceCharge.find({ branch: folio.branch, isActive: true }).lean(),
  ]);

  const tz = branch?.timezone || 'UTC';
  const serviceDate = await assertBusinessDayOpen(req, folio.branch, payload.serviceDate, tz, {
    overrideClosedDay: payload.overrideClosedDay,
    overrideReason: payload.overrideReason,
  });

  const thresholdMinor = settingsRes.resolved?.['finance.managerApprovalThresholdMinor'] ?? 10000;
  const roundingRule = settingsRes.resolved?.['finance.roundingRule'] || 'HalfUp';

  const calc = calculateChargeFinancials({
    unitPriceMinor: payload.unitPriceMinor,
    quantity: payload.quantity || 1,
    discountMinor: payload.discountMinor || 0,
    category: payload.category,
    taxRules,
    serviceCharges,
    roundingRule,
    applyBranchTaxes: Boolean(payload.applyBranchTaxes),
    explicitTaxMinor: payload.taxMinor || 0,
  });

  if (
    (calc.discountMinor > thresholdMinor || calc.totalMinor < -thresholdMinor) &&
    !req.user.permissions?.includes('billing.override')
  ) {
    throw new ForbiddenError(
      `Discounts or negative adjustments exceeding ${formatMoney(thresholdMinor, folio.currency)} require manager approval (billing.override)`
    );
  }

  if (payload.splitId) {
    const validSplit = (folio.splitAccounts || []).some((s) => s.splitId === payload.splitId);
    if (!validSplit) {
      throw new ValidationError(`Split account "${payload.splitId}" is not configured on folio`);
    }
  }

  const splitAcc = (folio.splitAccounts || []).find((s) => s.splitId === payload.splitId);
  const charge = await Charge.create({
    folio: folio._id,
    branch: folio.branch,
    category: payload.category,
    description: payload.description.trim(),
    serviceDate,
    quantity: payload.quantity || 1,
    unitPriceMinor: payload.unitPriceMinor,
    discountMinor: calc.discountMinor,
    serviceChargeMinor: calc.serviceChargeMinor,
    taxMinor: calc.taxMinor,
    inclusiveTaxMinor: calc.inclusiveTaxMinor,
    exclusiveTaxMinor: calc.exclusiveTaxMinor,
    taxBreakdown: calc.taxBreakdown,
    totalMinor: calc.totalMinor,
    splitId: payload.splitId || '',
    payerName: splitAcc?.payerName || '',
    sourceType: payload.sourceType || '',
    sourceRef: payload.sourceRef || '',
    postedBy: req.user.id,
  });

  const updatedFolio = await recalculateFolioTotals(folio);

  await audit(
    req,
    'folio.charge_post',
    'Folio',
    null,
    {
      folioNumber: folio.folioNumber,
      chargeId: String(charge._id),
      category: charge.category,
      description: charge.description,
      totalMinor: charge.totalMinor,
    },
    String(folio._id)
  );
  emitToBranch(folio.branch, 'reservation:updated', {
    branchId: String(folio.branch),
    bookingId: String(folio.booking),
    action: 'folio_updated',
  });

  return { charge: charge.toObject(), folio: updatedFolio.toObject() };
}

export async function voidFolioCharge(req, folioId, chargeId, payload) {
  const folio = await Folio.findById(folioId);
  if (!folio) throw new NotFoundError('Folio not found');
  ensureBranchAccess(req, folio.branch);

  const charge = await Charge.findOne({ _id: chargeId, folio: folio._id });
  if (!charge) throw new NotFoundError('Charge not found on this folio');
  if (charge.voided) throw new ConflictError('Charge is already voided');

  const [branch, settingsRes] = await Promise.all([
    Branch.findById(folio.branch).select('timezone').lean(),
    getEffectiveSettings(folio.branch),
  ]);

  await assertBusinessDayOpen(
    req,
    folio.branch,
    charge.serviceDate || charge.createdAt,
    branch?.timezone || 'UTC',
    {
      overrideClosedDay: payload.overrideClosedDay,
      overrideReason: payload.overrideReason,
    }
  );

  const thresholdMinor = settingsRes.resolved?.['finance.managerApprovalThresholdMinor'] ?? 10000;
  const requiresOverride = Math.abs(charge.totalMinor) > thresholdMinor;
  if (requiresOverride && !req.user.permissions?.includes('billing.override')) {
    throw new ForbiddenError(
      `Voiding a charge above ${formatMoney(thresholdMinor, folio.currency)} requires manager approval (billing.override)`
    );
  }

  const before = { totalMinor: charge.totalMinor, voided: false };
  charge.voided = true;
  charge.voidReason = payload.reason.trim();
  charge.voidedBy = req.user.id;
  charge.voidedAt = new Date();
  if (requiresOverride) {
    charge.managerApprovedBy = req.user.id;
  }
  await charge.save();

  const updatedFolio = await recalculateFolioTotals(folio);

  await audit(
    req,
    'folio.charge_void',
    'Charge',
    before,
    {
      folioNumber: folio.folioNumber,
      voided: true,
      reason: charge.voidReason,
      amountMinor: charge.totalMinor,
      managerApproved: requiresOverride,
    },
    String(charge._id)
  );
  emitToBranch(folio.branch, 'reservation:updated', {
    branchId: String(folio.branch),
    bookingId: String(folio.booking),
    action: 'folio_updated',
  });

  return { charge: charge.toObject(), folio: updatedFolio.toObject() };
}

export async function adjustFolioCharge(req, folioId, chargeId, payload) {
  const folio = await Folio.findById(folioId);
  if (!folio) throw new NotFoundError('Folio not found');
  ensureBranchAccess(req, folio.branch);

  const charge = await Charge.findOne({ _id: chargeId, folio: folio._id });
  if (!charge) throw new NotFoundError('Charge not found on this folio');
  if (charge.voided) throw new ConflictError('Cannot adjust a voided charge');

  const [branch, settingsRes] = await Promise.all([
    Branch.findById(folio.branch).select('timezone').lean(),
    getEffectiveSettings(folio.branch),
  ]);

  await assertBusinessDayOpen(
    req,
    folio.branch,
    charge.serviceDate || charge.createdAt,
    branch?.timezone || 'UTC',
    {
      overrideClosedDay: payload.overrideClosedDay,
      overrideReason: payload.overrideReason,
    }
  );

  const previousTotal = charge.totalMinor;
  const deltaMinor = payload.newTotalMinor - previousTotal;
  if (deltaMinor === 0) {
    throw new ValidationError('New adjusted amount must differ from current charge total');
  }

  const thresholdMinor = settingsRes.resolved?.['finance.managerApprovalThresholdMinor'] ?? 10000;
  const requiresOverride = Math.abs(deltaMinor) > thresholdMinor;
  if (requiresOverride && !req.user.permissions?.includes('billing.override')) {
    throw new ForbiddenError(
      `Adjusting by more than ${formatMoney(thresholdMinor, folio.currency)} requires manager approval (billing.override)`
    );
  }

  charge.adjustmentHistory.push({
    deltaMinor,
    previousTotalMinor: previousTotal,
    newTotalMinor: payload.newTotalMinor,
    reason: payload.reason.trim(),
    adjustedBy: req.user.id,
    approvedBy: requiresOverride ? req.user.id : null,
    adjustedAt: new Date(),
  });

  charge.totalMinor = payload.newTotalMinor;
  if (charge.quantity === 1) {
    charge.unitPriceMinor =
      payload.newTotalMinor - (charge.exclusiveTaxMinor || charge.taxMinor || 0);
  }
  if (requiresOverride) {
    charge.managerApprovedBy = req.user.id;
  }
  await charge.save();

  const updatedFolio = await recalculateFolioTotals(folio);

  await audit(
    req,
    'folio.charge_adjust',
    'Charge',
    { totalMinor: previousTotal },
    {
      folioNumber: folio.folioNumber,
      totalMinor: charge.totalMinor,
      deltaMinor,
      reason: payload.reason.trim(),
      managerApproved: requiresOverride,
    },
    String(charge._id)
  );
  emitToBranch(folio.branch, 'reservation:updated', {
    branchId: String(folio.branch),
    bookingId: String(folio.booking),
    action: 'folio_updated',
  });

  return { charge: charge.toObject(), folio: updatedFolio.toObject() };
}

export async function configureFolioSplits(req, folioId, payload) {
  const folio = await Folio.findById(folioId);
  if (!folio) throw new NotFoundError('Folio not found');
  ensureBranchAccess(req, folio.branch);

  const normalized = [];
  const seen = new Set();
  for (let i = 0; i < payload.splitAccounts.length; i += 1) {
    const item = payload.splitAccounts[i];
    const splitId = (item.splitId || `PAYER-${i + 1}`).trim();
    if (seen.has(splitId)) {
      throw new ValidationError(`Duplicate split identifier "${splitId}"`);
    }
    seen.add(splitId);

    let corpId = null;
    let companyCode = item.companyCode ? item.companyCode.trim().toUpperCase() : '';
    if (companyCode) {
      const corp = await CorporateRate.findOne({
        branch: folio.branch,
        companyCode,
        isActive: true,
      })
        .select('_id companyCode')
        .lean();
      if (!corp) {
        throw new ValidationError(`Corporate account "${companyCode}" not found for this branch`);
      }
      corpId = corp._id;
      companyCode = corp.companyCode;
    }

    normalized.push({
      splitId,
      payerName: item.payerName.trim(),
      payerEmail: (item.payerEmail || '').trim().toLowerCase(),
      payerType: item.payerType || 'Guest',
      corporateAccount: corpId,
      companyCode,
      sharePercent: item.sharePercent ?? 0,
      fixedAmountMinor: item.fixedAmountMinor ?? 0,
    });
  }

  folio.splitAccounts = normalized;
  await folio.save();

  const [charges, payments] = await Promise.all([
    Charge.find({ folio: folio._id }).lean(),
    Payment.find({ folio: folio._id }).lean(),
  ]);

  if (payload.assignments?.length) {
    for (const a of payload.assignments) {
      if (!seen.has(a.splitId)) {
        throw new ValidationError(`Split account "${a.splitId}" does not exist`);
      }
      const acc = normalized.find((n) => n.splitId === a.splitId);
      await Charge.updateMany(
        { _id: { $in: a.chargeIds }, folio: folio._id, voided: { $ne: true } },
        { $set: { splitId: a.splitId, payerName: acc?.payerName || '' } }
      );
    }
  }

  const freshCharges = payload.assignments?.length
    ? await Charge.find({ folio: folio._id }).lean()
    : charges;

  await audit(
    req,
    'folio.split_configure',
    'Folio',
    null,
    { folioNumber: folio.folioNumber, splitCount: normalized.length },
    String(folio._id)
  );

  return {
    folio: folio.toObject(),
    splitSummary: computeSplitBillingSummary(folio, freshCharges, payments),
  };
}

export async function transferFolioCharges(req, sourceFolioId, payload) {
  if (String(sourceFolioId) === String(payload.targetFolioId)) {
    throw new ValidationError('Source and target folios must be different');
  }

  const [sourceFolio, targetFolio] = await Promise.all([
    Folio.findById(sourceFolioId),
    Folio.findById(payload.targetFolioId),
  ]);
  if (!sourceFolio) throw new NotFoundError('Source folio not found');
  if (!targetFolio) throw new NotFoundError('Target folio not found');

  ensureBranchAccess(req, sourceFolio.branch);
  if (String(sourceFolio.branch) !== String(targetFolio.branch)) {
    throw new ForbiddenError('Cannot transfer charges across different hotel branches');
  }
  if (targetFolio.status === 'Closed' && !payload.overrideClosedDay) {
    throw new ConflictError('Target folio is already closed');
  }

  const branch = await Branch.findById(sourceFolio.branch).select('timezone').lean();
  await assertBusinessDayOpen(req, sourceFolio.branch, new Date(), branch?.timezone || 'UTC', {
    overrideClosedDay: payload.overrideClosedDay,
    overrideReason: payload.overrideReason,
  });

  let updatedSource;
  let updatedTarget;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const movable = await Charge.find({
        _id: { $in: payload.chargeIds },
        folio: sourceFolio._id,
        voided: { $ne: true },
      }).session(session);

      if (movable.length === 0) {
        throw new NotFoundError('No active matching charges found to transfer');
      }

      for (const ch of movable) {
        ch.transferredFromFolio = sourceFolio._id;
        ch.folio = targetFolio._id;
        ch.splitId = '';
        ch.payerName = '';
        ch.description = `${ch.description} [Transferred from ${sourceFolio.folioNumber}]`;
        await ch.save({ session });
      }

      updatedSource = await recalculateFolioTotals(sourceFolio._id, session);
      updatedTarget = await recalculateFolioTotals(targetFolio._id, session);
    });
  } finally {
    await session.endSession();
  }

  await audit(
    req,
    'folio.charges_transfer',
    'Folio',
    { folio: sourceFolio.folioNumber },
    {
      targetFolio: targetFolio.folioNumber,
      chargeCount: payload.chargeIds.length,
      reason: payload.reason.trim(),
    },
    String(sourceFolio._id)
  );

  return {
    sourceFolio: updatedSource.toObject(),
    targetFolio: updatedTarget.toObject(),
  };
}

export async function captureFolioPreauth(req, folioId, { intentId, amountMinor, notes = '' }) {
  const folio = await Folio.findById(folioId);
  if (!folio) throw new NotFoundError('Folio not found');
  ensureBranchAccess(req, folio.branch);

  const intent = await PaymentIntent.findById(intentId);
  if (!intent) throw new NotFoundError('Pre-authorisation intent not found');
  if (String(intent.branch) !== String(folio.branch)) {
    throw new ForbiddenError('Payment intent belongs to another branch');
  }
  if (!intent.isPreauth && intent.purpose !== 'preauth') {
    throw new ValidationError('Referenced payment intent is not a card pre-authorisation');
  }
  if (intent.status !== 'Succeeded') {
    throw new ConflictError(`Pre-authorisation is in ${intent.status} status`);
  }

  const existingCaptured = folio.preauthCapturedMinor || 0;
  const availablePreauth = Math.max(0, intent.amountMinor - existingCaptured);
  const captureAmount = amountMinor || Math.min(availablePreauth, Math.max(0, folio.balanceMinor));

  if (captureAmount < 1 || captureAmount > availablePreauth) {
    throw new BadRequestError(
      `Pre-authorisation remaining balance is ${formatMoney(availablePreauth, folio.currency)}`
    );
  }

  const branch = await Branch.findById(folio.branch).select('timezone').lean();
  const businessDate = toBranchCalendarDay(new Date(), branch?.timezone || 'UTC');
  const yr = shortYear(new Date());
  const receiptNumber = await nextSequence('RCP', { padLength: 6, year: yr });

  const payment = await Payment.create({
    folio: folio._id,
    branch: folio.branch,
    amountMinor: captureAmount,
    method: 'Card',
    status: 'Succeeded',
    providerRef: `${intent.intentNumber}-CAP`,
    receiptNumber,
    paymentIntent: intent._id,
    last4: intent.cardSummary?.last4 || '',
    businessDate,
    receivedBy: req.user.id,
    notes: notes.trim() || `Captured from pre-authorisation ${intent.intentNumber}`,
  });

  folio.preauthCapturedMinor = existingCaptured + captureAmount;
  const updatedFolio = await recalculateFolioTotals(folio);

  await Booking.updateOne({ _id: folio.booking }, { $inc: { paidAmountMinor: captureAmount } });

  await audit(
    req,
    'folio.preauth_capture',
    'Folio',
    null,
    {
      folioNumber: folio.folioNumber,
      intentNumber: intent.intentNumber,
      captureAmount,
      receiptNumber,
    },
    String(folio._id)
  );

  return { payment: payment.toObject(), folio: updatedFolio.toObject() };
}

export async function createFolioCardIntent(
  req,
  folioId,
  { amountMinor = null, splitId = '', idempotencyKey }
) {
  const folio = await Folio.findById(folioId);
  if (!folio) throw new NotFoundError('Folio not found');
  ensureBranchAccess(req, folio.branch);

  if (folio.status === 'Closed') {
    throw new ConflictError('Cannot collect card payment on a closed folio');
  }

  const [branch, freshFolio] = await Promise.all([
    Branch.findById(folio.branch).select('timezone currency').lean(),
    recalculateFolioTotals(folio),
  ]);

  await assertBusinessDayOpen(req, folio.branch, new Date(), branch?.timezone || 'UTC');

  if ((freshFolio.balanceMinor || 0) < 1) {
    throw new BadRequestError('Folio has no remaining balance due');
  }

  const effectiveKey = idempotencyKey || req.headers?.['idempotency-key'] || undefined;
  if (effectiveKey) {
    const existing = await PaymentIntent.findOne({ idempotencyKey: String(effectiveKey) }).lean();
    if (existing) {
      return { intent: existing, idempotentReplay: true };
    }
  }

  const requestedAmount = amountMinor ?? freshFolio.balanceMinor;
  if (requestedAmount < 1 || requestedAmount > freshFolio.balanceMinor) {
    throw new BadRequestError(
      `Card payment amount must be between 1 and ${freshFolio.balanceMinor} minor units`
    );
  }

  const provider = getPaymentProvider();
  await provider.createIntent({
    amountMinor: requestedAmount,
    currency: freshFolio.currency || branch?.currency || 'USD',
  });

  const yr = shortYear(new Date());
  const intentNumber = await nextSequence('PI', { padLength: 6, year: yr });

  const intent = await PaymentIntent.create({
    intentNumber,
    branch: freshFolio.branch,
    booking: freshFolio.booking,
    folio: freshFolio._id,
    guest: freshFolio.guest,
    amountMinor: requestedAmount,
    currency: freshFolio.currency || branch?.currency || 'USD',
    provider: provider.name,
    purpose: 'folio',
    isPreauth: false,
    method: 'Card',
    status: 'RequiresPaymentMethod',
    ...(effectiveKey ? { idempotencyKey: String(effectiveKey) } : {}),
    createdBy: req.user.id,
  });

  await audit(
    req,
    'folio.card_intent_create',
    'PaymentIntent',
    null,
    {
      folioNumber: freshFolio.folioNumber,
      intentNumber: intent.intentNumber,
      amountMinor: requestedAmount,
      splitId,
    },
    String(intent._id)
  );

  return { intent: intent.toObject(), idempotentReplay: false };
}

export async function recordStaffFolioPayment(req, folioId, payload) {
  const folio = await Folio.findById(folioId);
  if (!folio) throw new NotFoundError('Folio not found');
  ensureBranchAccess(req, folio.branch);

  if (folio.status === 'Closed' && !payload.overrideClosedDay) {
    throw new ConflictError('Cannot post payments to a closed folio without manager override');
  }

  const branch = await Branch.findById(folio.branch).select('timezone currency').lean();
  const businessDate = await assertBusinessDayOpen(
    req,
    folio.branch,
    payload.businessDate || new Date(),
    branch?.timezone || 'UTC',
    {
      overrideClosedDay: payload.overrideClosedDay,
      overrideReason: payload.overrideReason,
    }
  );

  if (payload.method === 'BankTransfer' && !payload.referenceNumber?.trim()) {
    throw new ValidationError('Bank transfer requires a bank reference number');
  }

  let corporateRateDoc = null;
  if (payload.method === 'CorporateAccount') {
    const code = payload.companyCode?.trim().toUpperCase();
    if (!code) {
      throw new ValidationError(
        'Corporate account companyCode is required for city ledger billing'
      );
    }
    corporateRateDoc = await CorporateRate.findOne({
      branch: folio.branch,
      companyCode: code,
      isActive: true,
    }).lean();
    if (!corporateRateDoc) {
      throw new NotFoundError(`Active corporate account "${code}" not found in this branch`);
    }
  }

  if (payload.splitId) {
    const validSplit = (folio.splitAccounts || []).some((s) => s.splitId === payload.splitId);
    if (!validSplit) {
      throw new ValidationError(`Split account "${payload.splitId}" is not configured on folio`);
    }
  }

  const yr = shortYear(new Date());
  const payRef = await nextSequence('PAY', { padLength: 6, year: yr });
  const isPendingBank = payload.method === 'BankTransfer' && !payload.markReceivedImmediately;
  const receiptNumber = isPendingBank ? '' : await nextSequence('RCP', { padLength: 6, year: yr });

  if (payload.markReceivedImmediately && !req.user.permissions?.includes('billing.refund')) {
    throw new ForbiddenError('Only Accountants or Managers may mark bank transfers as received');
  }

  const payment = await Payment.create({
    folio: folio._id,
    branch: folio.branch,
    amountMinor: payload.amountMinor,
    method: payload.method,
    status: isPendingBank ? 'Pending' : 'Succeeded',
    providerRef: payRef,
    receiptNumber,
    referenceNumber: payload.referenceNumber?.trim() || '',
    bankTransferStatus:
      payload.method === 'BankTransfer'
        ? isPendingBank
          ? 'PendingReceipt'
          : 'Received'
        : 'NotApplicable',
    markedReceivedBy: payload.method === 'BankTransfer' && !isPendingBank ? req.user.id : null,
    markedReceivedAt: payload.method === 'BankTransfer' && !isPendingBank ? new Date() : null,
    splitId: payload.splitId || '',
    corporateRate: corporateRateDoc?._id || null,
    businessDate,
    receivedBy: req.user.id,
    notes:
      payload.notes?.trim() ||
      (isPendingBank
        ? `Bank transfer pending receipt (${payload.referenceNumber.trim()})`
        : corporateRateDoc
          ? `Charged to Corporate Account ${corporateRateDoc.companyCode}`
          : `${payload.method} payment received`),
  });

  if (corporateRateDoc) {
    folio.corporateAccount = corporateRateDoc._id;
    folio.companyCode = corporateRateDoc.companyCode;
    folio.cityLedgerStatus = 'Open';
    folio.cityLedgerPostedAt = folio.cityLedgerPostedAt || new Date();
    folio.cityLedgerDueAt =
      folio.cityLedgerDueAt || new Date(Date.now() + AR_DUE_DAYS * 86_400_000);
  }

  const updatedFolio = await recalculateFolioTotals(folio);

  if (!isPendingBank) {
    await Booking.updateOne(
      { _id: folio.booking },
      { $inc: { paidAmountMinor: payload.amountMinor } }
    );
  }

  await audit(
    req,
    'folio.payment_record',
    'Payment',
    null,
    {
      folioNumber: folio.folioNumber,
      payRef,
      receiptNumber,
      method: payload.method,
      status: payment.status,
      amountMinor: payload.amountMinor,
      companyCode: corporateRateDoc?.companyCode || '',
    },
    String(payment._id)
  );
  emitToBranch(folio.branch, 'reservation:updated', {
    branchId: String(folio.branch),
    bookingId: String(folio.booking),
    action: 'folio_updated',
  });

  return { payment: payment.toObject(), folio: updatedFolio.toObject() };
}

export async function markBankTransferReceived(req, paymentId, payload = {}) {
  const payment = await Payment.findById(paymentId);
  if (!payment) throw new NotFoundError('Payment record not found');
  ensureBranchAccess(req, payment.branch);

  if (payment.method !== 'BankTransfer') {
    throw new ValidationError('Only bank transfer payments can be marked received');
  }
  if (payment.bankTransferStatus === 'Received' && payment.status === 'Succeeded') {
    throw new ConflictError('Bank transfer has already been marked received');
  }

  const yr = shortYear(new Date());
  const receiptNumber =
    payment.receiptNumber || (await nextSequence('RCP', { padLength: 6, year: yr }));

  payment.status = 'Succeeded';
  payment.bankTransferStatus = 'Received';
  payment.markedReceivedBy = req.user.id;
  payment.markedReceivedAt = new Date();
  payment.receiptNumber = receiptNumber;
  if (payload.referenceNumber?.trim()) {
    payment.referenceNumber = payload.referenceNumber.trim();
  }
  if (payload.notes?.trim()) {
    payment.notes = payload.notes.trim();
  }
  await payment.save();

  const updatedFolio = await recalculateFolioTotals(payment.folio);
  await Booking.updateOne(
    { _id: updatedFolio.booking },
    { $inc: { paidAmountMinor: payment.amountMinor } }
  );

  await audit(
    req,
    'payment.bank_transfer_received',
    'Payment',
    { status: 'Pending', bankTransferStatus: 'PendingReceipt' },
    {
      status: 'Succeeded',
      bankTransferStatus: 'Received',
      receiptNumber,
      referenceNumber: payment.referenceNumber,
    },
    String(payment._id)
  );

  return { payment: payment.toObject(), folio: updatedFolio.toObject() };
}

async function executeApprovedRefund({ req, refund, originalPayment, branch }) {
  if (originalPayment.method === 'Card' && originalPayment.paymentIntent) {
    const intent = await PaymentIntent.findById(originalPayment.paymentIntent);
    if (intent && ['Succeeded', 'PartiallyRefunded'].includes(intent.status)) {
      const provider = getPaymentProvider(intent.provider);
      const provRes = await provider.refundIntent({ amountMinor: refund.amountMinor });
      intent.refundedMinor = (intent.refundedMinor || 0) + refund.amountMinor;
      intent.status = intent.refundedMinor >= intent.amountMinor ? 'Refunded' : 'PartiallyRefunded';
      intent.refunds.push({
        refundRef: provRes.refundRef,
        amountMinor: refund.amountMinor,
        reason: refund.reason,
        refundedBy: req.user.id,
        refundedAt: new Date(),
      });
      await intent.save();
    }
  }

  const yr = shortYear(new Date());
  const refundPayRef = await nextSequence('RFD', { padLength: 6, year: yr });
  const receiptNumber = await nextSequence('RCP', { padLength: 6, year: yr });
  const businessDate = toBranchCalendarDay(new Date(), branch?.timezone || 'UTC');

  const refundPayment = await Payment.create({
    folio: originalPayment.folio,
    branch: originalPayment.branch,
    amountMinor: -refund.amountMinor,
    method: originalPayment.method,
    status: 'Succeeded',
    providerRef: refundPayRef,
    receiptNumber,
    paymentIntent: originalPayment.paymentIntent || null,
    last4: originalPayment.last4 || '',
    isRefund: true,
    refundOfPayment: originalPayment._id,
    businessDate,
    receivedBy: req.user.id,
    notes: `Refund (${refund.refundNumber || refundPayRef}): ${refund.reason}`,
  });

  originalPayment.refundedMinor = (originalPayment.refundedMinor || 0) + refund.amountMinor;
  originalPayment.status =
    originalPayment.refundedMinor >= originalPayment.amountMinor
      ? 'Refunded'
      : 'Partially Refunded';
  await originalPayment.save();

  refund.status = 'Succeeded';
  refund.approvedBy = req.user.id;
  refund.approvedAt = new Date();
  refund.providerRef = refundPayRef;
  refund.refundPayment = refundPayment._id;
  await refund.save();

  const updatedFolio = await recalculateFolioTotals(originalPayment.folio);
  await Booking.updateOne(
    { _id: updatedFolio.booking },
    { $inc: { paidAmountMinor: -refund.amountMinor } }
  );

  await emitDomainEvent(DOMAIN_EVENTS.REFUND_APPROVED, {
    branchId: String(originalPayment.branch),
    folioId: String(originalPayment.folio),
    refundId: String(refund._id),
    amountMinor: refund.amountMinor,
    method: originalPayment.method,
  });

  return { refund, refundPayment, folio: updatedFolio };
}

export async function requestOrIssueRefund(req, folioId, payload) {
  const folio = await Folio.findById(folioId);
  if (!folio) throw new NotFoundError('Folio not found');
  ensureBranchAccess(req, folio.branch);

  const originalPayment = await Payment.findOne({
    _id: payload.paymentId,
    folio: folio._id,
  });
  if (!originalPayment) throw new NotFoundError('Original payment not found on this folio');
  if (originalPayment.isRefund || originalPayment.amountMinor <= 0) {
    throw new ValidationError('Cannot refund a refund transaction');
  }
  if (!['Succeeded', 'Partially Refunded'].includes(originalPayment.status)) {
    throw new ConflictError(`Cannot refund a payment in ${originalPayment.status} status`);
  }
  if (originalPayment.method === 'LoyaltyPoints') {
    throw new ValidationError('Loyalty point redemptions are refunded through loyalty adjustments');
  }

  const [branch, settingsRes, pendingRefunds] = await Promise.all([
    Branch.findById(folio.branch).select('timezone').lean(),
    getEffectiveSettings(folio.branch),
    Refund.find({ payment: originalPayment._id, status: 'Pending' }).select('amountMinor').lean(),
  ]);

  await assertBusinessDayOpen(req, folio.branch, new Date(), branch?.timezone || 'UTC', {
    overrideClosedDay: payload.overrideClosedDay,
    overrideReason: payload.overrideReason,
  });

  const pendingTotal = pendingRefunds.reduce((s, r) => s + (r.amountMinor || 0), 0);
  const availableToRefund =
    originalPayment.amountMinor - (originalPayment.refundedMinor || 0) - pendingTotal;

  if (payload.amountMinor > availableToRefund) {
    throw new BadRequestError(
      `Refund exceeds remaining refundable ceiling (${formatMoney(Math.max(0, availableToRefund), folio.currency)})`
    );
  }

  const thresholdMinor = settingsRes.resolved?.['finance.managerApprovalThresholdMinor'] ?? 10000;
  const isAboveThreshold = payload.amountMinor > thresholdMinor;
  const hasRefundPerm = Boolean(req.user.permissions?.includes('billing.refund'));
  const hasOverridePerm = Boolean(req.user.permissions?.includes('billing.override'));

  const canProcessImmediately =
    !payload.submitForApproval && hasRefundPerm && (!isAboveThreshold || hasOverridePerm);

  const yr = shortYear(new Date());
  const refundNumber = await nextSequence('RFN', { padLength: 6, year: yr });

  const refundDoc = await Refund.create({
    refundNumber,
    payment: originalPayment._id,
    folio: folio._id,
    branch: folio.branch,
    amountMinor: payload.amountMinor,
    reason: payload.reason.trim(),
    requestedBy: req.user.id,
    requestedAt: new Date(),
    isAboveThreshold,
    status: 'Pending',
  });

  if (!canProcessImmediately) {
    await audit(
      req,
      'refund.request',
      'Refund',
      null,
      {
        refundNumber,
        folioNumber: folio.folioNumber,
        amountMinor: payload.amountMinor,
        isAboveThreshold,
        reason: payload.reason.trim(),
      },
      String(refundDoc._id)
    );
    await emitDomainEvent(DOMAIN_EVENTS.REFUND_REQUESTED, {
      branchId: String(folio.branch),
      refundId: String(refundDoc._id),
      refundNumber,
      folioNumber: folio.folioNumber,
      amountMinor: payload.amountMinor,
      reason: payload.reason.trim(),
    });
    return {
      refund: refundDoc.toObject(),
      queuedForApproval: true,
      folio: folio.toObject(),
    };
  }

  const processed = await executeApprovedRefund({
    req,
    refund: refundDoc,
    originalPayment,
    branch,
  });

  await audit(
    req,
    'refund.issue',
    'Refund',
    null,
    {
      refundNumber,
      folioNumber: folio.folioNumber,
      amountMinor: payload.amountMinor,
      isAboveThreshold,
      reason: payload.reason.trim(),
    },
    String(refundDoc._id)
  );

  return {
    refund: processed.refund.toObject(),
    refundPayment: processed.refundPayment.toObject(),
    queuedForApproval: false,
    folio: processed.folio.toObject(),
  };
}

export async function listRefunds(req, query = {}) {
  const branch = await resolveStaffBranch(req, query.branchId);
  const { page, limit, skip } = buildListQuery(query);
  const filter = { branch: branch._id };
  if (query.status && ['Pending', 'Succeeded', 'Rejected', 'Failed'].includes(query.status)) {
    filter.status = query.status;
  }

  const [items, total] = await Promise.all([
    Refund.find(filter)
      .populate({
        path: 'folio',
        select: 'folioNumber currency guest booking',
        populate: [
          { path: 'guest', select: 'firstName lastName email' },
          { path: 'booking', select: 'reference' },
        ],
      })
      .populate('payment', 'method providerRef amountMinor last4')
      .populate('requestedBy', 'firstName lastName')
      .populate('approvedBy', 'firstName lastName')
      .populate('rejectedBy', 'firstName lastName')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Refund.countDocuments(filter),
  ]);

  return { items, page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

export async function decideRefund(req, refundId, payload) {
  const refund = await Refund.findById(refundId);
  if (!refund) throw new NotFoundError('Refund request not found');
  ensureBranchAccess(req, refund.branch);

  if (refund.status !== 'Pending') {
    throw new ConflictError(`Refund request is already ${refund.status}`);
  }

  if (payload.decision === 'Rejected') {
    refund.status = 'Rejected';
    refund.rejectedBy = req.user.id;
    refund.rejectedAt = new Date();
    refund.rejectionReason = (payload.notes || payload.reason || 'Declined by reviewer').trim();
    await refund.save();

    await audit(
      req,
      'refund.reject',
      'Refund',
      { status: 'Pending' },
      { status: 'Rejected', reason: refund.rejectionReason },
      String(refund._id)
    );
    return { refund: refund.toObject() };
  }

  if (refund.isAboveThreshold && !req.user.permissions?.includes('billing.override')) {
    throw new ForbiddenError(
      'Manager permission (billing.override) is required to approve high-value refunds above threshold'
    );
  }

  const [originalPayment, branch] = await Promise.all([
    Payment.findById(refund.payment),
    Branch.findById(refund.branch).select('timezone').lean(),
  ]);
  if (!originalPayment) throw new NotFoundError('Original payment not found');

  const available = originalPayment.amountMinor - (originalPayment.refundedMinor || 0);
  if (refund.amountMinor > available) {
    throw new BadRequestError('Refund exceeds remaining refundable balance on original payment');
  }

  const processed = await executeApprovedRefund({
    req,
    refund,
    originalPayment,
    branch,
  });

  await audit(
    req,
    'refund.approve',
    'Refund',
    { status: 'Pending' },
    { status: 'Succeeded', amountMinor: refund.amountMinor, reason: refund.reason },
    String(refund._id)
  );

  return {
    refund: processed.refund.toObject(),
    refundPayment: processed.refundPayment.toObject(),
    folio: processed.folio.toObject(),
  };
}

export async function getCashUpPreview(req, query = {}) {
  const branch = await resolveStaffBranch(req, query.branchId);
  const tz = branch.timezone || 'UTC';
  const businessDate = toBranchCalendarDay(query.businessDate || new Date(), tz);
  const nextDay = new Date(businessDate.getTime() + 86_400_000);

  const payments = await Payment.find({
    branch: branch._id,
    status: { $in: ['Succeeded', 'Partially Refunded', 'Refunded'] },
    $or: [
      { businessDate },
      { businessDate: null, createdAt: { $gte: businessDate, $lt: nextDay } },
    ],
  })
    .select('method amountMinor isRefund')
    .lean();

  const methods = ['Cash', 'Card', 'BankTransfer', 'CorporateAccount'];
  const expectedByMethod = {};
  for (const m of methods) {
    expectedByMethod[m] = payments
      .filter((p) => p.method === m)
      .reduce((s, p) => s + (p.amountMinor || 0), 0);
  }

  return {
    branch: { _id: branch._id, name: branch.name, code: branch.code, currency: branch.currency },
    businessDate: businessDate.toISOString().slice(0, 10),
    expectedByMethod,
    paymentCount: payments.length,
  };
}

export async function submitCashUp(req, payload) {
  const preview = await getCashUpPreview(req, {
    branchId: payload.branchId,
    businessDate: payload.businessDate,
  });

  const methods = ['Cash', 'Card', 'BankTransfer', 'CorporateAccount'];
  const byMethod = {};
  let totalExpectedMinor = 0;
  let totalCountedMinor = 0;

  for (const m of methods) {
    const exp = preview.expectedByMethod[m] || 0;
    const cnt =
      payload.byMethod?.[m]?.countedMinor ??
      (m === 'Cash' && payload.countedCashMinor !== undefined ? payload.countedCashMinor : exp);
    byMethod[m] = {
      expectedMinor: exp,
      countedMinor: cnt,
      varianceMinor: cnt - exp,
    };
    totalExpectedMinor += exp;
    totalCountedMinor += cnt;
  }

  const totalVariance = totalCountedMinor - totalExpectedMinor;
  const yr = shortYear(new Date());
  const cashUpNumber = await nextSequence('CSH', { padLength: 5, year: yr });

  const doc = await CashUp.create({
    cashUpNumber,
    branch: preview.branch._id,
    businessDate: new Date(`${preview.businessDate}T00:00:00.000Z`),
    shiftName: payload.shiftName || 'FullDay',
    staff: req.user.id,
    expectedCashMinor: byMethod.Cash.expectedMinor,
    countedCashMinor: byMethod.Cash.countedMinor,
    varianceMinor: totalVariance,
    byMethod,
    notes: payload.notes?.trim() || '',
    status: totalVariance === 0 ? 'Balanced' : 'Variance',
    reconciledAt: new Date(),
  });

  await audit(
    req,
    'billing.cashup_submit',
    'CashUp',
    null,
    {
      cashUpNumber,
      businessDate: preview.businessDate,
      totalExpectedMinor,
      totalCountedMinor,
      varianceMinor: totalVariance,
      status: doc.status,
    },
    String(doc._id)
  );
  await emitDomainEvent(DOMAIN_EVENTS.CASH_UP_RECONCILED, {
    branchId: String(preview.branch._id),
    cashUpId: String(doc._id),
    varianceMinor: totalVariance,
    status: doc.status,
  });

  return { cashUp: doc.toObject() };
}

export async function listCashUps(req, query = {}) {
  const branch = await resolveStaffBranch(req, query.branchId);
  const items = await CashUp.find({ branch: branch._id })
    .populate('staff', 'firstName lastName')
    .populate('approvedBy', 'firstName lastName')
    .sort({ reconciledAt: -1 })
    .limit(50)
    .lean();
  return { items };
}

export async function getCityLedger(req, query = {}) {
  const branch = await resolveStaffBranch(req, query.branchId);
  const now = new Date();

  const folios = await Folio.find({
    branch: branch._id,
    cityLedgerStatus: { $ne: 'None' },
  })
    .populate('corporateAccount', 'companyCode companyName contactEmail')
    .populate('booking', 'reference checkIn checkOut status')
    .populate('guest', 'firstName lastName')
    .sort({ cityLedgerPostedAt: 1 })
    .lean();

  const folioIds = folios.map((f) => f._id);
  const corpPayments = folioIds.length
    ? await Payment.find({
        folio: { $in: folioIds },
        method: 'CorporateAccount',
        status: 'Succeeded',
      })
        .select('folio amountMinor createdAt')
        .lean()
    : [];

  const buckets = {
    current_0_30: 0,
    days_31_60: 0,
    days_61_90: 0,
    days_90_plus: 0,
  };

  const accounts = folios.map((f) => {
    const corpTransferredMinor = corpPayments
      .filter((p) => String(p.folio) === String(f._id))
      .reduce((s, p) => s + (p.amountMinor || 0), 0);

    const outstandingMinor =
      f.cityLedgerStatus === 'Settled'
        ? 0
        : Math.max(0, corpTransferredMinor + Math.max(0, f.balanceMinor));

    const postedAt = f.cityLedgerPostedAt || f.createdAt;
    const ageDays = Math.max(
      0,
      Math.floor((now.getTime() - new Date(postedAt).getTime()) / 86_400_000)
    );

    let agingBucket = '0-30 days';
    if (ageDays > 90) {
      agingBucket = '90+ days';
      buckets.days_90_plus += outstandingMinor;
    } else if (ageDays > 60) {
      agingBucket = '61-90 days';
      buckets.days_61_90 += outstandingMinor;
    } else if (ageDays > 30) {
      agingBucket = '31-60 days';
      buckets.days_31_60 += outstandingMinor;
    } else {
      buckets.current_0_30 += outstandingMinor;
    }

    return {
      ...f,
      corpTransferredMinor,
      outstandingMinor,
      ageDays,
      agingBucket,
    };
  });

  return {
    branch: { _id: branch._id, name: branch.name, code: branch.code, currency: branch.currency },
    accounts,
    agingBuckets: buckets,
    totalReceivableMinor: Object.values(buckets).reduce((s, v) => s + v, 0),
  };
}

export async function settleCityLedgerFolio(req, folioId, payload) {
  const folio = await Folio.findById(folioId);
  if (!folio) throw new NotFoundError('Folio not found');
  ensureBranchAccess(req, folio.branch);
  if (folio.cityLedgerStatus === 'None') {
    throw new ValidationError('This folio has no City Ledger corporate balance');
  }

  folio.cityLedgerStatus = payload.partial ? 'PartiallyPaid' : 'Settled';
  await folio.save();

  await audit(
    req,
    'billing.city_ledger_settle',
    'Folio',
    { cityLedgerStatus: 'Open' },
    {
      folioNumber: folio.folioNumber,
      companyCode: folio.companyCode,
      cityLedgerStatus: folio.cityLedgerStatus,
      referenceNumber: payload.referenceNumber || '',
    },
    String(folio._id)
  );

  return { folio: folio.toObject() };
}

export async function getFinanceDashboard(req, query = {}) {
  const branch = await resolveStaffBranch(req, query.branchId);
  const tz = branch.timezone || 'UTC';
  const days = Math.min(90, Math.max(7, Number.parseInt(query.days, 10) || 14));
  const today = toBranchCalendarDay(new Date(), tz);
  const startDay = new Date(today.getTime() - (days - 1) * 86_400_000);

  const [
    folios,
    recentCharges,
    recentPayments,
    pendingRefundsCount,
    pendingTransfersCount,
    cityLedger,
  ] = await Promise.all([
    Folio.find({ branch: branch._id })
      .select('balanceMinor chargesTotalMinor paymentsTotalMinor status flaggedUnpaid')
      .lean(),
    Charge.find({
      branch: branch._id,
      voided: { $ne: true },
      serviceDate: { $gte: startDay },
    })
      .select('category totalMinor serviceDate createdAt')
      .lean(),
    Payment.find({
      branch: branch._id,
      status: { $in: ['Succeeded', 'Partially Refunded', 'Refunded'] },
      createdAt: { $gte: startDay },
    })
      .select('method amountMinor isRefund createdAt businessDate')
      .lean(),
    Refund.countDocuments({ branch: branch._id, status: 'Pending' }),
    Payment.countDocuments({
      branch: branch._id,
      method: 'BankTransfer',
      bankTransferStatus: 'PendingReceipt',
    }),
    getCityLedger(req, { branchId: String(branch._id) }),
  ]);

  const grossRevenueMinor = folios.reduce((s, f) => s + (f.chargesTotalMinor || 0), 0);
  const collectedNetMinor = folios.reduce((s, f) => s + (f.paymentsTotalMinor || 0), 0);
  const openReceivablesMinor = folios
    .filter((f) => (f.balanceMinor || 0) > 0)
    .reduce((s, f) => s + f.balanceMinor, 0);
  const flaggedUnpaidCount = folios.filter(
    (f) => f.flaggedUnpaid && (f.balanceMinor || 0) > 0
  ).length;

  const refundsTotalMinor = recentPayments
    .filter((p) => p.isRefund || (p.amountMinor || 0) < 0)
    .reduce((s, p) => s + Math.abs(p.amountMinor || 0), 0);

  const mixMap = new Map();
  for (const p of recentPayments) {
    if (p.isRefund || (p.amountMinor || 0) <= 0) continue;
    mixMap.set(p.method, (mixMap.get(p.method) || 0) + p.amountMinor);
  }
  const paymentMix = [...mixMap.entries()].map(([name, valueMinor]) => ({
    name,
    valueMinor,
    value: Number((valueMinor / 100).toFixed(2)),
  }));

  const catMap = new Map();
  for (const ch of recentCharges) {
    catMap.set(ch.category, (catMap.get(ch.category) || 0) + (ch.totalMinor || 0));
  }
  const revenueByCategory = [...catMap.entries()].map(([category, amountMinor]) => ({
    category,
    amountMinor,
    amount: Number((amountMinor / 100).toFixed(2)),
  }));

  const dailyMap = new Map();
  for (let i = 0; i < days; i += 1) {
    const d = new Date(startDay.getTime() + i * 86_400_000).toISOString().slice(0, 10);
    dailyMap.set(d, { date: d.slice(5), revenueMinor: 0, collectedMinor: 0, refundMinor: 0 });
  }
  for (const ch of recentCharges) {
    const d = (ch.serviceDate || ch.createdAt).toISOString().slice(0, 10);
    if (dailyMap.has(d)) dailyMap.get(d).revenueMinor += ch.totalMinor || 0;
  }
  for (const p of recentPayments) {
    const d = (p.businessDate || p.createdAt).toISOString().slice(0, 10);
    if (!dailyMap.has(d)) continue;
    if (p.isRefund || (p.amountMinor || 0) < 0) {
      dailyMap.get(d).refundMinor += Math.abs(p.amountMinor || 0);
    } else {
      dailyMap.get(d).collectedMinor += p.amountMinor || 0;
    }
  }
  const dailyTrend = [...dailyMap.values()].map((d) => ({
    ...d,
    revenue: Number((d.revenueMinor / 100).toFixed(2)),
    collected: Number((d.collectedMinor / 100).toFixed(2)),
    refunds: Number((d.refundMinor / 100).toFixed(2)),
  }));

  return {
    branch: { _id: branch._id, name: branch.name, code: branch.code, currency: branch.currency },
    kpis: {
      grossRevenueMinor,
      collectedNetMinor,
      openReceivablesMinor,
      refundsTotalMinor,
      pendingRefundsCount,
      pendingTransfersCount,
      flaggedUnpaidCount,
      cityLedgerReceivableMinor: cityLedger.totalReceivableMinor,
    },
    paymentMix,
    revenueByCategory,
    dailyTrend,
    agingBuckets: cityLedger.agingBuckets,
  };
}
