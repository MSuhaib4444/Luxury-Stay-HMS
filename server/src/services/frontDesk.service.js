import mongoose from 'mongoose';
import {
  Booking,
  Branch,
  Charge,
  Folio,
  GuestProfile,
  HousekeepingTask,
  MaintenanceTicket,
  Payment,
  PaymentIntent,
  Room,
  ShiftHandover,
  WakeUpCall,
} from '../models/index.js';
import { DOMAIN_EVENTS, emitDomainEvent } from '../events/domainEvents.js';
import { emitToBranch } from '../sockets/index.js';
import { audit } from '../utils/audit.js';
import { countNights, getNightDates, rangesOverlap, toBranchCalendarDay } from '../utils/dates.js';
import { formatMoney } from '../utils/money.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../utils/errors.js';
import * as pricingService from './pricing.service.js';
import { getGuestLoyaltyBenefitsMap } from './loyalty.service.js';
import { getPaymentProvider } from './payments/paymentProvider.js';
import { nextSequence } from './sequence.service.js';
import { getEffectiveSettings } from './settings.service.js';
import { ensureBranchAccess } from './roomType.service.js';
import {
  ACTIVE_ALLOCATED_STATUSES,
  ensureAllocationsForNights,
  getBookingPopulated,
  releaseLinesInventory,
  reserveLinesInventory,
  shortYear,
  validateRoomsForAssignment,
  validateStayAndQuoteLines,
} from './reservation.service.js';
import { resolveStaffBranch } from './staffReservation.service.js';

const MS_PER_DAY = 86_400_000;
const READY_ROOM_STATUSES = ['Ready', 'Available'];

function getLocalClockInTz(dateInput, timeZone = 'UTC') {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(dateInput));
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hh = map.hour === '24' ? '00' : map.hour;
  return `${hh}:${map.minute}`;
}

function toMinutes(hhmm = '14:00') {
  const [h, m] = String(hhmm)
    .split(':')
    .map((n) => Number.parseInt(n, 10) || 0);
  return h * 60 + m;
}

function maskAdditionalGuest(guestInput = {}) {
  const rawId = String(guestInput.idNumber || '').trim();
  const maskedIdNumber = rawId ? GuestProfile.maskIdNumber(rawId).maskedNumber : '';
  return {
    firstName: String(guestInput.firstName || '').trim(),
    lastName: String(guestInput.lastName || '').trim(),
    idType: String(guestInput.idType || '').trim(),
    maskedIdNumber,
    relationship: String(guestInput.relationship || '').trim(),
  };
}

function buildInitialBookingCharges(booking, folioId, branchId, actorId) {
  const snap = booking.priceSnapshot || {};
  const roomNetMinor = Math.max(0, (snap.roomSubtotalMinor || 0) - (snap.discountTotalMinor || 0));
  const serviceChargeMinor = snap.serviceChargeMinor || 0;
  const taxTotalMinor = snap.taxTotalMinor || 0;
  const extrasTotalMinor = snap.extrasTotalMinor || 0;
  const grandTotalMinor = snap.grandTotalMinor || 0;

  const bookingRefId = String(booking._id);
  const charges = [];

  if (roomNetMinor > 0) {
    charges.push({
      folio: folioId,
      branch: branchId,
      category: 'Room',
      description: `Accommodation (${booking.nights} night${booking.nights === 1 ? '' : 's'} — ${booking.reference})`,
      quantity: 1,
      unitPriceMinor: roomNetMinor,
      taxMinor: 0,
      totalMinor: roomNetMinor,
      sourceType: 'booking_room',
      sourceRef: bookingRefId,
      postedBy: actorId || null,
    });
  }
  if (serviceChargeMinor > 0) {
    charges.push({
      folio: folioId,
      branch: branchId,
      category: 'ServiceCharge',
      description: 'Property service charge',
      quantity: 1,
      unitPriceMinor: serviceChargeMinor,
      taxMinor: 0,
      totalMinor: serviceChargeMinor,
      sourceType: 'booking_service_charge',
      sourceRef: bookingRefId,
      postedBy: actorId || null,
    });
  }
  if (taxTotalMinor > 0) {
    charges.push({
      folio: folioId,
      branch: branchId,
      category: 'Tax',
      description: 'Occupancy & statutory taxes',
      quantity: 1,
      unitPriceMinor: taxTotalMinor,
      taxMinor: 0,
      totalMinor: taxTotalMinor,
      sourceType: 'booking_tax',
      sourceRef: bookingRefId,
      postedBy: actorId || null,
    });
  }
  if (extrasTotalMinor > 0) {
    charges.push({
      folio: folioId,
      branch: branchId,
      category: 'Adjustment',
      description: `Booked stay extras (${(booking.extras || []).map((e) => e.name).join(', ') || 'Add-ons'})`,
      quantity: 1,
      unitPriceMinor: extrasTotalMinor,
      taxMinor: 0,
      totalMinor: extrasTotalMinor,
      sourceType: 'booking_extras',
      sourceRef: bookingRefId,
      postedBy: actorId || null,
    });
  }

  const summed = charges.reduce((s, c) => s + c.totalMinor, 0);
  const roundingDiff = grandTotalMinor - summed;
  if (roundingDiff !== 0) {
    charges.push({
      folio: folioId,
      branch: branchId,
      category: 'Adjustment',
      description: 'Quote rounding reconciliation',
      quantity: 1,
      unitPriceMinor: roundingDiff,
      taxMinor: 0,
      totalMinor: roundingDiff,
      sourceType: 'booking_rounding',
      sourceRef: bookingRefId,
      postedBy: actorId || null,
    });
  }

  return charges;
}

async function recalculateFolioTotals(folio, session = null) {
  const [charges, payments] = await Promise.all([
    Charge.find({ folio: folio._id, voided: { $ne: true } })
      .select('totalMinor')
      .session(session)
      .lean(),
    Payment.find({
      folio: folio._id,
      status: { $in: ['Succeeded', 'Partially Refunded'] },
    })
      .select('amountMinor')
      .session(session)
      .lean(),
  ]);

  const chargesTotalMinor = charges.reduce((s, c) => s + (c.totalMinor || 0), 0);
  const paymentsTotalMinor = payments.reduce((s, p) => s + (p.amountMinor || 0), 0);
  folio.chargesTotalMinor = chargesTotalMinor;
  folio.paymentsTotalMinor = paymentsTotalMinor;
  folio.balanceMinor = chargesTotalMinor - paymentsTotalMinor;
  if (folio.status !== 'Closed') {
    if (folio.balanceMinor <= 0 && folio.status === 'Settled') {
      folio.settledAt = folio.settledAt || new Date();
    } else if (folio.balanceMinor > 0 && folio.status === 'Settled') {
      folio.status = 'Open';
      folio.settledAt = null;
    }
  }
  await folio.save({ session });
  return folio;
}

async function ensureFolioForBooking({
  booking,
  branch,
  actorId,
  session = null,
  extraCharges = [],
  cashDepositMinor = 0,
  cashMethod = 'Cash',
}) {
  let folio = await Folio.findOne({ booking: booking._id }).session(session);
  const currency = booking.priceSnapshot?.currency || branch?.currency || 'USD';
  const yr = shortYear(new Date());

  if (!folio) {
    const folioNumber =
      booking.masterFolioRef || (await nextSequence('FOL', { padLength: 6, year: yr }));
    const [created] = await Folio.create(
      [
        {
          folioNumber,
          branch: booking.branch,
          booking: booking._id,
          guest: booking.guest,
          currency,
          chargesTotalMinor: 0,
          paymentsTotalMinor: 0,
          balanceMinor: 0,
          status: 'Open',
        },
      ],
      { session }
    );
    folio = created;
  }

  const existingRoomCharge = await Charge.findOne({
    folio: folio._id,
    sourceType: 'booking_room',
  })
    .select('_id')
    .session(session)
    .lean();

  if (!existingRoomCharge) {
    const baseCharges = buildInitialBookingCharges(booking, folio._id, booking.branch, actorId);
    if (baseCharges.length > 0) {
      await Charge.insertMany(baseCharges, { session });
    }
  }

  for (const extra of extraCharges) {
    if (extra.sourceType && extra.sourceRef) {
      const exists = await Charge.findOne({
        sourceType: extra.sourceType,
        sourceRef: extra.sourceRef,
      })
        .select('_id')
        .session(session)
        .lean();
      if (exists) continue;
    }
    await Charge.create(
      [
        {
          folio: folio._id,
          branch: booking.branch,
          category: extra.category || 'Adjustment',
          description: extra.description,
          quantity: extra.quantity || 1,
          unitPriceMinor: extra.unitPriceMinor,
          taxMinor: extra.taxMinor || 0,
          totalMinor: extra.unitPriceMinor * (extra.quantity || 1) + (extra.taxMinor || 0),
          sourceType: extra.sourceType || '',
          sourceRef: extra.sourceRef || '',
          postedBy: actorId || null,
        },
      ],
      { session }
    );
  }

  if ((booking.paidAmountMinor || 0) > 0) {
    const existingPayments = await Payment.find({
      folio: folio._id,
      status: { $in: ['Succeeded', 'Partially Refunded'] },
    })
      .select('amountMinor providerRef')
      .session(session)
      .lean();
    const priorPaymentRef = `PREPAID-${booking.reference}`;
    const hasPrepaid = existingPayments.some((p) => p.providerRef === priorPaymentRef);
    const recordedTotalMinor = existingPayments.reduce((s, p) => s + (p.amountMinor || 0), 0);
    const unrecordedAdvanceMinor = Math.max(0, (booking.paidAmountMinor || 0) - recordedTotalMinor);
    if (!hasPrepaid && unrecordedAdvanceMinor > 0) {
      const priorMethod = ['Card', 'Cash', 'BankTransfer', 'CorporateAccount'].includes(
        booking.paymentMethod
      )
        ? booking.paymentMethod
        : 'Card';
      await Payment.create(
        [
          {
            folio: folio._id,
            branch: booking.branch,
            amountMinor: unrecordedAdvanceMinor,
            method: priorMethod,
            status: 'Succeeded',
            providerRef: priorPaymentRef,
            receivedBy: actorId || null,
            notes: `Advance reservation payment (${booking.reference})`,
          },
        ],
        { session }
      );
    }
  }

  if (cashDepositMinor > 0) {
    const depSeq = await nextSequence('DEP', { padLength: 6, year: yr });
    await Payment.create(
      [
        {
          folio: folio._id,
          branch: booking.branch,
          amountMinor: cashDepositMinor,
          method: cashMethod,
          status: 'Succeeded',
          providerRef: depSeq,
          receivedBy: actorId || null,
          notes: 'Check-in deposit collected at front desk',
        },
      ],
      { session }
    );
  }

  return recalculateFolioTotals(folio, session);
}

export function evaluateCheckInTiming(branch, booking, settings, now = new Date()) {
  const tz = branch?.timezone || 'UTC';
  const todayDay = toBranchCalendarDay(now, tz);
  const checkInDay = toBranchCalendarDay(booking.checkIn, tz);
  const checkOutDay = toBranchCalendarDay(booking.checkOut, tz);

  if (todayDay.getTime() < checkInDay.getTime()) {
    return {
      withinWindow: false,
      reason: `Cannot check in before scheduled arrival date (${checkInDay.toISOString().slice(0, 10)})`,
      isEarlyTime: false,
      earlyFeeMinor: 0,
    };
  }
  if (todayDay.getTime() >= checkOutDay.getTime()) {
    return {
      withinWindow: false,
      reason: `Cannot check in on or after scheduled check-out date (${checkOutDay.toISOString().slice(0, 10)})`,
      isEarlyTime: false,
      earlyFeeMinor: 0,
    };
  }

  const standardCheckInTime = branch?.checkInTime || '14:00';
  const actualLocalTime = getLocalClockInTz(now, tz);
  const isEarlyTime =
    todayDay.getTime() === checkInDay.getTime() &&
    toMinutes(actualLocalTime) < toMinutes(standardCheckInTime);
  const configuredFee = settings['frontDesk.earlyCheckInFeeMinor'] ?? 5000;

  return {
    withinWindow: true,
    reason: '',
    isEarlyTime,
    standardCheckInTime,
    actualLocalTime,
    earlyFeeMinor: isEarlyTime ? configuredFee : 0,
  };
}

function collectAllAssignedRoomIds(booking) {
  return (booking.lines || []).flatMap((l) =>
    (l.assignedRooms || []).map((r) => String(r._id || r))
  );
}

async function resolveAssignedRoomsForCheckIn(
  booking,
  roomAssignmentsInput = [],
  txNow = new Date()
) {
  const requestedByLine = new Map(
    (roomAssignmentsInput || [])
      .filter((entry) => entry.lineId)
      .map((entry) => [String(entry.lineId), entry.roomIds.map(String)])
  );
  const fallbackFirstLineRooms =
    !requestedByLine.size && roomAssignmentsInput?.[0]?.roomIds?.length
      ? roomAssignmentsInput[0].roomIds.map(String)
      : null;

  const seenRooms = new Set();
  const resolvedLines = [];
  const roomIdsToCheck = [];

  for (let i = 0; i < (booking.lines || []).length; i += 1) {
    const line = booking.lines[i];
    const lineIdStr = String(line._id);
    const provided = requestedByLine.get(lineIdStr) || (i === 0 ? fallbackFirstLineRooms : null);
    const chosenRoomIds =
      provided && provided.length > 0
        ? [...new Set(provided)]
        : (line.assignedRooms || []).map((r) => String(r._id || r));

    if (chosenRoomIds.length !== (line.quantity || 1)) {
      throw new ValidationError(
        `Line ${i + 1} requires ${line.quantity || 1} assigned room(s) before check-in`
      );
    }

    for (const rid of chosenRoomIds) {
      if (seenRooms.has(rid)) {
        throw new ValidationError('Same physical room cannot be assigned twice in one check-in');
      }
      seenRooms.add(rid);
      roomIdsToCheck.push({ roomId: rid, roomTypeId: line.roomType });
    }

    resolvedLines.push({
      lineIndex: i,
      lineId: lineIdStr,
      roomTypeId: line.roomType,
      roomIds: chosenRoomIds,
    });
  }

  const rooms = await Room.find({
    _id: { $in: [...seenRooms] },
    branch: booking.branch,
    isActive: true,
    isArchived: { $ne: true },
  })
    .populate('roomType', 'name code')
    .lean();

  const roomMap = new Map(rooms.map((r) => [String(r._id), r]));

  for (const item of roomIdsToCheck) {
    const room = roomMap.get(item.roomId);
    if (!room) {
      throw new NotFoundError('Assigned room was not found in this branch');
    }
    if (String(room.roomType?._id || room.roomType) !== String(item.roomTypeId)) {
      throw new ValidationError(
        `Room ${room.roomNumber} does not belong to the booked room category`
      );
    }
    if (!READY_ROOM_STATUSES.includes(room.status)) {
      throw new ConflictError(
        `Room ${room.roomNumber} is currently "${room.status}"; only Ready or Available rooms can be checked in`
      );
    }
    const ooo = (room.outOfOrderBlocks || []).find(
      (b) =>
        b.status !== 'Cancelled' && rangesOverlap(txNow, booking.checkOut, b.startDate, b.endDate)
    );
    if (ooo) {
      throw new ConflictError(
        `Room ${room.roomNumber} has an active out-of-order block (${ooo.reason})`
      );
    }
  }

  for (const rl of resolvedLines) {
    await validateRoomsForAssignment({
      branchId: booking.branch,
      roomTypeId: rl.roomTypeId,
      roomIds: rl.roomIds,
      checkIn: booking.checkIn,
      checkOut: booking.checkOut,
      excludeBookingId: booking._id,
      bookingStatus: 'Confirmed',
    });
  }

  return { resolvedLines, roomMap };
}

async function emitRoomTransitionEffects(req, branchId, transitionedRooms, bookingRef) {
  for (const tr of transitionedRooms) {
    const eventPayload = {
      branchId: String(branchId),
      roomId: String(tr.roomId),
      roomNumber: tr.roomNumber,
      roomTypeId: String(tr.roomTypeId),
      fromStatus: tr.fromStatus,
      toStatus: tr.toStatus,
      changedBy: req.user?.id || null,
      reason: tr.reason || bookingRef,
      changedAt: tr.changedAt.toISOString(),
    };

    await audit(
      req,
      'room.status_change',
      'Room',
      { status: tr.fromStatus },
      { status: tr.toStatus, reason: eventPayload.reason },
      String(tr.roomId)
    );
    await emitDomainEvent(DOMAIN_EVENTS.ROOM_STATUS_CHANGED, eventPayload);
    emitToBranch(branchId, 'room:status', eventPayload);
  }
}

export async function getFrontDeskDashboard(req, query = {}) {
  const branch = await resolveStaffBranch(req, query.branchId);
  const tz = branch.timezone || 'UTC';
  const targetDay = query.date
    ? toBranchCalendarDay(query.date, tz)
    : toBranchCalendarDay(new Date(), tz);
  const nextDay = new Date(targetDay.getTime() + MS_PER_DAY);
  const settingsRes = await getEffectiveSettings(branch._id);
  const settings = settingsRes.resolved || {};

  const [
    arrivalsRaw,
    departuresRaw,
    inHouseRaw,
    roomStatusesRaw,
    pendingLateRaw,
    housekeepingOpenCount,
    maintenanceOpenCount,
    oooRoomsCount,
    wakeUpScheduledCount,
    handovers,
  ] = await Promise.all([
    Booking.find({
      branch: branch._id,
      isDeleted: false,
      status: { $in: ['Confirmed', 'Pending'] },
      checkIn: { $gte: targetDay, $lt: nextDay },
    })
      .populate(
        'guest',
        'firstName lastName email phone vipTier isVip doNotRent tags idDocument.type idDocument.maskedNumber'
      )
      .populate('lines.roomType', 'name code')
      .populate('lines.assignedRooms', 'roomNumber floor status')
      .sort({ checkIn: 1 })
      .lean(),
    Booking.find({
      branch: branch._id,
      isDeleted: false,
      status: 'Checked-in',
      checkOut: { $lte: nextDay },
    })
      .populate('guest', 'firstName lastName email phone vipTier isVip doNotRent tags')
      .populate('lines.roomType', 'name code')
      .populate('lines.assignedRooms', 'roomNumber floor status')
      .sort({ checkOut: 1 })
      .lean(),
    Booking.find({
      branch: branch._id,
      isDeleted: false,
      status: 'Checked-in',
    })
      .populate(
        'guest',
        'firstName lastName email phone vipTier isVip doNotRent tags idDocument.type idDocument.maskedNumber'
      )
      .populate('lines.roomType', 'name code')
      .populate('lines.assignedRooms', 'roomNumber floor status')
      .sort({ checkOut: 1 })
      .lean(),
    Room.aggregate([
      { $match: { branch: branch._id, isActive: true, isArchived: { $ne: true } } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Booking.find({
      branch: branch._id,
      isDeleted: false,
      status: 'Checked-in',
      'lateCheckoutRequest.status': 'Pending',
    })
      .populate('guest', 'firstName lastName vipTier isVip')
      .populate('lines.assignedRooms', 'roomNumber')
      .sort({ 'lateCheckoutRequest.requestedAt': -1 })
      .lean(),
    HousekeepingTask.countDocuments({
      branch: branch._id,
      status: { $in: ['Pending', 'In Progress', 'Rework'] },
    }),
    MaintenanceTicket.countDocuments({
      branch: branch._id,
      status: {
        $in: [
          'New',
          'Open',
          'Assigned',
          'In Progress',
          'Waiting for Parts',
          'Waiting Parts',
          'Reopened',
        ],
      },
    }),
    Room.countDocuments({
      branch: branch._id,
      isActive: true,
      isArchived: { $ne: true },
      status: { $in: ['Maintenance', 'Out of Order'] },
    }),
    WakeUpCall.countDocuments({ branch: branch._id, status: 'Scheduled' }),
    ShiftHandover.find({ branch: branch._id })
      .populate('outgoingStaff', 'firstName lastName email')
      .populate('acknowledgedBy', 'firstName lastName email')
      .populate('incomingStaff', 'firstName lastName email')
      .sort({ handedOverAt: -1 })
      .limit(10)
      .lean(),
  ]);

  const inHouseIds = inHouseRaw.map((b) => b._id);
  const folios = inHouseIds.length
    ? await Folio.find({ booking: { $in: inHouseIds } })
        .select('booking folioNumber balanceMinor status chargesTotalMinor paymentsTotalMinor')
        .lean()
    : [];
  const folioByBooking = new Map(folios.map((f) => [String(f.booking), f]));

  const allGuests = [...arrivalsRaw, ...departuresRaw, ...inHouseRaw].map(
    (b) => b.guest?._id || b.guest
  );
  const loyaltyMap = await getGuestLoyaltyBenefitsMap(allGuests);

  const enrichWithFolio = (list) =>
    list.map((b) => ({
      ...b,
      folio: folioByBooking.get(String(b._id)) || null,
      guestLoyalty: loyaltyMap.get(String(b.guest?._id || b.guest)) || null,
    }));

  const arrivalsEnriched = arrivalsRaw.map((b) => ({
    ...b,
    guestLoyalty: loyaltyMap.get(String(b.guest?._id || b.guest)) || null,
  }));

  const isVipOrAlert = (b) =>
    Boolean(
      b.guest?.isVip ||
      (b.guest?.vipTier && b.guest.vipTier !== 'None') ||
      b.guest?.doNotRent ||
      b.specialRequests
    );

  const vipMap = new Map();
  for (const b of [...arrivalsRaw, ...inHouseRaw]) {
    if (isVipOrAlert(b)) vipMap.set(String(b._id), b);
  }

  const roomStatusCounts = Object.fromEntries(roomStatusesRaw.map((r) => [r._id, r.count]));
  const departuresEnriched = enrichWithFolio(departuresRaw);
  const inHouseEnriched = enrichWithFolio(inHouseRaw);

  return {
    branch: {
      ...branch,
      securityDepositMinor: settings['frontDesk.securityDepositMinor'] ?? 15000,
      earlyCheckInFeeMinor: settings['frontDesk.earlyCheckInFeeMinor'] ?? 5000,
      lateCheckoutFeeMinor: settings['frontDesk.lateCheckoutFeeMinor'] ?? 5000,
    },
    date: targetDay.toISOString().slice(0, 10),
    kpis: {
      arrivalsDue: arrivalsRaw.length,
      inHouse: inHouseEnriched.length,
      departuresDue: departuresEnriched.length,
      readyRooms: (roomStatusCounts.Ready || 0) + (roomStatusCounts.Available || 0),
      pendingLateCheckouts: pendingLateRaw.length,
      unacknowledgedHandovers: handovers.filter((h) => h.status === 'Pending').length,
    },
    arrivalsDue: arrivalsEnriched,
    departuresDue: departuresEnriched,
    inHouse: inHouseEnriched,
    vipAlerts: Array.from(vipMap.values()),
    pendingLateCheckoutRequests: pendingLateRaw,
    tasksSummary: {
      roomStatusCounts,
      housekeepingOpenCount,
      maintenanceOpenCount,
      oooRoomsCount,
      wakeUpScheduledCount,
    },
    handovers,
  };
}

export async function getCheckInPreview(req, id) {
  const booking = await getBookingPopulated(id);
  if (!booking || booking.isDeleted) throw new NotFoundError('Reservation not found');
  ensureBranchAccess(req, booking.branch?._id || booking.branch);

  const branch = await Branch.findById(booking.branch?._id || booking.branch).lean();
  const settingsRes = await getEffectiveSettings(branch._id);
  const settings = settingsRes.resolved || {};

  const timing = evaluateCheckInTiming(branch, booking, settings, new Date());
  const validationErrors = [];

  if (booking.status !== 'Confirmed') {
    validationErrors.push(
      `Booking status is "${booking.status}"; only Confirmed bookings may check in`
    );
  }
  if (booking.guest?.doNotRent) {
    validationErrors.push('Guest profile is flagged as Do Not Rent');
  }
  if (!timing.withinWindow) {
    validationErrors.push(timing.reason);
  }

  const branchRooms = await Room.find({
    branch: branch._id,
    isActive: true,
    isArchived: { $ne: true },
  })
    .populate('roomType', 'name code')
    .sort({ floor: 1, roomNumber: 1 })
    .lean();

  const overlappingBookings = await Booking.find({
    _id: { $ne: booking._id },
    branch: branch._id,
    isDeleted: false,
    status: { $in: ACTIVE_ALLOCATED_STATUSES },
    checkIn: { $lt: booking.checkOut },
    checkOut: { $gt: booking.checkIn },
  })
    .select('lines.assignedRooms reference')
    .lean();

  const busyRoomIds = new Set(
    overlappingBookings.flatMap((b) =>
      (b.lines || []).flatMap((l) => (l.assignedRooms || []).map(String))
    )
  );

  const linesAvailability = (booking.lines || []).map((line) => {
    const rtId = String(line.roomType?._id || line.roomType);
    const matchingRooms = branchRooms.filter((r) => String(r.roomType?._id || r.roomType) === rtId);
    const candidates = matchingRooms.map((r) => {
      const rid = String(r._id);
      const isStatusReady = READY_ROOM_STATUSES.includes(r.status);
      const hasOverlap = busyRoomIds.has(rid);
      const ooo = (r.outOfOrderBlocks || []).some(
        (b) =>
          b.status !== 'Cancelled' &&
          rangesOverlap(new Date(), booking.checkOut, b.startDate, b.endDate)
      );
      return {
        _id: rid,
        roomNumber: r.roomNumber,
        floor: r.floor,
        status: r.status,
        selectable: isStatusReady && !hasOverlap && !ooo,
        blockedReason: !isStatusReady
          ? `Room status is ${r.status} (requires Ready or Available)`
          : ooo
            ? 'Out-of-Order block active'
            : hasOverlap
              ? 'Assigned to an overlapping reservation'
              : '',
      };
    });

    return {
      lineId: String(line._id),
      roomTypeId: rtId,
      roomTypeName: line.roomType?.name || 'Suite',
      quantity: line.quantity || 1,
      assignedRooms: line.assignedRooms || [],
      candidates,
    };
  });

  const securityDepositMinor = settings['frontDesk.securityDepositMinor'] ?? 15000;
  const depositDueMinor =
    (booking.priceSnapshot?.depositRequiredMinor || 0) > (booking.paidAmountMinor || 0)
      ? booking.priceSnapshot.depositRequiredMinor - (booking.paidAmountMinor || 0)
      : securityDepositMinor;

  const guestIdStr = String(booking.guest?._id || booking.guest || '');
  const loyaltyMap = guestIdStr ? await getGuestLoyaltyBenefitsMap([guestIdStr]) : new Map();

  return {
    booking,
    guestLoyalty: loyaltyMap.get(guestIdStr) || null,
    preCheckIn: booking.preCheckIn || null,
    upgradeRequest: booking.upgradeRequest || null,
    canCheckIn: validationErrors.length === 0,
    validationErrors,
    timing,
    securityDepositMinor,
    recommendedPreauthMinor: depositDueMinor,
    linesAvailability,
  };
}

export async function createWalkInPaymentIntent(req, payload) {
  const branch = await resolveStaffBranch(req, payload.branchId);
  const effectiveKey = payload.idempotencyKey || req.headers['idempotency-key'] || undefined;
  if (effectiveKey) {
    const existing = await PaymentIntent.findOne({ idempotencyKey: String(effectiveKey) }).lean();
    if (existing) return { intent: existing, idempotentReplay: true };
  }

  const settingsRes = await getEffectiveSettings(branch._id);
  const settings = settingsRes.resolved || {};
  const quoted = await validateStayAndQuoteLines({
    branch,
    settings,
    checkIn: payload.checkIn,
    checkOut: payload.checkOut,
    linesInput: [
      {
        roomTypeId: payload.roomTypeId,
        quantity: payload.quantity || 1,
        ratePlanId: payload.ratePlanId || null,
        adults: payload.adults || 2,
        children: payload.children || 0,
      },
    ],
  });

  let amountMinor = quoted.priceSnapshot.grandTotalMinor;
  if (payload.purpose === 'preauth') {
    amountMinor = settings['frontDesk.securityDepositMinor'] ?? 15000;
  } else if (
    payload.purpose === 'deposit' &&
    (quoted.priceSnapshot.depositRequiredMinor || 0) > 0
  ) {
    amountMinor = quoted.priceSnapshot.depositRequiredMinor;
  }

  if (amountMinor < 1) {
    throw new BadRequestError('Calculated payment amount is zero; no card authorisation needed');
  }

  const provider = getPaymentProvider();
  await provider.createIntent({ amountMinor, currency: branch.currency || 'USD' });
  const yr = shortYear(new Date());
  const intentNumber = await nextSequence('PI', { padLength: 6, year: yr });

  const intent = await PaymentIntent.create({
    intentNumber,
    branch: branch._id,
    guest: null,
    amountMinor,
    currency: branch.currency || 'USD',
    provider: provider.name,
    purpose: payload.purpose || 'preauth',
    isPreauth: payload.purpose === 'preauth',
    method: 'Card',
    status: 'RequiresPaymentMethod',
    ...(effectiveKey ? { idempotencyKey: String(effectiveKey) } : {}),
    createdBy: req.user.id,
  });

  await audit(
    req,
    'front_desk.walk_in_intent',
    'PaymentIntent',
    null,
    { intentNumber, amountMinor, purpose: intent.purpose },
    String(intent._id)
  );
  return { intent: intent.toObject(), quoted: quoted.priceSnapshot, idempotentReplay: false };
}

export async function createFrontDeskBookingPaymentIntent(req, bookingId, payload = {}) {
  const booking = await Booking.findById(bookingId).lean();
  if (!booking || booking.isDeleted) throw new NotFoundError('Reservation not found');
  ensureBranchAccess(req, booking.branch);

  if (!['Confirmed', 'Checked-in'].includes(booking.status)) {
    throw new ConflictError(
      `Cannot initiate front-desk card action for a ${booking.status} reservation`
    );
  }

  const effectiveKey = payload.idempotencyKey || req.headers['idempotency-key'] || undefined;
  if (effectiveKey) {
    const existing = await PaymentIntent.findOne({ idempotencyKey: String(effectiveKey) }).lean();
    if (existing) return { intent: existing, idempotentReplay: true };
  }

  const branch = await Branch.findById(booking.branch).lean();
  const settingsRes = await getEffectiveSettings(branch._id);
  const settings = settingsRes.resolved || {};
  const purpose = payload.purpose || 'folio';

  let folio = null;
  let amountMinor = 0;

  if (purpose === 'folio') {
    folio = await ensureFolioForBooking({ booking, branch, actorId: req.user.id });
    amountMinor = Math.max(0, folio.balanceMinor || 0);
  } else if (purpose === 'deposit') {
    const depTarget = booking.priceSnapshot?.depositRequiredMinor || 0;
    const target = depTarget > 0 ? depTarget : booking.priceSnapshot?.grandTotalMinor || 0;
    amountMinor = Math.max(0, target - (booking.paidAmountMinor || 0));
  } else {
    amountMinor = settings['frontDesk.securityDepositMinor'] ?? 15000;
  }

  if (amountMinor < 1) {
    throw new BadRequestError('No balance or deposit due for card processing');
  }

  const provider = getPaymentProvider();
  await provider.createIntent({ amountMinor, currency: booking.priceSnapshot?.currency || 'USD' });
  const yr = shortYear(new Date());
  const intentNumber = await nextSequence('PI', { padLength: 6, year: yr });

  const intent = await PaymentIntent.create({
    intentNumber,
    branch: booking.branch,
    booking: booking._id,
    folio: folio?._id || null,
    guest: booking.guest,
    amountMinor,
    currency: booking.priceSnapshot?.currency || 'USD',
    provider: provider.name,
    purpose,
    isPreauth: purpose === 'preauth',
    method: 'Card',
    status: 'RequiresPaymentMethod',
    ...(effectiveKey ? { idempotencyKey: String(effectiveKey) } : {}),
    createdBy: req.user.id,
  });

  await audit(
    req,
    'payment_intent.create',
    'PaymentIntent',
    null,
    { intentNumber, booking: String(booking._id), amountMinor, purpose },
    String(intent._id)
  );
  return { intent: intent.toObject(), idempotentReplay: false };
}

async function resolveAndValidatePreauthIntent(intentId, branchId, bookingId = null) {
  if (!intentId) return null;
  const intent = await PaymentIntent.findById(intentId).lean();
  if (!intent) throw new NotFoundError('Referenced card authorisation intent not found');
  if (String(intent.branch) !== String(branchId)) {
    throw new ForbiddenError('Payment intent belongs to a different branch');
  }
  if (bookingId && intent.booking && String(intent.booking) !== String(bookingId)) {
    throw new ConflictError('Payment intent belongs to a different reservation');
  }
  if (intent.status !== 'Succeeded') {
    throw new ConflictError(`Card authorisation is ${intent.status}; must succeed before check-in`);
  }
  return intent;
}

export async function executeCheckIn(req, id, payload) {
  const existing = await Booking.findById(id);
  if (!existing || existing.isDeleted) throw new NotFoundError('Reservation not found');
  ensureBranchAccess(req, existing.branch);

  if (existing.status !== 'Confirmed') {
    throw new ConflictError(`Cannot check in a booking in "${existing.status}" status`);
  }

  const guest = await GuestProfile.findById(existing.guest);
  if (!guest || guest.isDeleted) throw new NotFoundError('Guest profile not found');
  if (guest.doNotRent) {
    throw new ForbiddenError('Check-in blocked: guest profile is flagged as Do Not Rent');
  }

  const branch = await Branch.findById(existing.branch).lean();
  if (!branch) throw new NotFoundError('Branch not found');
  const settingsRes = await getEffectiveSettings(branch._id);
  const settings = settingsRes.resolved || {};
  const now = new Date();

  const timing = evaluateCheckInTiming(branch, existing, settings, now);
  if (!timing.withinWindow) {
    throw new ConflictError(timing.reason);
  }

  const isEarly = Boolean(timing.isEarlyTime || payload.applyEarlyCheckInFee === true);
  let earlyFeeMinor = isEarly
    ? timing.earlyFeeMinor || settings['frontDesk.earlyCheckInFeeMinor'] || 5000
    : 0;

  if (isEarly && payload.applyEarlyCheckInFee === false) {
    if (!req.user.permissions?.includes('billing.override')) {
      throw new ForbiddenError(
        'Manager permission (billing.override) is required to waive early check-in fee'
      );
    }
    if (!payload.waiveEarlyCheckInFee && !payload.earlyCheckInWaiveReason?.trim()) {
      throw new ValidationError('Provide a waiver reason when omitting early check-in fee');
    }
    earlyFeeMinor = 0;
  }

  if (payload.waiveEarlyCheckInFee && earlyFeeMinor > 0) {
    if (!req.user.permissions?.includes('billing.override')) {
      throw new ForbiddenError(
        'Manager permission (billing.override) is required to waive early check-in fee'
      );
    }
    if (!payload.earlyCheckInWaiveReason?.trim()) {
      throw new ValidationError('Early check-in fee waiver requires a reason');
    }
    earlyFeeMinor = 0;
  }

  const { resolvedLines, roomMap } = await resolveAssignedRoomsForCheckIn(
    existing,
    payload.roomAssignments || [],
    now
  );

  const preauthIntent = await resolveAndValidatePreauthIntent(
    payload.preauthIntentId,
    existing.branch,
    existing._id
  );

  const { maskedNumber, last4 } = GuestProfile.maskIdNumber(payload.idDocument.number);
  const additionalGuestsSanitized = (payload.additionalGuests || []).map(maskAdditionalGuest);

  const checkInExtraCharges =
    earlyFeeMinor > 0
      ? [
          {
            category: 'Penalty',
            description: `Early check-in fee (arrived ${timing.actualLocalTime}, standard ${timing.standardCheckInTime})`,
            quantity: 1,
            unitPriceMinor: earlyFeeMinor,
            sourceType: 'early_checkin',
            sourceRef: String(existing._id),
          },
        ]
      : [];

  const nonPreauthCardPaidMinor =
    preauthIntent && !preauthIntent.isPreauth ? preauthIntent.amountMinor : 0;
  const totalNewDepositMinor = (payload.cashDepositMinor || 0) + nonPreauthCardPaidMinor;

  const transitionedRooms = [];
  let openedFolio = null;

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const booking = await Booking.findById(id).session(session);
      if (!booking || booking.status !== 'Confirmed') {
        throw new ConflictError('Booking is no longer in Confirmed status');
      }

      for (const rl of resolvedLines) {
        booking.lines[rl.lineIndex].assignedRooms = rl.roomIds;
        for (const rid of rl.roomIds) {
          const prevRoom = roomMap.get(rid);
          const roomDoc = await Room.findOneAndUpdate(
            {
              _id: rid,
              branch: booking.branch,
              status: { $in: READY_ROOM_STATUSES },
              isArchived: { $ne: true },
              isActive: true,
            },
            {
              $set: { status: 'Occupied' },
              $push: {
                statusHistory: {
                  fromStatus: prevRoom.status,
                  toStatus: 'Occupied',
                  changedBy: req.user.id,
                  reason: `Check-in ${booking.reference}`,
                  changedAt: now,
                },
              },
            },
            { session, new: true }
          );
          if (!roomDoc) {
            throw new ConflictError(`Room ${prevRoom.roomNumber} is no longer Ready or Available`);
          }
          transitionedRooms.push({
            roomId: roomDoc._id,
            roomNumber: roomDoc.roomNumber,
            roomTypeId: roomDoc.roomType,
            fromStatus: prevRoom.status,
            toStatus: 'Occupied',
            reason: `Check-in ${booking.reference}`,
            changedAt: now,
          });
        }
      }

      const guestDoc = await GuestProfile.findById(booking.guest).session(session);
      guestDoc.idDocument = {
        type: payload.idDocument.type,
        maskedNumber,
        last4,
        fullNumber: payload.idDocument.number.trim(),
        country: payload.idDocument.country || '',
        expiryDate: payload.idDocument.expiryDate ? new Date(payload.idDocument.expiryDate) : null,
      };
      await guestDoc.save({ session });

      booking.status = 'Checked-in';
      booking.checkedInAt = now;
      if (preauthIntent) {
        booking.paymentIntentId = preauthIntent._id;
        if (preauthIntent.isPreauth) {
          if (!['FullPrepaid', 'DepositPaid'].includes(booking.guaranteeType)) {
            booking.guaranteeType = 'CardPreauth';
          }
        }
      }

      booking.checkInDetails = {
        checkedInBy: req.user.id,
        idCaptured: {
          type: payload.idDocument.type,
          maskedNumber,
          last4,
          country: payload.idDocument.country || '',
          expiryDate: payload.idDocument.expiryDate
            ? new Date(payload.idDocument.expiryDate)
            : null,
          documentUrl: payload.idDocument.documentUrl || '',
          documentOriginalName: payload.idDocument.documentOriginalName || '',
        },
        additionalGuests: additionalGuestsSanitized,
        keysIssuedCount: payload.keysIssuedCount,
        keyNumbers: payload.keyNumbers || [],
        keysIssuedBy: req.user.id,
        keysIssuedAt: now,
        earlyCheckIn: isEarly,
        earlyCheckInFeeMinor: earlyFeeMinor,
        earlyCheckInFeeWaived: Boolean(
          isEarly && earlyFeeMinor === 0 && payload.waiveEarlyCheckInFee
        ),
        earlyCheckInWaiveReason: payload.earlyCheckInWaiveReason || '',
        preauthIntentId: preauthIntent?._id || null,
        preauthAmountMinor: preauthIntent?.amountMinor || payload.cashDepositMinor || 0,
        preauthAuthCode:
          preauthIntent?.authCode || (payload.cashDepositMinor > 0 ? 'CASH-DEP' : ''),
        preauthCardSummary: preauthIntent?.cardSummary
          ? {
              brand: preauthIntent.cardSummary.brand || '',
              last4: preauthIntent.cardSummary.last4 || '',
            }
          : { brand: '', last4: '' },
      };

      if (payload.notes?.trim()) {
        booking.staffNotes.push({
          author: req.user.id,
          note: `Check-in: ${payload.notes.trim()}`,
          createdAt: now,
        });
      }

      booking.statusHistory.push({
        fromStatus: 'Confirmed',
        toStatus: 'Checked-in',
        changedBy: req.user.id,
        reason: `Checked in to room(s) ${transitionedRooms.map((r) => r.roomNumber).join(', ')}`,
        changedAt: now,
      });

      openedFolio = await ensureFolioForBooking({
        booking,
        branch,
        actorId: req.user.id,
        session,
        extraCharges: checkInExtraCharges,
        cashDepositMinor: payload.cashDepositMinor || 0,
        cashMethod: 'Cash',
      });

      if (nonPreauthCardPaidMinor > 0) {
        const cardRef = preauthIntent.intentNumber;
        const alreadyPosted = await Payment.findOne({
          folio: openedFolio._id,
          providerRef: cardRef,
        })
          .select('_id')
          .session(session)
          .lean();
        if (!alreadyPosted) {
          await Payment.create(
            [
              {
                folio: openedFolio._id,
                branch: booking.branch,
                amountMinor: nonPreauthCardPaidMinor,
                method: 'Card',
                status: 'Succeeded',
                providerRef: cardRef,
                last4: preauthIntent.cardSummary?.last4 || '',
                receivedBy: req.user.id,
                notes: `Check-in card deposit (${preauthIntent.authCode || cardRef})`,
              },
            ],
            { session }
          );
          openedFolio = await recalculateFolioTotals(openedFolio, session);
        }
      }

      if (totalNewDepositMinor > 0) {
        booking.paidAmountMinor = (booking.paidAmountMinor || 0) + totalNewDepositMinor;
      }

      await booking.save({ session });
    });
  } finally {
    await session.endSession();
  }

  await emitRoomTransitionEffects(req, existing.branch, transitionedRooms, existing.reference);

  await audit(
    req,
    'booking.checkin',
    'Booking',
    { status: 'Confirmed' },
    {
      status: 'Checked-in',
      rooms: transitionedRooms.map((r) => r.roomNumber),
      keysIssuedCount: payload.keysIssuedCount,
      earlyCheckInFeeMinor: earlyFeeMinor,
      folioNumber: openedFolio?.folioNumber,
    },
    String(existing._id)
  );

  if (isEarly && earlyFeeMinor === 0 && payload.waiveEarlyCheckInFee) {
    await audit(
      req,
      'checkin.early_fee_waived',
      'Booking',
      { earlyFeeMinor: timing.earlyFeeMinor },
      { waived: true, reason: payload.earlyCheckInWaiveReason },
      String(existing._id)
    );
  }

  await emitDomainEvent(DOMAIN_EVENTS.BOOKING_CHECKED_IN, {
    branchId: String(existing.branch),
    bookingId: String(existing._id),
    reference: existing.reference,
    folioId: openedFolio ? String(openedFolio._id) : null,
    roomIds: transitionedRooms.map((r) => String(r.roomId)),
    checkedInBy: req.user.id,
    checkedInAt: now.toISOString(),
  });

  emitToBranch(existing.branch, 'reservation:updated', {
    branchId: String(existing.branch),
    bookingId: String(existing._id),
    action: 'checked_in',
  });

  return {
    booking: await getBookingPopulated(existing._id),
    folio: openedFolio
      ? typeof openedFolio.toObject === 'function'
        ? openedFolio.toObject()
        : openedFolio
      : null,
    timing,
  };
}

export async function executeWalkInCheckIn(req, payload) {
  const branch = await resolveStaffBranch(req, payload.branchId);
  const effectiveSettings = await getEffectiveSettings(branch._id);
  const settings = effectiveSettings.resolved || {};
  const tz = branch.timezone || 'UTC';
  const now = new Date();

  let guest = null;
  if (payload.guestId) {
    guest = await GuestProfile.findById(payload.guestId);
    if (!guest || guest.isDeleted) throw new NotFoundError('Guest profile not found');
  } else if (payload.guest) {
    const cleanEmail = payload.guest.email ? payload.guest.email.trim().toLowerCase() : undefined;
    if (cleanEmail) {
      guest = await GuestProfile.findOne({ email: cleanEmail, isDeleted: false });
    }
    if (!guest) {
      guest = await GuestProfile.create({
        firstName: payload.guest.firstName.trim(),
        lastName: payload.guest.lastName.trim(),
        ...(cleanEmail ? { email: cleanEmail } : {}),
        phone: payload.guest.phone.trim(),
      });
    }
  } else {
    throw new ValidationError('Either guestId or guest details are required for walk-in check-in');
  }

  if (guest.doNotRent) {
    throw new ForbiddenError('Walk-in check-in blocked: guest profile is flagged as Do Not Rent');
  }

  const quoted = await validateStayAndQuoteLines({
    branch,
    settings,
    checkIn: payload.checkIn,
    checkOut: payload.checkOut,
    linesInput: [
      {
        roomTypeId: payload.roomTypeId,
        quantity: payload.roomIds.length,
        ratePlanId: payload.ratePlanId || null,
        adults: payload.adults || 2,
        children: payload.children || 0,
      },
    ],
    promoCode: payload.promoCode || null,
    loyaltyTier: guest.vipTier && guest.vipTier !== 'None' ? guest.vipTier : null,
    guestId: guest._id,
  });

  const todayDay = toBranchCalendarDay(now, tz);
  if (quoted.checkInDay.getTime() !== todayDay.getTime()) {
    throw new ValidationError('Walk-in check-in start date must be today in the branch calendar');
  }

  const timing = evaluateCheckInTiming(
    branch,
    { checkIn: quoted.checkInDay, checkOut: quoted.checkOutDay },
    settings,
    now
  );
  let earlyFeeMinor = timing.isEarlyTime ? timing.earlyFeeMinor || 0 : 0;
  if (payload.waiveEarlyCheckInFee && earlyFeeMinor > 0) {
    if (!req.user.permissions?.includes('billing.override')) {
      throw new ForbiddenError('Manager override required to waive early check-in fee');
    }
    if (!payload.earlyCheckInWaiveReason?.trim()) {
      throw new ValidationError('Waiver reason is required for early check-in fee');
    }
    earlyFeeMinor = 0;
  }

  const uniqueRoomIds = [...new Set(payload.roomIds.map(String))];
  const rooms = await Room.find({
    _id: { $in: uniqueRoomIds },
    branch: branch._id,
    isActive: true,
    isArchived: { $ne: true },
  }).lean();
  const roomMap = new Map(rooms.map((r) => [String(r._id), r]));
  for (const rid of uniqueRoomIds) {
    const r = roomMap.get(rid);
    if (!r) throw new NotFoundError('Selected walk-in room was not found');
    if (String(r.roomType) !== String(payload.roomTypeId)) {
      throw new ValidationError(`Room ${r.roomNumber} does not belong to the selected room type`);
    }
    if (!READY_ROOM_STATUSES.includes(r.status)) {
      throw new ConflictError(
        `Room ${r.roomNumber} is "${r.status}"; only Ready or Available rooms can be used for walk-in`
      );
    }
  }

  await validateRoomsForAssignment({
    branchId: branch._id,
    roomTypeId: payload.roomTypeId,
    roomIds: uniqueRoomIds,
    checkIn: quoted.checkInDay,
    checkOut: quoted.checkOutDay,
  });

  let preauthIntent = null;
  if (payload.paymentMethod === 'Card') {
    preauthIntent = await resolveAndValidatePreauthIntent(
      payload.preauthIntentId,
      branch._id,
      null
    );
    if (!preauthIntent) {
      throw new ValidationError(
        'Completed simulated card authorisation is required for Card walk-ins'
      );
    }
  } else if (payload.preauthIntentId) {
    preauthIntent = await resolveAndValidatePreauthIntent(
      payload.preauthIntentId,
      branch._id,
      null
    );
  }

  await ensureAllocationsForNights({
    branchId: branch._id,
    roomTypeIds: quoted.roomTypeIds,
    nightDates: quoted.nightDates,
    overbookingBuffer: settings['booking.overbookingBuffer'] ?? 0,
  });

  const { maskedNumber, last4 } = GuestProfile.maskIdNumber(payload.idDocument.number);
  const additionalGuestsSanitized = (payload.additionalGuests || []).map(maskAdditionalGuest);
  const yr = shortYear(now);
  const cashPaidMinor = payload.paymentMethod === 'Cash' ? payload.cashPaidMinor || 0 : 0;
  const nonPreauthCardPaid =
    preauthIntent && !preauthIntent.isPreauth ? preauthIntent.amountMinor : 0;
  const totalPaid = cashPaidMinor + nonPreauthCardPaid;

  const linesForBooking = quoted.linesForModel.map((l, idx) =>
    idx === 0 ? { ...l, assignedRooms: uniqueRoomIds } : l
  );

  let createdBooking = null;
  let openedFolio = null;
  const transitionedRooms = [];

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await reserveLinesInventory({
        branchId: branch._id,
        lines: linesForBooking,
        nightDates: quoted.nightDates,
        field: 'booked',
        session,
      });

      for (const rid of uniqueRoomIds) {
        const prevRoom = roomMap.get(rid);
        const roomDoc = await Room.findOneAndUpdate(
          {
            _id: rid,
            branch: branch._id,
            status: { $in: READY_ROOM_STATUSES },
            isArchived: { $ne: true },
            isActive: true,
          },
          {
            $set: { status: 'Occupied' },
            $push: {
              statusHistory: {
                fromStatus: prevRoom.status,
                toStatus: 'Occupied',
                changedBy: req.user.id,
                reason: 'Walk-in check-in',
                changedAt: now,
              },
            },
          },
          { session, new: true }
        );
        if (!roomDoc) {
          throw new ConflictError(`Room ${prevRoom.roomNumber} is no longer Ready or Available`);
        }
        transitionedRooms.push({
          roomId: roomDoc._id,
          roomNumber: roomDoc.roomNumber,
          roomTypeId: roomDoc.roomType,
          fromStatus: prevRoom.status,
          toStatus: 'Occupied',
          reason: 'Walk-in check-in',
          changedAt: now,
        });
      }

      const [reference, masterFolioRef] = await Promise.all([
        nextSequence('LS', { padLength: 6, year: yr }),
        nextSequence('FOL', { padLength: 6, year: yr }),
      ]);

      await GuestProfile.updateOne(
        { _id: guest._id },
        {
          $set: {
            idDocument: {
              type: payload.idDocument.type,
              maskedNumber,
              last4,
              fullNumber: payload.idDocument.number.trim(),
              country: payload.idDocument.country || '',
              expiryDate: payload.idDocument.expiryDate
                ? new Date(payload.idDocument.expiryDate)
                : null,
            },
          },
        },
        { session }
      );

      const [bookingDoc] = await Booking.create(
        [
          {
            reference,
            masterFolioRef,
            branch: branch._id,
            guest: guest._id,
            lines: linesForBooking,
            checkIn: quoted.checkInDay,
            checkOut: quoted.checkOutDay,
            nights: quoted.nights,
            adults: quoted.totalAdults,
            children: quoted.totalChildren,
            promoCode: quoted.resolvedPromoId || null,
            priceSnapshot: quoted.priceSnapshot,
            status: 'Checked-in',
            confirmedAt: now,
            checkedInAt: now,
            source: 'WalkIn',
            createdBy: req.user.id,
            specialRequests: payload.specialRequests || '',
            contact: {
              firstName: guest.firstName,
              lastName: guest.lastName,
              email: guest.email || '',
              phone: guest.phone || '',
            },
            paymentMethod: payload.paymentMethod,
            guaranteeType: preauthIntent?.isPreauth
              ? 'CardPreauth'
              : totalPaid >= quoted.priceSnapshot.grandTotalMinor
                ? 'FullPrepaid'
                : totalPaid > 0
                  ? 'DepositPaid'
                  : payload.paymentMethod === 'CorporateAccount'
                    ? 'Corporate'
                    : 'PayAtHotel',
            paymentIntentId: preauthIntent?._id || null,
            paidAmountMinor: totalPaid,
            checkInDetails: {
              checkedInBy: req.user.id,
              idCaptured: {
                type: payload.idDocument.type,
                maskedNumber,
                last4,
                country: payload.idDocument.country || '',
                expiryDate: payload.idDocument.expiryDate
                  ? new Date(payload.idDocument.expiryDate)
                  : null,
                documentUrl: payload.idDocument.documentUrl || '',
                documentOriginalName: payload.idDocument.documentOriginalName || '',
              },
              additionalGuests: additionalGuestsSanitized,
              keysIssuedCount: payload.keysIssuedCount,
              keyNumbers: payload.keyNumbers || [],
              keysIssuedBy: req.user.id,
              keysIssuedAt: now,
              earlyCheckIn: timing.isEarlyTime,
              earlyCheckInFeeMinor: earlyFeeMinor,
              earlyCheckInFeeWaived: Boolean(
                timing.isEarlyTime && earlyFeeMinor === 0 && payload.waiveEarlyCheckInFee
              ),
              earlyCheckInWaiveReason: payload.earlyCheckInWaiveReason || '',
              preauthIntentId: preauthIntent?._id || null,
              preauthAmountMinor: preauthIntent?.amountMinor || cashPaidMinor || 0,
              preauthAuthCode: preauthIntent?.authCode || (cashPaidMinor > 0 ? 'CASH-WALKIN' : ''),
              preauthCardSummary: preauthIntent?.cardSummary
                ? {
                    brand: preauthIntent.cardSummary.brand || '',
                    last4: preauthIntent.cardSummary.last4 || '',
                  }
                : { brand: '', last4: '' },
            },
            statusHistory: [
              {
                toStatus: 'Checked-in',
                changedBy: req.user.id,
                reason: `Walk-in check-in (${transitionedRooms.map((r) => r.roomNumber).join(', ')})`,
                changedAt: now,
              },
            ],
          },
        ],
        { session }
      );

      if (preauthIntent) {
        await PaymentIntent.updateOne(
          { _id: preauthIntent._id },
          { $set: { booking: bookingDoc._id, guest: guest._id } },
          { session }
        );
      }

      openedFolio = await ensureFolioForBooking({
        booking: bookingDoc,
        branch,
        actorId: req.user.id,
        session,
        extraCharges:
          earlyFeeMinor > 0
            ? [
                {
                  category: 'Penalty',
                  description: `Early check-in fee (arrived ${timing.actualLocalTime})`,
                  quantity: 1,
                  unitPriceMinor: earlyFeeMinor,
                  sourceType: 'early_checkin',
                  sourceRef: String(bookingDoc._id),
                },
              ]
            : [],
      });

      createdBooking = bookingDoc;
    });
  } finally {
    await session.endSession();
  }

  await emitRoomTransitionEffects(req, branch._id, transitionedRooms, createdBooking.reference);

  await audit(
    req,
    'booking.walkin_checkin',
    'Booking',
    null,
    {
      reference: createdBooking.reference,
      rooms: transitionedRooms.map((r) => r.roomNumber),
      grandTotalMinor: createdBooking.priceSnapshot.grandTotalMinor,
      paidAmountMinor: totalPaid,
    },
    String(createdBooking._id)
  );

  await emitDomainEvent(DOMAIN_EVENTS.BOOKING_CHECKED_IN, {
    branchId: String(branch._id),
    bookingId: String(createdBooking._id),
    reference: createdBooking.reference,
    folioId: openedFolio ? String(openedFolio._id) : null,
    roomIds: transitionedRooms.map((r) => String(r.roomId)),
    checkedInBy: req.user.id,
    checkedInAt: now.toISOString(),
  });

  emitToBranch(branch._id, 'reservation:updated', {
    branchId: String(branch._id),
    bookingId: String(createdBooking._id),
    action: 'checked_in',
  });

  return {
    booking: await getBookingPopulated(createdBooking._id),
    folio: openedFolio.toObject(),
  };
}

export async function getBookingFolioDetails(req, bookingId) {
  const booking = await getBookingPopulated(bookingId);
  if (!booking || booking.isDeleted) throw new NotFoundError('Reservation not found');
  ensureBranchAccess(req, booking.branch?._id || booking.branch);

  const branch = await Branch.findById(booking.branch?._id || booking.branch).lean();
  const folio = await ensureFolioForBooking({ booking, branch, actorId: req.user.id });

  const [charges, payments, paymentIntents] = await Promise.all([
    Charge.find({ folio: folio._id })
      .populate('postedBy', 'firstName lastName')
      .sort({ createdAt: 1 })
      .lean(),
    Payment.find({ folio: folio._id })
      .populate('receivedBy', 'firstName lastName')
      .sort({ createdAt: -1 })
      .lean(),
    PaymentIntent.find({ booking: booking._id })
      .select('-idempotencyKey -confirmIdempotencyKey')
      .sort({ createdAt: -1 })
      .lean(),
  ]);

  const settingsRes = await getEffectiveSettings(branch._id);
  const settings = settingsRes.resolved || {};
  const tz = branch.timezone || 'UTC';
  const now = new Date();
  const checkOutDay = toBranchCalendarDay(booking.checkOut, tz);
  const todayDay = toBranchCalendarDay(now, tz);
  const localClock = getLocalClockInTz(now, tz);
  const standardCheckOutTime = branch.checkOutTime || '12:00';
  const isPastCheckOutTime =
    todayDay.getTime() > checkOutDay.getTime() ||
    (todayDay.getTime() === checkOutDay.getTime() &&
      toMinutes(localClock) > toMinutes(standardCheckOutTime));

  return {
    booking,
    folio: folio.toObject(),
    charges,
    payments,
    paymentIntents,
    lateCheckoutInfo: {
      isPastCheckOutTime,
      standardCheckOutTime,
      actualLocalTime: localClock,
      configuredLateFeeMinor: settings['frontDesk.lateCheckoutFeeMinor'] ?? 5000,
      request: booking.lateCheckoutRequest || { status: 'None' },
    },
  };
}

export async function postFolioCharge(req, bookingId, payload) {
  const booking = await Booking.findById(bookingId);
  if (!booking || booking.isDeleted) throw new NotFoundError('Reservation not found');
  ensureBranchAccess(req, booking.branch);

  if (!['Confirmed', 'Checked-in'].includes(booking.status)) {
    throw new ConflictError(`Cannot post folio charges to a ${booking.status} booking`);
  }

  const branch = await Branch.findById(booking.branch).lean();
  let folio = await ensureFolioForBooking({ booking, branch, actorId: req.user.id });
  const totalMinor = payload.unitPriceMinor * (payload.quantity || 1) + (payload.taxMinor || 0);

  const charge = await Charge.create({
    folio: folio._id,
    branch: booking.branch,
    category: payload.category,
    description: payload.description.trim(),
    quantity: payload.quantity || 1,
    unitPriceMinor: payload.unitPriceMinor,
    taxMinor: payload.taxMinor || 0,
    totalMinor,
    sourceType: 'front_desk_manual',
    sourceRef: `${booking._id}:${Date.now()}:${Math.random().toString(16).slice(2, 6)}`,
    postedBy: req.user.id,
  });

  folio = await recalculateFolioTotals(folio);

  await audit(
    req,
    'folio.charge_post',
    'Folio',
    null,
    {
      folioNumber: folio.folioNumber,
      category: charge.category,
      description: charge.description,
      totalMinor,
    },
    String(folio._id)
  );
  emitToBranch(booking.branch, 'reservation:updated', {
    branchId: String(booking.branch),
    bookingId: String(booking._id),
    action: 'folio_updated',
  });

  return { charge: charge.toObject(), folio: folio.toObject() };
}

export async function recordFolioPayment(req, bookingId, payload) {
  const booking = await Booking.findById(bookingId);
  if (!booking || booking.isDeleted) throw new NotFoundError('Reservation not found');
  ensureBranchAccess(req, booking.branch);

  if (!['Confirmed', 'Checked-in'].includes(booking.status)) {
    throw new ConflictError(`Cannot post payments to a ${booking.status} booking`);
  }

  const branch = await Branch.findById(booking.branch).lean();
  let folio = await ensureFolioForBooking({ booking, branch, actorId: req.user.id });
  const yr = shortYear(new Date());
  const payRef = await nextSequence('PAY', { padLength: 6, year: yr });

  const payment = await Payment.create({
    folio: folio._id,
    branch: booking.branch,
    amountMinor: payload.amountMinor,
    method: payload.method,
    status: 'Succeeded',
    providerRef: payRef,
    receivedBy: req.user.id,
    notes: payload.notes || `Recorded by staff (${payload.method})`,
  });

  folio = await recalculateFolioTotals(folio);
  if (folio.balanceMinor <= 0) {
    folio.status = 'Settled';
    folio.settledAt = new Date();
    await folio.save();
  }

  booking.paidAmountMinor = (booking.paidAmountMinor || 0) + payload.amountMinor;
  await booking.save();

  await audit(
    req,
    'folio.payment_record',
    'Folio',
    null,
    {
      folioNumber: folio.folioNumber,
      payRef,
      amountMinor: payload.amountMinor,
      method: payload.method,
    },
    String(folio._id)
  );
  emitToBranch(booking.branch, 'reservation:updated', {
    branchId: String(booking.branch),
    bookingId: String(booking._id),
    action: 'folio_updated',
  });

  return { payment: payment.toObject(), folio: folio.toObject() };
}

export async function executeCheckOut(req, id, payload) {
  const existing = await Booking.findById(id);
  if (!existing || existing.isDeleted) throw new NotFoundError('Reservation not found');
  ensureBranchAccess(req, existing.branch);

  if (existing.status !== 'Checked-in') {
    throw new ConflictError(`Cannot check out a booking in "${existing.status}" status`);
  }

  const branch = await Branch.findById(existing.branch).lean();
  const settingsRes = await getEffectiveSettings(existing.branch);
  const settings = settingsRes.resolved || {};
  const now = new Date();

  let lateFeeToPost = 0;
  if (
    existing.lateCheckoutRequest?.status === 'Approved' &&
    (existing.lateCheckoutRequest?.feeMinor || 0) > 0
  ) {
    lateFeeToPost = existing.lateCheckoutRequest.feeMinor;
  } else if (payload.applyLateCheckoutFee) {
    lateFeeToPost = settings['frontDesk.lateCheckoutFeeMinor'] ?? 5000;
  }

  if (payload.waiveLateCheckoutFee && lateFeeToPost > 0) {
    if (!req.user.permissions?.includes('billing.override')) {
      throw new ForbiddenError(
        'Manager permission (billing.override) is required to waive late checkout fee'
      );
    }
    if (!payload.lateFeeWaiveReason?.trim()) {
      throw new ValidationError('Provide a reason when waiving late checkout fee');
    }
    lateFeeToPost = 0;
  }

  let preCheckFolio = await ensureFolioForBooking({
    booking: existing,
    branch,
    actorId: req.user.id,
    extraCharges:
      lateFeeToPost > 0
        ? [
            {
              category: 'Penalty',
              description: 'Late check-out fee',
              quantity: 1,
              unitPriceMinor: lateFeeToPost,
              sourceType: 'late_checkout',
              sourceRef: String(existing._id),
            },
          ]
        : [],
  });

  const liveBalanceMinor = preCheckFolio.balanceMinor || 0;
  if (liveBalanceMinor > 0) {
    if (!payload.overrideBalance) {
      throw new ConflictError(
        `Check-out blocked: unpaid folio balance of ${formatMoney(liveBalanceMinor, preCheckFolio.currency)} must be settled first`
      );
    }
    if (!req.user.permissions?.includes('billing.override')) {
      throw new ForbiddenError(
        'Manager permission (billing.override) is required to check out with an unpaid balance'
      );
    }
    if (!payload.overrideReason || payload.overrideReason.trim().length < 3) {
      throw new ValidationError(
        'A manager override reason is required to check out with an unpaid balance'
      );
    }
  }

  const assignedRoomIds = collectAllAssignedRoomIds(existing);
  const rooms = assignedRoomIds.length
    ? await Room.find({ _id: { $in: assignedRoomIds }, branch: existing.branch }).lean()
    : [];
  const roomMap = new Map(rooms.map((r) => [String(r._id), r]));
  const transitionedRooms = [];

  const session = await mongoose.startSession();
  let finalFolio = null;
  try {
    await session.withTransaction(async () => {
      const booking = await Booking.findById(id).session(session);
      if (!booking || booking.status !== 'Checked-in') {
        throw new ConflictError('Reservation is no longer Checked-in');
      }

      for (const rid of assignedRoomIds) {
        const prevRoom = roomMap.get(rid);
        if (!prevRoom || prevRoom.status !== 'Occupied') continue;
        const updatedRoom = await Room.findOneAndUpdate(
          { _id: rid, status: 'Occupied' },
          {
            $set: { status: 'Dirty' },
            $push: {
              statusHistory: {
                fromStatus: 'Occupied',
                toStatus: 'Dirty',
                changedBy: req.user.id,
                reason: `Checked out ${booking.reference}`,
                changedAt: now,
              },
            },
          },
          { session, new: true }
        );
        if (updatedRoom) {
          transitionedRooms.push({
            roomId: updatedRoom._id,
            roomNumber: updatedRoom.roomNumber,
            roomTypeId: updatedRoom.roomType,
            fromStatus: 'Occupied',
            toStatus: 'Dirty',
            reason: `Checked out ${booking.reference}`,
            changedAt: now,
          });
        }
      }

      finalFolio = await Folio.findById(preCheckFolio._id).session(session);
      finalFolio = await recalculateFolioTotals(finalFolio, session);
      if (finalFolio.balanceMinor <= 0) {
        finalFolio.status = 'Settled';
        finalFolio.settledAt = finalFolio.settledAt || now;
        await finalFolio.save({ session });
      }

      booking.status = 'Checked-out';
      booking.checkedOutAt = now;
      booking.checkOutDetails = {
        checkedOutBy: req.user.id,
        keysReturnedCount: payload.keysReturnedCount ?? 0,
        keysReturnedAt: now,
        keysReturnNotes: payload.keysReturnNotes || '',
        lateCheckoutFeeMinor: lateFeeToPost,
        unpaidBalanceOverride: Boolean(liveBalanceMinor > 0 && payload.overrideBalance),
        unpaidBalanceOverrideBy:
          liveBalanceMinor > 0 && payload.overrideBalance ? req.user.id : null,
        unpaidBalanceOverrideReason:
          liveBalanceMinor > 0 && payload.overrideBalance ? payload.overrideReason.trim() : '',
        unpaidBalanceAtCheckoutMinor: liveBalanceMinor,
        feedbackRequestSent: payload.sendFeedbackRequest !== false,
        feedbackRequestScheduledAt: payload.sendFeedbackRequest !== false ? now : null,
      };
      booking.statusHistory.push({
        fromStatus: 'Checked-in',
        toStatus: 'Checked-out',
        changedBy: req.user.id,
        reason:
          liveBalanceMinor > 0 && payload.overrideBalance
            ? `Checked out with manager balance override (${payload.overrideReason.trim()})`
            : 'Checked out & folio reviewed',
        changedAt: now,
      });
      await booking.save({ session });
    });
  } finally {
    await session.endSession();
  }

  await emitRoomTransitionEffects(req, existing.branch, transitionedRooms, existing.reference);

  await audit(
    req,
    'booking.checkout',
    'Booking',
    { status: 'Checked-in' },
    {
      status: 'Checked-out',
      folioNumber: finalFolio?.folioNumber,
      balanceAtCheckoutMinor: liveBalanceMinor,
      keysReturnedCount: payload.keysReturnedCount ?? 0,
      feedbackRequestSent: payload.sendFeedbackRequest !== false,
    },
    String(existing._id)
  );

  if (liveBalanceMinor > 0 && payload.overrideBalance) {
    await audit(
      req,
      'checkout.balance_override',
      'Booking',
      { balanceMinor: liveBalanceMinor },
      {
        overrideBy: req.user.id,
        reason: payload.overrideReason.trim(),
        unpaidBalanceMinor: liveBalanceMinor,
      },
      String(existing._id)
    );
  }

  await emitDomainEvent(DOMAIN_EVENTS.BOOKING_CHECKED_OUT, {
    branchId: String(existing.branch),
    bookingId: String(existing._id),
    reference: existing.reference,
    guestId: String(existing.guest),
    folioId: String(finalFolio._id),
    roomIds: transitionedRooms.map((r) => String(r.roomId)),
    checkedOutAt: now.toISOString(),
  });

  for (const r of transitionedRooms) {
    await emitDomainEvent(DOMAIN_EVENTS.HOUSEKEEPING_TASK_REQUESTED, {
      branchId: String(existing.branch),
      roomId: String(r.roomId),
      roomNumber: r.roomNumber,
      taskType: 'CheckoutClean',
      priority: 'High',
      bookingId: String(existing._id),
      reference: existing.reference,
      requestedAt: now.toISOString(),
    });
  }

  if (payload.sendFeedbackRequest !== false) {
    await emitDomainEvent(DOMAIN_EVENTS.FEEDBACK_REQUEST_SCHEDULED, {
      branchId: String(existing.branch),
      bookingId: String(existing._id),
      guestId: String(existing.guest),
      reference: existing.reference,
      scheduledAt: now.toISOString(),
    });
  }

  await emitDomainEvent(DOMAIN_EVENTS.LOYALTY_ACCRUAL_EARNED, {
    branchId: String(existing.branch),
    bookingId: String(existing._id),
    guestId: String(existing.guest),
    eligibleSpendMinor:
      finalFolio.chargesTotalMinor || existing.priceSnapshot?.grandTotalMinor || 0,
    currency: finalFolio.currency || branch?.currency || 'USD',
    checkedOutAt: now.toISOString(),
  });

  emitToBranch(existing.branch, 'reservation:updated', {
    branchId: String(existing.branch),
    bookingId: String(existing._id),
    action: 'checked_out',
  });

  return {
    booking: await getBookingPopulated(existing._id),
    folio: finalFolio.toObject(),
  };
}

export async function requestLateCheckout(req, id, { requestedTime, reason = '' }) {
  const booking = await Booking.findById(id);
  if (!booking || booking.isDeleted) throw new NotFoundError('Reservation not found');
  ensureBranchAccess(req, booking.branch);

  if (booking.status !== 'Checked-in') {
    throw new ConflictError('Late checkout requests apply only to Checked-in stays');
  }

  const settingsRes = await getEffectiveSettings(booking.branch);
  const feeMinor = settingsRes.resolved?.['frontDesk.lateCheckoutFeeMinor'] ?? 5000;

  booking.lateCheckoutRequest = {
    status: 'Pending',
    requestedTime,
    feeMinor,
    reason,
    requestedBy: req.user.id,
    requestedAt: new Date(),
  };
  await booking.save();

  await audit(
    req,
    'front_desk.late_checkout_request',
    'Booking',
    null,
    { requestedTime, feeMinor, reason },
    String(booking._id)
  );
  emitToBranch(booking.branch, 'reservation:updated', {
    branchId: String(booking.branch),
    bookingId: String(booking._id),
    action: 'late_checkout_requested',
  });
  const popLateReq = await getBookingPopulated(id);
  await emitDomainEvent(DOMAIN_EVENTS.LATE_CHECKOUT_REQUESTED, {
    branchId: String(booking.branch),
    bookingId: String(booking._id),
    reference: booking.reference,
    requestedTime,
    guestName: popLateReq.guest
      ? `${popLateReq.guest.firstName || ''} ${popLateReq.guest.lastName || ''}`.trim()
      : '',
  });

  return { booking: popLateReq };
}

export async function decideLateCheckout(req, id, payload) {
  const booking = await Booking.findById(id);
  if (!booking || booking.isDeleted) throw new NotFoundError('Reservation not found');
  ensureBranchAccess(req, booking.branch);

  if (booking.status !== 'Checked-in') {
    throw new ConflictError('Only Checked-in stays can resolve late checkout requests');
  }

  const branch = await Branch.findById(booking.branch).lean();
  const settingsRes = await getEffectiveSettings(booking.branch);
  const defaultFee = settingsRes.resolved?.['frontDesk.lateCheckoutFeeMinor'] ?? 5000;
  let finalFeeMinor =
    payload.decision === 'Approved'
      ? (payload.feeMinor ?? booking.lateCheckoutRequest?.feeMinor ?? defaultFee)
      : 0;

  if (payload.decision === 'Approved' && payload.waiveFee) {
    if (!req.user.permissions?.includes('billing.override')) {
      throw new ForbiddenError(
        'Manager permission (billing.override) is required to waive late checkout fee'
      );
    }
    finalFeeMinor = 0;
  }

  booking.lateCheckoutRequest = {
    ...(booking.lateCheckoutRequest?.toObject?.() || booking.lateCheckoutRequest || {}),
    status: payload.decision,
    feeMinor: finalFeeMinor,
    reviewedBy: req.user.id,
    reviewedAt: new Date(),
    reviewNotes: payload.reviewNotes || '',
  };
  await booking.save();

  let folio = null;
  if (payload.decision === 'Approved' && finalFeeMinor > 0) {
    folio = await ensureFolioForBooking({
      booking,
      branch,
      actorId: req.user.id,
      extraCharges: [
        {
          category: 'Penalty',
          description: `Approved late check-out (${booking.lateCheckoutRequest.requestedTime || 'Extended'})`,
          quantity: 1,
          unitPriceMinor: finalFeeMinor,
          sourceType: 'late_checkout',
          sourceRef: String(booking._id),
        },
      ],
    });
  }

  await audit(
    req,
    'front_desk.late_checkout_decision',
    'Booking',
    null,
    { decision: payload.decision, feeMinor: finalFeeMinor, reviewNotes: payload.reviewNotes },
    String(booking._id)
  );
  emitToBranch(booking.branch, 'reservation:updated', {
    branchId: String(booking.branch),
    bookingId: String(booking._id),
    action: 'late_checkout_decided',
  });
  await emitDomainEvent(DOMAIN_EVENTS.LATE_CHECKOUT_DECIDED, {
    branchId: String(booking.branch),
    bookingId: String(booking._id),
    guestId: String(booking.guest),
    reference: booking.reference,
    decision: payload.decision,
  });

  return { booking: await getBookingPopulated(id), folio: folio?.toObject?.() || null };
}

export async function changeRoomDuringStay(req, id, payload) {
  const existing = await Booking.findById(id);
  if (!existing || existing.isDeleted) throw new NotFoundError('Reservation not found');
  ensureBranchAccess(req, existing.branch);

  if (existing.status !== 'Checked-in') {
    throw new ConflictError('Room change is only supported for Checked-in reservations');
  }

  const branch = await Branch.findById(existing.branch).lean();
  const tz = branch.timezone || 'UTC';
  const now = new Date();
  const todayDay = toBranchCalendarDay(now, tz);
  const checkOutDay = toBranchCalendarDay(existing.checkOut, tz);

  let fromRoomId = payload.fromRoomId ? String(payload.fromRoomId) : null;
  let lineIndex = existing.lines.findIndex((l) =>
    fromRoomId
      ? (l.assignedRooms || []).some((r) => String(r) === fromRoomId)
      : (l.assignedRooms || []).length > 0
  );
  if (lineIndex < 0) throw new NotFoundError('Assigned room not found on this stay');

  const line = existing.lines[lineIndex];
  if (!fromRoomId) {
    fromRoomId = String(line.assignedRooms[0]);
  }
  const targetRoomId = String(payload.targetRoomId);
  if (fromRoomId === targetRoomId) {
    throw new ValidationError('Target room is already assigned to this stay');
  }

  const [fromRoom, targetRoom] = await Promise.all([
    Room.findOne({ _id: fromRoomId, branch: existing.branch })
      .populate('roomType', 'name code')
      .lean(),
    Room.findOne({
      _id: targetRoomId,
      branch: existing.branch,
      isActive: true,
      isArchived: { $ne: true },
    })
      .populate('roomType', 'name code')
      .lean(),
  ]);

  if (!fromRoom || !targetRoom) {
    throw new NotFoundError('Source or target room was not found in this branch');
  }
  if (!READY_ROOM_STATUSES.includes(targetRoom.status)) {
    throw new ConflictError(
      `Room ${targetRoom.roomNumber} is currently "${targetRoom.status}"; only Ready or Available rooms can receive an in-house room transfer`
    );
  }

  const ooo = (targetRoom.outOfOrderBlocks || []).find(
    (b) => b.status !== 'Cancelled' && rangesOverlap(todayDay, checkOutDay, b.startDate, b.endDate)
  );
  if (ooo) {
    throw new ConflictError(`Room ${targetRoom.roomNumber} has an active out-of-order block`);
  }

  const overlapBooking = await Booking.findOne({
    _id: { $ne: existing._id },
    branch: existing.branch,
    isDeleted: false,
    status: { $in: ACTIVE_ALLOCATED_STATUSES },
    checkIn: { $lt: checkOutDay },
    checkOut: { $gt: todayDay },
    'lines.assignedRooms': targetRoom._id,
  })
    .select('reference')
    .lean();
  if (overlapBooking) {
    throw new ConflictError(
      `Room ${targetRoom.roomNumber} conflicts with reservation ${overlapBooking.reference}`
    );
  }

  const oldRoomTypeId = String(fromRoom.roomType?._id || fromRoom.roomType);
  const newRoomTypeId = String(targetRoom.roomType?._id || targetRoom.roomType);
  const categoryChanged = oldRoomTypeId !== newRoomTypeId;
  if (categoryChanged && (line.quantity || 1) > 1) {
    throw new ConflictError(
      'Cannot change room category on a multi-room line via single room transfer'
    );
  }

  let priceDeltaMinor = 0;
  const remainingNights = countNights(todayDay, checkOutDay, tz);
  const guest = await GuestProfile.findById(existing.guest).select('vipTier').lean();
  const loyaltyTier = guest?.vipTier && guest.vipTier !== 'None' ? guest.vipTier : null;

  if (categoryChanged && remainingNights > 0 && !payload.complimentaryUpgrade) {
    const [oldRemQuote, newRemQuote] = await Promise.all([
      pricingService.quote({
        branchId: existing.branch,
        roomTypeId: oldRoomTypeId,
        ratePlanId: line.ratePlan || null,
        checkIn: todayDay,
        checkOut: checkOutDay,
        adults: line.adults || existing.adults,
        children: line.children ?? existing.children ?? 0,
        quantity: 1,
        loyaltyTier,
      }),
      pricingService.quote({
        branchId: existing.branch,
        roomTypeId: newRoomTypeId,
        ratePlanId: line.ratePlan || null,
        checkIn: todayDay,
        checkOut: checkOutDay,
        adults: line.adults || existing.adults,
        children: line.children ?? existing.children ?? 0,
        quantity: 1,
        loyaltyTier,
      }),
    ]);
    priceDeltaMinor =
      (newRemQuote.totals?.grandTotalMinor || 0) - (oldRemQuote.totals?.grandTotalMinor || 0);
  }

  const remainingNightDates = getNightDates(todayDay, checkOutDay, tz);
  if (categoryChanged && remainingNightDates.length > 0) {
    const settingsRes = await getEffectiveSettings(existing.branch);
    await ensureAllocationsForNights({
      branchId: existing.branch,
      roomTypeIds: [newRoomTypeId, oldRoomTypeId],
      nightDates: remainingNightDates,
      overbookingBuffer: settingsRes.resolved?.['booking.overbookingBuffer'] ?? 0,
    });
  }

  const transitionedRooms = [];
  let folio = null;

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const booking = await Booking.findById(id).session(session);
      if (!booking || booking.status !== 'Checked-in') {
        throw new ConflictError('Booking is no longer Checked-in');
      }

      if (categoryChanged && remainingNightDates.length > 0) {
        await releaseLinesInventory({
          branchId: booking.branch,
          lines: [{ roomType: oldRoomTypeId, quantity: 1 }],
          nightDates: remainingNightDates,
          field: 'booked',
          session,
        });
        await reserveLinesInventory({
          branchId: booking.branch,
          lines: [{ roomType: newRoomTypeId, quantity: 1 }],
          nightDates: remainingNightDates,
          field: 'booked',
          session,
        });
        booking.lines[lineIndex].roomType = targetRoom.roomType._id;
      }

      const oldUpdated = await Room.findOneAndUpdate(
        { _id: fromRoomId, status: 'Occupied' },
        {
          $set: { status: 'Dirty' },
          $push: {
            statusHistory: {
              fromStatus: 'Occupied',
              toStatus: 'Dirty',
              changedBy: req.user.id,
              reason: `Room change ${booking.reference} -> ${targetRoom.roomNumber}`,
              changedAt: now,
            },
          },
        },
        { session, new: true }
      );
      if (oldUpdated) {
        transitionedRooms.push({
          roomId: oldUpdated._id,
          roomNumber: oldUpdated.roomNumber,
          roomTypeId: oldRoomTypeId,
          fromStatus: 'Occupied',
          toStatus: 'Dirty',
          reason: `Room transfer out (${booking.reference})`,
          changedAt: now,
        });
      }

      const newUpdated = await Room.findOneAndUpdate(
        { _id: targetRoomId, status: { $in: READY_ROOM_STATUSES }, isArchived: { $ne: true } },
        {
          $set: { status: 'Occupied' },
          $push: {
            statusHistory: {
              fromStatus: targetRoom.status,
              toStatus: 'Occupied',
              changedBy: req.user.id,
              reason: `Room change ${booking.reference} <- ${fromRoom.roomNumber}`,
              changedAt: now,
            },
          },
        },
        { session, new: true }
      );
      if (!newUpdated) {
        throw new ConflictError(`Room ${targetRoom.roomNumber} is no longer Ready or Available`);
      }
      transitionedRooms.push({
        roomId: newUpdated._id,
        roomNumber: newUpdated.roomNumber,
        roomTypeId: newRoomTypeId,
        fromStatus: targetRoom.status,
        toStatus: 'Occupied',
        reason: `Room transfer in (${booking.reference})`,
        changedAt: now,
      });

      booking.lines[lineIndex].assignedRooms = booking.lines[lineIndex].assignedRooms.map((rid) =>
        String(rid) === fromRoomId ? targetRoom._id : rid
      );
      if (priceDeltaMinor !== 0) {
        booking.priceSnapshot.grandTotalMinor = Math.max(
          0,
          (booking.priceSnapshot.grandTotalMinor || 0) + priceDeltaMinor
        );
      }

      const noteText = `Room change ${fromRoom.roomNumber} -> ${targetRoom.roomNumber} (${payload.reason.trim()})${payload.complimentaryUpgrade ? ' [Complimentary Upgrade]' : ''}`;
      booking.staffNotes.push({ author: req.user.id, note: noteText, createdAt: now });
      booking.statusHistory.push({
        fromStatus: 'Checked-in',
        toStatus: 'Checked-in',
        changedBy: req.user.id,
        reason: noteText,
        changedAt: now,
      });

      folio = await ensureFolioForBooking({
        booking,
        branch,
        actorId: req.user.id,
        session,
        extraCharges: [
          {
            category: priceDeltaMinor !== 0 ? 'Room' : 'Adjustment',
            description: noteText,
            quantity: 1,
            unitPriceMinor: priceDeltaMinor,
            sourceType: 'room_change',
            sourceRef: `${booking._id}:${fromRoomId}:${targetRoomId}:${now.getTime()}`,
          },
        ],
      });

      await booking.save({ session });
    });
  } finally {
    await session.endSession();
  }

  await emitRoomTransitionEffects(req, existing.branch, transitionedRooms, existing.reference);

  await audit(
    req,
    'booking.room_change',
    'Booking',
    { room: fromRoom.roomNumber },
    { room: targetRoom.roomNumber, priceDeltaMinor, reason: payload.reason.trim() },
    String(existing._id)
  );

  const hkEvents = [
    {
      roomId: String(fromRoom._id),
      roomNumber: fromRoom.roomNumber,
      taskType: 'CheckoutClean',
      reason: `Vacated during in-house transfer (${existing.reference})`,
    },
    {
      roomId: String(targetRoom._id),
      roomNumber: targetRoom.roomNumber,
      taskType: 'Stayover',
      reason: `Occupied via in-house transfer (${existing.reference})`,
    },
  ];
  for (const hk of hkEvents) {
    await emitDomainEvent(DOMAIN_EVENTS.HOUSEKEEPING_TASK_REQUESTED, {
      branchId: String(existing.branch),
      ...hk,
      bookingId: String(existing._id),
      reference: existing.reference,
      requestedAt: now.toISOString(),
    });
  }

  await emitDomainEvent(DOMAIN_EVENTS.BOOKING_ROOM_CHANGED, {
    branchId: String(existing.branch),
    bookingId: String(existing._id),
    fromRoomId,
    toRoomId: targetRoomId,
    priceDeltaMinor,
  });

  emitToBranch(existing.branch, 'reservation:updated', {
    branchId: String(existing.branch),
    bookingId: String(existing._id),
    action: 'room_changed',
  });

  return {
    booking: await getBookingPopulated(existing._id),
    folio: folio.toObject(),
    priceDeltaMinor,
    housekeepingEvents: hkEvents,
  };
}

export async function extendStayDuringStay(req, id, { newCheckOut, reason = '' }) {
  const existing = await Booking.findById(id);
  if (!existing || existing.isDeleted) throw new NotFoundError('Reservation not found');
  ensureBranchAccess(req, existing.branch);

  if (existing.status !== 'Checked-in') {
    throw new ConflictError('Stay extension is only available for Checked-in bookings');
  }

  const branch = await Branch.findById(existing.branch).lean();
  const tz = branch.timezone || 'UTC';
  const oldCheckOutDay = toBranchCalendarDay(existing.checkOut, tz);
  const newCheckOutDay = toBranchCalendarDay(newCheckOut, tz);

  if (newCheckOutDay.getTime() <= oldCheckOutDay.getTime()) {
    throw new ValidationError('Extended check-out date must be after the current check-out date');
  }

  const extraNightDates = getNightDates(oldCheckOutDay, newCheckOutDay, tz);
  const settingsRes = await getEffectiveSettings(existing.branch);
  const settings = settingsRes.resolved || {};
  const guest = await GuestProfile.findById(existing.guest).select('vipTier').lean();

  const linesInput = existing.lines.map((l) => ({
    roomTypeId: String(l.roomType),
    quantity: l.quantity || 1,
    ratePlanId: l.ratePlan ? String(l.ratePlan) : null,
    adults: l.adults || existing.adults,
    children: l.children ?? existing.children ?? 0,
  }));

  const quoted = await validateStayAndQuoteLines({
    branch,
    settings,
    checkIn: existing.checkIn,
    checkOut: newCheckOutDay,
    linesInput,
    companyCode: existing.companyCode || null,
    loyaltyTier: guest?.vipTier && guest.vipTier !== 'None' ? guest.vipTier : null,
    guestId: existing.guest,
    extras: existing.extras || [],
    now: new Date(Math.min(Date.now(), new Date(existing.checkIn).getTime())),
  });

  const assignedRoomIds = collectAllAssignedRoomIds(existing);
  if (assignedRoomIds.length > 0) {
    const rooms = await Room.find({ _id: { $in: assignedRoomIds } }).lean();
    for (const r of rooms) {
      const ooo = (r.outOfOrderBlocks || []).find(
        (b) =>
          b.status !== 'Cancelled' &&
          rangesOverlap(oldCheckOutDay, newCheckOutDay, b.startDate, b.endDate)
      );
      if (ooo) {
        throw new ConflictError(
          `Room ${r.roomNumber} has an out-of-order block during extended dates`
        );
      }
    }
    for (let i = 0; i < existing.lines.length; i += 1) {
      const rids = (existing.lines[i].assignedRooms || []).map(String);
      if (rids.length > 0) {
        await validateRoomsForAssignment({
          branchId: existing.branch,
          roomTypeId: existing.lines[i].roomType,
          roomIds: rids,
          checkIn: oldCheckOutDay,
          checkOut: newCheckOutDay,
          excludeBookingId: existing._id,
          bookingStatus: 'Confirmed',
        });
        quoted.linesForModel[i].assignedRooms = rids;
      }
    }
  }

  await ensureAllocationsForNights({
    branchId: existing.branch,
    roomTypeIds: quoted.roomTypeIds,
    nightDates: extraNightDates,
    overbookingBuffer: settings['booking.overbookingBuffer'] ?? 0,
  });

  const oldTotal = existing.priceSnapshot?.grandTotalMinor || 0;
  const newTotal = quoted.priceSnapshot.grandTotalMinor;
  const deltaMinor = newTotal - oldTotal;
  const now = new Date();
  let folio = null;

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const booking = await Booking.findById(id).session(session);
      if (!booking || booking.status !== 'Checked-in') {
        throw new ConflictError('Booking is no longer Checked-in');
      }

      await reserveLinesInventory({
        branchId: booking.branch,
        lines: quoted.linesForModel,
        nightDates: extraNightDates,
        field: 'booked',
        session,
      });

      booking.checkOut = quoted.checkOutDay;
      booking.nights = quoted.nights;
      booking.lines = quoted.linesForModel;
      booking.priceSnapshot = quoted.priceSnapshot;
      booking.statusHistory.push({
        fromStatus: 'Checked-in',
        toStatus: 'Checked-in',
        changedBy: req.user.id,
        reason: `Extended stay to ${newCheckOutDay.toISOString().slice(0, 10)}${reason ? `: ${reason}` : ''}`,
        changedAt: now,
      });

      folio = await ensureFolioForBooking({
        booking,
        branch,
        actorId: req.user.id,
        session,
        extraCharges:
          deltaMinor !== 0
            ? [
                {
                  category: 'Room',
                  description: `Stay extension (+${extraNightDates.length} night${extraNightDates.length === 1 ? '' : 's'} to ${newCheckOutDay.toISOString().slice(0, 10)})`,
                  quantity: 1,
                  unitPriceMinor: deltaMinor,
                  sourceType: 'stay_extension',
                  sourceRef: `${booking._id}:${newCheckOutDay.toISOString().slice(0, 10)}:${now.getTime()}`,
                },
              ]
            : [],
      });

      await booking.save({ session });
    });
  } finally {
    await session.endSession();
  }

  await audit(
    req,
    'booking.extend_stay',
    'Booking',
    { checkOut: oldCheckOutDay.toISOString().slice(0, 10), grandTotalMinor: oldTotal },
    { checkOut: newCheckOutDay.toISOString().slice(0, 10), grandTotalMinor: newTotal, deltaMinor },
    String(existing._id)
  );
  emitToBranch(existing.branch, 'reservation:updated', {
    branchId: String(existing.branch),
    bookingId: String(existing._id),
    action: 'stay_extended',
  });

  return {
    booking: await getBookingPopulated(existing._id),
    folio: folio.toObject(),
    deltaMinor,
  };
}

export async function processEarlyDeparture(req, id, payload) {
  const existing = await Booking.findById(id);
  if (!existing || existing.isDeleted) throw new NotFoundError('Reservation not found');
  ensureBranchAccess(req, existing.branch);

  if (existing.status !== 'Checked-in') {
    throw new ConflictError('Early departure adjustment applies only to Checked-in stays');
  }

  const branch = await Branch.findById(existing.branch).lean();
  const tz = branch.timezone || 'UTC';
  const now = new Date();
  const todayDay = toBranchCalendarDay(now, tz);
  const checkInDay = toBranchCalendarDay(existing.checkIn, tz);
  const oldCheckOutDay = toBranchCalendarDay(existing.checkOut, tz);
  const newCheckOutDay = toBranchCalendarDay(payload.newCheckOut, tz);

  if (newCheckOutDay.getTime() >= oldCheckOutDay.getTime()) {
    throw new ValidationError('Early departure date must be before the scheduled check-out date');
  }
  if (newCheckOutDay.getTime() < todayDay.getTime()) {
    throw new ValidationError('Early departure date cannot be in the past');
  }
  if (countNights(checkInDay, newCheckOutDay, tz) < 1) {
    throw new ValidationError(
      'At least 1 night must remain; use direct check-out for same-day departure'
    );
  }

  let penaltyFeeMinor = payload.earlyDepartureFeeMinor || 0;
  if (payload.waiveFee && penaltyFeeMinor > 0) {
    if (!req.user.permissions?.includes('billing.override')) {
      throw new ForbiddenError(
        'Manager permission (billing.override) is required to waive early departure fee'
      );
    }
    penaltyFeeMinor = 0;
  }

  const settingsRes = await getEffectiveSettings(existing.branch);
  const settings = settingsRes.resolved || {};
  const guest = await GuestProfile.findById(existing.guest).select('vipTier').lean();

  const linesInput = existing.lines.map((l) => ({
    roomTypeId: String(l.roomType),
    quantity: l.quantity || 1,
    ratePlanId: l.ratePlan ? String(l.ratePlan) : null,
    adults: l.adults || existing.adults,
    children: l.children ?? existing.children ?? 0,
  }));

  const quoted = await validateStayAndQuoteLines({
    branch,
    settings,
    checkIn: checkInDay,
    checkOut: newCheckOutDay,
    linesInput,
    companyCode: existing.companyCode || null,
    loyaltyTier: guest?.vipTier && guest.vipTier !== 'None' ? guest.vipTier : null,
    guestId: existing.guest,
    extras: existing.extras || [],
    now: new Date(Math.min(Date.now(), checkInDay.getTime())),
  });

  for (let i = 0; i < existing.lines.length; i += 1) {
    quoted.linesForModel[i].assignedRooms = existing.lines[i].assignedRooms || [];
  }

  const unusedNightDates = getNightDates(newCheckOutDay, oldCheckOutDay, tz);
  const oldTotal = existing.priceSnapshot?.grandTotalMinor || 0;
  const newStayTotal = quoted.priceSnapshot.grandTotalMinor;
  const adjustmentDelta = newStayTotal - oldTotal; // usually negative credit

  let folio = null;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const booking = await Booking.findById(id).session(session);
      if (!booking || booking.status !== 'Checked-in') {
        throw new ConflictError('Booking is no longer Checked-in');
      }

      if (unusedNightDates.length > 0) {
        await releaseLinesInventory({
          branchId: booking.branch,
          lines: booking.lines,
          nightDates: unusedNightDates,
          field: 'booked',
          session,
        });
      }

      booking.checkOut = quoted.checkOutDay;
      booking.nights = quoted.nights;
      booking.lines = quoted.linesForModel;
      booking.priceSnapshot = quoted.priceSnapshot;
      booking.statusHistory.push({
        fromStatus: 'Checked-in',
        toStatus: 'Checked-in',
        changedBy: req.user.id,
        reason: `Early departure adjusted to ${newCheckOutDay.toISOString().slice(0, 10)}: ${payload.reason.trim()}`,
        changedAt: now,
      });

      const extraCharges = [];
      if (adjustmentDelta !== 0) {
        extraCharges.push({
          category: 'Adjustment',
          description: `Early departure recalculation (${unusedNightDates.length} unused night${unusedNightDates.length === 1 ? '' : 's'})`,
          quantity: 1,
          unitPriceMinor: adjustmentDelta,
          sourceType: 'early_departure_adj',
          sourceRef: `${booking._id}:${newCheckOutDay.toISOString().slice(0, 10)}:${now.getTime()}`,
        });
      }
      if (penaltyFeeMinor > 0) {
        extraCharges.push({
          category: 'Penalty',
          description: `Early departure fee (${payload.reason.trim()})`,
          quantity: 1,
          unitPriceMinor: penaltyFeeMinor,
          sourceType: 'early_departure_fee',
          sourceRef: `${booking._id}:${now.getTime()}`,
        });
      }

      folio = await ensureFolioForBooking({
        booking,
        branch,
        actorId: req.user.id,
        session,
        extraCharges,
      });

      await booking.save({ session });
    });
  } finally {
    await session.endSession();
  }

  await audit(
    req,
    'booking.early_departure',
    'Booking',
    { checkOut: oldCheckOutDay.toISOString().slice(0, 10), grandTotalMinor: oldTotal },
    {
      checkOut: newCheckOutDay.toISOString().slice(0, 10),
      recalculatedTotalMinor: newStayTotal,
      adjustmentDelta,
      penaltyFeeMinor,
      reason: payload.reason.trim(),
    },
    String(existing._id)
  );
  emitToBranch(existing.branch, 'reservation:updated', {
    branchId: String(existing.branch),
    bookingId: String(existing._id),
    action: 'early_departure',
  });

  return {
    booking: await getBookingPopulated(existing._id),
    folio: folio.toObject(),
    adjustmentDelta,
    penaltyFeeMinor,
  };
}

export async function listShiftHandovers(req, query = {}) {
  const branch = await resolveStaffBranch(req, query.branchId);
  const filter = { branch: branch._id };
  if (query.status) filter.status = query.status;

  const items = await ShiftHandover.find(filter)
    .populate('outgoingStaff', 'firstName lastName email')
    .populate('incomingStaff', 'firstName lastName email')
    .populate('acknowledgedBy', 'firstName lastName email')
    .sort({ handedOverAt: -1 })
    .limit(50)
    .lean();

  return { items, branch };
}

export async function createShiftHandover(req, payload) {
  const branch = await resolveStaffBranch(req, payload.branchId);
  const tz = branch.timezone || 'UTC';
  const todayDay = toBranchCalendarDay(new Date(), tz);
  const nextDay = new Date(todayDay.getTime() + MS_PER_DAY);

  const [arrivalsPending, departuresPending, inHouseCount, pendingLateCheckouts] =
    await Promise.all([
      Booking.countDocuments({
        branch: branch._id,
        isDeleted: false,
        status: { $in: ['Confirmed', 'Pending'] },
        checkIn: { $gte: todayDay, $lt: nextDay },
      }),
      Booking.countDocuments({
        branch: branch._id,
        isDeleted: false,
        status: 'Checked-in',
        checkOut: { $lte: nextDay },
      }),
      Booking.countDocuments({
        branch: branch._id,
        isDeleted: false,
        status: 'Checked-in',
      }),
      Booking.countDocuments({
        branch: branch._id,
        isDeleted: false,
        status: 'Checked-in',
        'lateCheckoutRequest.status': 'Pending',
      }),
    ]);

  const handover = await ShiftHandover.create({
    branch: branch._id,
    shiftName: payload.shiftName,
    outgoingStaff: req.user.id,
    notes: payload.notes.trim(),
    openIssuesCount: payload.openIssuesCount ?? 0,
    status: 'Pending',
    snapshot: { arrivalsPending, departuresPending, inHouseCount, pendingLateCheckouts },
    handedOverAt: new Date(),
  });

  const populated = await ShiftHandover.findById(handover._id)
    .populate('outgoingStaff', 'firstName lastName email')
    .lean();

  await audit(
    req,
    'front_desk.handover_create',
    'ShiftHandover',
    null,
    { shiftName: handover.shiftName, openIssuesCount: handover.openIssuesCount },
    String(handover._id)
  );
  await emitDomainEvent(DOMAIN_EVENTS.HANDOVER_CREATED, {
    branchId: String(branch._id),
    handoverId: String(handover._id),
    shiftName: handover.shiftName,
    outgoingStaff: req.user.id,
  });

  return { handover: populated };
}

export async function acknowledgeShiftHandover(req, id, { acknowledgementNotes = '' }) {
  const handover = await ShiftHandover.findById(id);
  if (!handover) throw new NotFoundError('Shift handover record not found');
  ensureBranchAccess(req, handover.branch);

  if (handover.status === 'Acknowledged') {
    throw new ConflictError('This shift handover has already been acknowledged');
  }
  if (String(handover.outgoingStaff) === String(req.user.id)) {
    throw new ForbiddenError(
      'Handover must be acknowledged by the incoming receptionist or another staff member'
    );
  }

  handover.status = 'Acknowledged';
  handover.incomingStaff = req.user.id;
  handover.acknowledgedBy = req.user.id;
  handover.acknowledgedAt = new Date();
  handover.acknowledgementNotes = String(acknowledgementNotes || '').trim();
  await handover.save();

  const populated = await ShiftHandover.findById(handover._id)
    .populate('outgoingStaff', 'firstName lastName email')
    .populate('incomingStaff', 'firstName lastName email')
    .populate('acknowledgedBy', 'firstName lastName email')
    .lean();

  await audit(
    req,
    'front_desk.handover_acknowledge',
    'ShiftHandover',
    { status: 'Pending' },
    { status: 'Acknowledged', acknowledgedBy: req.user.id },
    String(handover._id)
  );
  await emitDomainEvent(DOMAIN_EVENTS.HANDOVER_ACKNOWLEDGED, {
    branchId: String(handover.branch),
    handoverId: String(handover._id),
    acknowledgedBy: req.user.id,
  });

  return { handover: populated };
}
