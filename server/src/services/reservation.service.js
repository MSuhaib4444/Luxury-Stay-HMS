import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  Booking,
  Branch,
  GuestProfile,
  InventoryHold,
  PaymentIntent,
  RatePlan,
  Room,
  RoomAllocation,
  RoomType,
} from '../models/index.js';
import * as pricingService from './pricing.service.js';
import { computeExtrasQuote } from './extras.service.js';
import { getEffectiveSettings } from './settings.service.js';
import { nextSequence } from './sequence.service.js';
import {
  sendBookingCancellationEmail,
  sendBookingConfirmationEmail,
  sendBookingModificationEmail,
} from './reservationEmail.service.js';
import { ensureBranchAccess, resolveBranchForRequest } from './roomType.service.js';
import { DOMAIN_EVENTS, emitDomainEvent } from '../events/domainEvents.js';
import { emitToBranch } from '../sockets/index.js';
import { audit } from '../utils/audit.js';
import { countNights, getNightDates, rangesOverlap, toBranchCalendarDay } from '../utils/dates.js';
import { calcPercent } from '../utils/money.js';
import { buildListQuery } from '../utils/query.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../utils/errors.js';

export const BOOKING_STATUS_TRANSITIONS = {
  Pending: ['Confirmed', 'Cancelled'],
  Confirmed: ['Checked-in', 'Cancelled', 'No-show'],
  'Checked-in': ['Checked-out'],
  'Checked-out': [],
  Cancelled: [],
  'No-show': [],
};

export const ACTIVE_ALLOCATED_STATUSES = ['Pending', 'Confirmed', 'Checked-in'];

export function shortYear(date = new Date()) {
  return String(date.getUTCFullYear()).slice(-2);
}

export function assertBookingAccess(req, booking) {
  if (!req?.user) return;
  if (req.user.roleName === 'Guest') {
    const guestId = req.user.guestProfile ? String(req.user.guestProfile) : '';
    if (!guestId || String(booking.guest?._id || booking.guest) !== guestId) {
      throw new ForbiddenError('Guests can only access their own reservations');
    }
    return;
  }
  ensureBranchAccess(req, booking.branch?._id || booking.branch);
}

export async function ensureAllocationsForNights({
  branchId,
  roomTypeIds,
  nightDates,
  overbookingBuffer = 0,
}) {
  if (!roomTypeIds.length || !nightDates.length) return;

  const existing = await RoomAllocation.find({
    branch: branchId,
    roomType: { $in: roomTypeIds },
    date: { $in: nightDates },
  })
    .select('roomType date')
    .lean();

  const existingKeys = new Set(
    existing.map((a) => `${String(a.roomType)}:${new Date(a.date).toISOString()}`)
  );

  const missingPairs = [];
  for (const rtId of roomTypeIds) {
    for (const d of nightDates) {
      const k = `${String(rtId)}:${d.toISOString()}`;
      if (!existingKeys.has(k)) {
        missingPairs.push({ roomTypeId: rtId, date: d });
      }
    }
  }
  if (missingPairs.length === 0) return;

  const rooms = await Room.find({
    branch: branchId,
    roomType: { $in: roomTypeIds },
    isActive: true,
    isArchived: { $ne: true },
  })
    .select('roomType outOfOrderBlocks')
    .lean();

  const roomsByType = new Map();
  for (const r of rooms) {
    const key = String(r.roomType);
    if (!roomsByType.has(key)) roomsByType.set(key, []);
    roomsByType.get(key).push(r);
  }

  const ops = missingPairs.map(({ roomTypeId, date }) => {
    const typeRooms = roomsByType.get(String(roomTypeId)) || [];
    const nightEnd = new Date(date.getTime() + 86_400_000);
    const oooCount = typeRooms.filter((r) =>
      (r.outOfOrderBlocks || []).some(
        (b) => b.status !== 'Cancelled' && rangesOverlap(date, nightEnd, b.startDate, b.endDate)
      )
    ).length;

    return {
      updateOne: {
        filter: { branch: branchId, roomType: roomTypeId, date },
        update: {
          $setOnInsert: {
            branch: branchId,
            roomType: roomTypeId,
            date,
            totalSellable: typeRooms.length + overbookingBuffer,
            held: 0,
            booked: 0,
            outOfOrder: oooCount,
          },
        },
        upsert: true,
      },
    };
  });

  try {
    await RoomAllocation.bulkWrite(ops, { ordered: false });
  } catch (err) {
    if (err?.code !== 11000 && !String(err?.message || '').includes('E11000')) {
      throw err;
    }
  }
}

async function resolveGuestForBooking(req, payload) {
  if (req.user.roleName === 'Guest') {
    if (!req.user.guestProfile) {
      throw new ForbiddenError('Guest profile is required to book');
    }
    const guest = await GuestProfile.findById(req.user.guestProfile);
    if (!guest || guest.isDeleted) throw new NotFoundError('Guest profile not found');
    return guest;
  }

  if (payload.guestId) {
    const guest = await GuestProfile.findOne({ _id: payload.guestId, isDeleted: false });
    if (!guest) throw new NotFoundError('Guest profile not found');
    return guest;
  }

  const contactEmail = payload.contact?.email?.trim().toLowerCase();
  if (contactEmail) {
    const existing = await GuestProfile.findOne({ email: contactEmail, isDeleted: false });
    if (existing) return existing;
  }

  if (!payload.contact?.firstName || !payload.contact?.lastName) {
    throw new ValidationError('Provide either guestId or contact firstName and lastName', [
      { field: 'guestId', message: 'Guest profile or contact name is required' },
    ]);
  }

  return GuestProfile.create({
    firstName: payload.contact.firstName.trim(),
    lastName: payload.contact.lastName.trim(),
    ...(contactEmail ? { email: contactEmail } : {}),
    phone: payload.contact.phone || '',
  });
}

export function normalizeRequestedLines(payload) {
  if (Array.isArray(payload.lines) && payload.lines.length > 0) {
    return payload.lines.map((l) => ({
      roomTypeId: String(l.roomTypeId || l.roomType),
      quantity: Number(l.quantity || 1),
      ratePlanId: l.ratePlanId || l.ratePlan ? String(l.ratePlanId || l.ratePlan) : null,
      adults: Number(l.adults ?? payload.adults ?? 2),
      children: Number(l.children ?? payload.children ?? 0),
      childAges: l.childAges || payload.childAges,
      assignedRoomIds: Array.isArray(l.assignedRoomIds)
        ? [...new Set(l.assignedRoomIds.map(String))]
        : undefined,
    }));
  }
  return [
    {
      roomTypeId: String(payload.roomTypeId),
      quantity: Number(payload.quantity || 1),
      ratePlanId: payload.ratePlanId ? String(payload.ratePlanId) : null,
      adults: Number(payload.adults ?? 2),
      children: Number(payload.children ?? 0),
      childAges: payload.childAges,
      assignedRoomIds: Array.isArray(payload.assignedRoomIds)
        ? [...new Set(payload.assignedRoomIds.map(String))]
        : undefined,
    },
  ];
}

export async function validateRoomsForAssignment({
  branchId,
  roomTypeId,
  roomIds = [],
  checkIn,
  checkOut,
  excludeBookingId = null,
  bookingStatus = 'Confirmed',
}) {
  const uniqueRoomIds = [...new Set(roomIds.map(String))];
  if (uniqueRoomIds.length === 0) return [];

  const rooms = await Room.find({
    _id: { $in: uniqueRoomIds },
    branch: branchId,
    isActive: true,
    isArchived: { $ne: true },
  }).lean();

  if (rooms.length !== uniqueRoomIds.length) {
    throw new NotFoundError('One or more selected rooms were not found in this branch');
  }

  for (const room of rooms) {
    if (String(room.roomType) !== String(roomTypeId)) {
      throw new ValidationError(`Room ${room.roomNumber} does not match the booked room category`, [
        { field: 'roomIds', message: `Room ${room.roomNumber} has a different room type` },
      ]);
    }

    if (['Maintenance', 'Out of Order'].includes(room.status)) {
      throw new ConflictError(`Room ${room.roomNumber} is currently ${room.status}`);
    }

    if (bookingStatus === 'Checked-in' && !['Available', 'Ready'].includes(room.status)) {
      throw new ConflictError(
        `Room ${room.roomNumber} is currently ${room.status} and cannot receive an in-house move`
      );
    }

    const oooConflict = (room.outOfOrderBlocks || []).find(
      (b) => b.status !== 'Cancelled' && rangesOverlap(checkIn, checkOut, b.startDate, b.endDate)
    );
    if (oooConflict) {
      throw new ConflictError(
        `Room ${room.roomNumber} has an out-of-order block during the stay dates`
      );
    }
  }

  const overlapFilter = {
    branch: branchId,
    isDeleted: false,
    status: { $in: ACTIVE_ALLOCATED_STATUSES },
    checkIn: { $lt: checkOut },
    checkOut: { $gt: checkIn },
    'lines.assignedRooms': { $in: uniqueRoomIds },
  };
  if (excludeBookingId) {
    overlapFilter._id = { $ne: excludeBookingId };
  }

  const overlappingBooking = await Booking.findOne(overlapFilter).select('reference').lean();
  if (overlappingBooking) {
    throw new ConflictError(
      `One or more selected rooms are already assigned to reservation ${overlappingBooking.reference}`
    );
  }

  return rooms;
}

export async function validateStayAndQuoteLines({
  branch,
  settings,
  checkIn,
  checkOut,
  linesInput,
  promoCode,
  companyCode,
  loyaltyTier,
  guestId,
  extras = [],
  now = new Date(),
}) {
  const tz = branch.timezone || 'UTC';
  let nights = 0;
  let nightDates = [];
  try {
    nights = countNights(checkIn, checkOut, tz);
    nightDates = getNightDates(checkIn, checkOut, tz);
  } catch {
    throw new ValidationError('Invalid check-in or check-out date');
  }

  if (nights < 1) {
    throw new ValidationError('Check-out date must be at least 1 night after check-in date');
  }

  const checkInDay = nightDates[0];
  const checkOutDay = toBranchCalendarDay(checkOut, tz);
  const todayDay = toBranchCalendarDay(now, tz);

  if (checkInDay.getTime() < todayDay.getTime()) {
    throw new ValidationError('Check-in date cannot be in the past', [
      { field: 'checkIn', message: 'Check-in date cannot be in the past' },
    ]);
  }

  const minStay = settings['booking.minStayNights'] ?? 1;
  const maxStay = settings['booking.maxStayNights'] ?? 30;
  const maxAdvance = settings['booking.advanceBookingDays'] ?? 365;

  if (nights < minStay) {
    throw new ValidationError(`Minimum stay is ${minStay} night(s)`, [
      { field: 'checkOut', message: `Minimum ${minStay} night(s) required` },
    ]);
  }
  if (nights > maxStay) {
    throw new ValidationError(`Maximum stay is ${maxStay} night(s)`, [
      { field: 'checkOut', message: `Maximum ${maxStay} night(s) allowed` },
    ]);
  }

  const advanceDays = countNights(todayDay, checkInDay, tz);
  if (advanceDays > maxAdvance) {
    throw new ValidationError(`Reservations can be booked up to ${maxAdvance} days in advance`, [
      { field: 'checkIn', message: `Exceeds ${maxAdvance}-day booking window` },
    ]);
  }

  const roomTypeIds = [...new Set(linesInput.map((l) => l.roomTypeId))];
  const roomTypes = await RoomType.find({
    _id: { $in: roomTypeIds },
    branch: branch._id,
    isActive: true,
    isArchived: { $ne: true },
  }).lean();

  const rtMap = new Map(roomTypes.map((rt) => [String(rt._id), rt]));

  const quotedLines = [];
  let roomSubtotalMinor = 0;
  let discountTotalMinor = 0;
  let serviceChargeMinor = 0;
  let taxTotalMinor = 0;
  let grandTotalMinor = 0;
  let depositRequiredMinor = 0;
  let totalAdults = 0;
  let totalChildren = 0;
  let resolvedPromoId = null;

  for (const line of linesInput) {
    const rt = rtMap.get(line.roomTypeId);
    if (!rt) {
      throw new NotFoundError(`Active room type ${line.roomTypeId} not found in this branch`);
    }

    const perRoomAdults = Math.ceil(line.adults / line.quantity);
    const perRoomChildren = Math.ceil(line.children / line.quantity);
    const perRoomGuests = perRoomAdults + perRoomChildren;

    if (
      perRoomAdults > rt.maxAdults ||
      perRoomChildren > rt.maxChildren ||
      perRoomGuests > rt.maxOccupancy
    ) {
      throw new ValidationError(
        `Occupancy (${line.adults} adults, ${line.children} children) exceeds ${rt.name} capacity (${rt.maxAdults} adults, ${rt.maxChildren} children, max ${rt.maxOccupancy} total)`,
        [{ field: 'adults', message: `Exceeds ${rt.name} room occupancy limits` }]
      );
    }

    const lineQuote = await pricingService.quote({
      branchId: branch._id,
      roomTypeId: rt._id,
      ratePlanId: line.ratePlanId || null,
      checkIn: checkInDay,
      checkOut: checkOutDay,
      adults: perRoomAdults,
      children: perRoomChildren,
      childAges: line.childAges,
      quantity: line.quantity,
      promoCode: promoCode || null,
      companyCode: companyCode || null,
      loyaltyTier: loyaltyTier || null,
      guestId,
      now,
    });

    if (lineQuote.appliedPromo?._id) {
      resolvedPromoId = lineQuote.appliedPromo._id;
    }

    roomSubtotalMinor +=
      lineQuote.totals.roomSubtotalMinor +
      lineQuote.totals.extraGuestSubtotalMinor +
      lineQuote.totals.mealSubtotalMinor;
    discountTotalMinor += lineQuote.totals.discountTotalMinor;
    serviceChargeMinor += lineQuote.totals.serviceChargeMinor + lineQuote.totals.tourismFeeMinor;
    taxTotalMinor += lineQuote.totals.taxTotalMinor;
    grandTotalMinor += lineQuote.totals.grandTotalMinor;
    depositRequiredMinor += lineQuote.depositDueMinor;
    totalAdults += line.adults;
    totalChildren += line.children;

    quotedLines.push({
      roomType: rt._id,
      quantity: line.quantity,
      adults: line.adults,
      children: line.children,
      assignedRooms: [],
      ratePlan: line.ratePlanId || null,
      nightlyRatesMinor: lineQuote.nightlyBreakdown.map((n) => ({
        date: new Date(`${n.date}T00:00:00.000Z`),
        rateMinor: n.nightlyRoomRateMinor,
      })),
      lineSubtotalMinor: lineQuote.totals.grandTotalMinor,
      lineSnapshot: lineQuote.snapshot,
    });
  }

  const primarySnapshot = quotedLines[0]?.lineSnapshot || null;
  const { items: extrasItems, extrasTotalMinor } = computeExtrasQuote(extras, nights);
  const grandTotalWithExtrasMinor = grandTotalMinor + extrasTotalMinor;
  if (extrasTotalMinor > 0 && primarySnapshot) {
    const depPct = primarySnapshot.depositPolicy?.depositPercent || 0;
    const isNonRefundable = primarySnapshot.cancellationPolicy?.refundable === false;
    if (isNonRefundable && depPct === 0) {
      depositRequiredMinor = grandTotalWithExtrasMinor;
    } else if (depPct > 0) {
      depositRequiredMinor = Math.min(
        grandTotalWithExtrasMinor,
        calcPercent(grandTotalWithExtrasMinor, depPct, settings['finance.roundingRule'] || 'HalfUp')
      );
    }
  }

  const aggregateSnapshot = {
    version: 1,
    quotedAt: new Date(now).toISOString(),
    branchId: String(branch._id),
    currency: branch.currency || 'USD',
    timezone: tz,
    checkIn: checkInDay.toISOString().slice(0, 10),
    checkOut: checkOutDay.toISOString().slice(0, 10),
    nights,
    lines: quotedLines.map((l) => l.lineSnapshot),
    extras: extrasItems,
    cancellationPolicy: primarySnapshot?.cancellationPolicy || {
      refundable: true,
      summary:
        'Free cancellation until 24 hours before check-in, then a first-night room fee applies.',
      freeCancelHours: 24,
      penaltyType: 'FirstNight',
      penaltyValue: 100,
    },
    depositPolicy: primarySnapshot?.depositPolicy
      ? { ...primarySnapshot.depositPolicy, depositDueMinor: depositRequiredMinor }
      : {
          summary: 'No advance deposit required.',
          depositDueMinor: depositRequiredMinor,
        },
  };

  return {
    checkInDay,
    checkOutDay,
    nights,
    nightDates,
    roomTypeIds,
    totalAdults,
    totalChildren,
    resolvedPromoId,
    extras: extrasItems,
    linesForModel: quotedLines.map(({ lineSnapshot: _ls, ...rest }) => rest),
    priceSnapshot: {
      currency: branch.currency || 'USD',
      roomSubtotalMinor,
      discountTotalMinor,
      serviceChargeMinor,
      taxTotalMinor,
      extrasTotalMinor,
      grandTotalMinor: grandTotalWithExtrasMinor,
      depositRequiredMinor,
      snapshot: aggregateSnapshot,
    },
  };
}

export function calculateCancellationFeeMinor(booking, cancelTime = new Date()) {
  if (booking.status === 'Pending') return 0;

  const grandTotal = booking.priceSnapshot?.grandTotalMinor || 0;
  const snap = booking.priceSnapshot?.snapshot;
  const policy = snap?.cancellationPolicy;

  if (!policy) return 0;
  if (policy.refundable === false) return grandTotal;

  const checkInTime = new Date(booking.checkIn).getTime();
  const hoursBeforeCheckIn = (checkInTime - new Date(cancelTime).getTime()) / 3_600_000;

  const firstNightFromLines = (booking.lines || []).reduce((sum, line) => {
    const firstNightRate = line.nightlyRatesMinor?.[0]?.rateMinor ?? 0;
    return sum + firstNightRate * (line.quantity || 1);
  }, 0);

  const evalPenalty = (penaltyType, penaltyValue) => {
    if (penaltyType === 'None') return 0;
    if (penaltyType === 'FirstNight') return Math.min(grandTotal, firstNightFromLines);
    if (penaltyType === 'Percent') return calcPercent(grandTotal, penaltyValue ?? 100);
    if (penaltyType === 'FlatMinor') return Math.min(grandTotal, penaltyValue ?? 0);
    return 0;
  };

  if (Array.isArray(policy.tiers) && policy.tiers.length > 0) {
    const sorted = [...policy.tiers].sort((a, b) => a.hoursBeforeCheckIn - b.hoursBeforeCheckIn);
    for (const tier of sorted) {
      if (hoursBeforeCheckIn < tier.hoursBeforeCheckIn) {
        return evalPenalty(tier.penaltyType, tier.penaltyValue);
      }
    }
    return 0;
  }

  const freeHours = policy.freeCancelHours ?? 24;
  if (hoursBeforeCheckIn >= freeHours) return 0;
  return evalPenalty(policy.penaltyType || 'FirstNight', policy.penaltyValue ?? 100);
}

export async function releaseLinesInventory({ branchId, lines, nightDates, field, session }) {
  const qtyByType = new Map();
  for (const line of lines) {
    const key = String(line.roomType?._id || line.roomType);
    qtyByType.set(key, (qtyByType.get(key) || 0) + (line.quantity || 1));
  }

  for (const [rtId, qty] of qtyByType.entries()) {
    await RoomAllocation.updateMany(
      {
        branch: branchId,
        roomType: rtId,
        date: { $in: nightDates },
        [field]: { $gte: qty },
      },
      { $inc: { [field]: -qty } },
      { session }
    );
  }
}

export async function reserveLinesInventory({ branchId, lines, nightDates, field, session }) {
  const qtyByType = new Map();
  for (const line of lines) {
    const key = String(line.roomType?._id || line.roomType);
    qtyByType.set(key, (qtyByType.get(key) || 0) + (line.quantity || 1));
  }

  for (const [rtId, qty] of qtyByType.entries()) {
    for (const date of nightDates) {
      const updated = await RoomAllocation.reserveNight({
        branch: branchId,
        roomType: rtId,
        date,
        quantity: qty,
        field,
        session,
      });
      if (!updated) {
        throw new ConflictError(
          `Insufficient room availability for ${date.toISOString().slice(0, 10)}`
        );
      }
    }
  }
}

export async function listPublicBranches() {
  const items = await Branch.find({
    isDeleted: false,
    isActive: true,
    status: { $in: ['Active', 'OpeningSoon'] },
  })
    .select(
      'name slug code timezone currency address starRating description gallery facilities checkInTime checkOutTime status'
    )
    .sort({ name: 1 })
    .lean();
  return { items };
}

export async function getPublicBranchDetail(idOrSlug) {
  const isObjId = /^[0-9a-fA-F]{24}$/.test(String(idOrSlug));
  const branch = await Branch.findOne({
    ...(isObjId ? { _id: idOrSlug } : { slug: String(idOrSlug).toLowerCase() }),
    isDeleted: false,
    isActive: true,
  })
    .select(
      'name slug code timezone currency email phone address coordinates starRating description gallery facilities checkInTime checkOutTime status'
    )
    .lean();
  if (!branch) throw new NotFoundError('Branch not found');

  const [roomTypes, ratePlans] = await Promise.all([
    RoomType.find({ branch: branch._id, isActive: true, isArchived: { $ne: true } })
      .populate('amenities', 'name slug icon category')
      .sort({ sortOrder: 1, baseRateMinor: 1 })
      .lean(),
    RatePlan.find({ branch: branch._id, isActive: true })
      .populate('policyTemplate', 'name type freeCancelHours penaltyType penaltyValue description')
      .populate('depositPolicyTemplate', 'name type depositPercent feeMinor description')
      .sort({ isDefault: -1, name: 1 })
      .lean(),
  ]);

  return { branch, roomTypes, ratePlans };
}

export async function listPublicRoomTypes(query = {}) {
  const filter = { isActive: true, isArchived: { $ne: true } };
  if (query.branchId) filter.branch = query.branchId;

  const items = await RoomType.find(filter)
    .populate('branch', 'name slug code currency timezone')
    .populate('amenities', 'name slug icon category')
    .sort({ sortOrder: 1, baseRateMinor: 1 })
    .lean();
  return { items };
}

export async function listPublicRatePlans(query = {}) {
  const filter = { isActive: true };
  if (query.branchId) filter.branch = query.branchId;

  const items = await RatePlan.find(filter)
    .populate('policyTemplate', 'name type freeCancelHours penaltyType penaltyValue description')
    .populate('depositPolicyTemplate', 'name type depositPercent feeMinor description')
    .sort({ isDefault: -1, name: 1 })
    .lean();
  return { items };
}

export async function createBooking(req, payload) {
  if (
    req.user.roleName === 'Guest' &&
    ['Cash', 'BankTransfer', 'CorporateAccount'].includes(payload.paymentMethod)
  ) {
    throw new ForbiddenError(
      'Only staff may record cash, bank transfer, or corporate account payments'
    );
  }

  const branchId =
    req.user.roleName === 'Guest'
      ? payload.branchId
      : resolveBranchForRequest(req, payload.branchId);
  if (!branchId) throw new BadRequestError('Branch is required');

  const branch = await Branch.findOne({ _id: branchId, isDeleted: false, isActive: true }).lean();
  if (!branch) throw new NotFoundError('Active branch not found');

  const guest = await resolveGuestForBooking(req, payload);
  if (guest.doNotRent) {
    throw new ForbiddenError('Reservation blocked: guest profile is marked as Do Not Rent');
  }

  const effectiveSettings = await getEffectiveSettings(branchId);
  const settings = effectiveSettings.resolved || {};
  const linesInput = normalizeRequestedLines(payload);

  if (req.user.roleName === 'Guest' && linesInput.some((l) => l.assignedRoomIds?.length)) {
    throw new ForbiddenError('Physical room assignment is managed by front desk staff');
  }

  const quoted = await validateStayAndQuoteLines({
    branch,
    settings,
    checkIn: payload.checkIn,
    checkOut: payload.checkOut,
    linesInput,
    promoCode: payload.promoCode,
    companyCode: payload.companyCode,
    loyaltyTier: payload.loyaltyTier || (guest.vipTier !== 'None' ? guest.vipTier : null),
    guestId: guest._id,
    extras: payload.extras || [],
  });

  const seenAssigned = new Set();
  for (let idx = 0; idx < linesInput.length; idx += 1) {
    const reqIds = linesInput[idx].assignedRoomIds || [];
    if (reqIds.length === 0) continue;
    if (reqIds.length > quoted.linesForModel[idx].quantity) {
      throw new ValidationError(
        `Cannot assign ${reqIds.length} rooms to a line with quantity ${quoted.linesForModel[idx].quantity}`
      );
    }
    for (const rid of reqIds) {
      if (seenAssigned.has(rid)) {
        throw new ValidationError('Same room cannot be assigned to multiple lines');
      }
      seenAssigned.add(rid);
    }
    await validateRoomsForAssignment({
      branchId: branch._id,
      roomTypeId: quoted.linesForModel[idx].roomType,
      roomIds: reqIds,
      checkIn: quoted.checkInDay,
      checkOut: quoted.checkOutDay,
    });
    quoted.linesForModel[idx].assignedRooms = reqIds;
  }

  await ensureAllocationsForNights({
    branchId: branch._id,
    roomTypeIds: quoted.roomTypeIds,
    nightDates: quoted.nightDates,
    overbookingBuffer: settings['booking.overbookingBuffer'] ?? 0,
  });

  const holdMinutes = settings['booking.holdMinutes'] ?? 15;
  const now = new Date();
  const holdExpiresAt = new Date(now.getTime() + holdMinutes * 60_000);
  const yr = shortYear(now);
  const totalRoomQty = quoted.linesForModel.reduce((s, l) => s + (l.quantity || 1), 0);
  const isGroup = Boolean(payload.isGroup || quoted.linesForModel.length > 1 || totalRoomQty > 1);
  const groupCode = isGroup
    ? payload.groupCode?.trim().toUpperCase() ||
      (await nextSequence('GRP', { padLength: 5, year: yr }))
    : '';
  const groupName = isGroup ? payload.groupName?.trim() || '' : '';

  const session = await mongoose.startSession();
  let createdBooking = null;

  try {
    await session.withTransaction(async () => {
      await reserveLinesInventory({
        branchId: branch._id,
        lines: quoted.linesForModel,
        nightDates: quoted.nightDates,
        field: 'held',
        session,
      });

      const [reference, masterFolioRef] = await Promise.all([
        nextSequence('LS', { padLength: 6, year: yr }),
        nextSequence('FOL', { padLength: 6, year: yr }),
      ]);

      const [bookingDoc] = await Booking.create(
        [
          {
            reference,
            masterFolioRef,
            branch: branch._id,
            guest: guest._id,
            lines: quoted.linesForModel,
            checkIn: quoted.checkInDay,
            checkOut: quoted.checkOutDay,
            nights: quoted.nights,
            adults: quoted.totalAdults,
            children: quoted.totalChildren,
            promoCode: quoted.resolvedPromoId || null,
            companyCode: payload.companyCode ? payload.companyCode.toUpperCase() : '',
            loyaltyTier: payload.loyaltyTier || '',
            priceSnapshot: quoted.priceSnapshot,
            extras: quoted.extras || [],
            consents: {
              termsAcceptedAt: payload.consents?.termsAccepted ? now : null,
              marketingEmail: Boolean(payload.consents?.marketingEmail),
            },
            status: 'Pending',
            statusHistory: [
              {
                toStatus: 'Pending',
                changedBy: req.user.id,
                reason: isGroup ? 'Group reservation hold placed' : 'Reservation hold placed',
                changedAt: now,
              },
            ],
            specialRequests: payload.specialRequests || '',
            isGroup,
            groupName,
            groupCode,
            contact: {
              firstName: payload.contact?.firstName || guest.firstName,
              lastName: payload.contact?.lastName || guest.lastName,
              email: payload.contact?.email || guest.email || '',
              phone: payload.contact?.phone || guest.phone || '',
            },
            paymentMethod: payload.paymentMethod || 'PayAtHotel',
            guaranteeType: 'None',
            holdExpiresAt,
            source: payload.source || (req.user.roleName === 'Guest' ? 'Web' : 'FrontDesk'),
            createdBy: req.user.id,
          },
        ],
        { session }
      );

      const sessionToken = crypto.randomBytes(12).toString('hex');
      await InventoryHold.insertMany(
        quoted.linesForModel.map((l) => ({
          branch: branch._id,
          roomType: l.roomType,
          dates: quoted.nightDates,
          quantity: l.quantity,
          sessionToken,
          booking: bookingDoc._id,
          status: 'Active',
          expiresAt: holdExpiresAt,
        })),
        { session }
      );

      createdBooking = bookingDoc;
    });
  } finally {
    await session.endSession();
  }

  await audit(
    req,
    'booking.create',
    'Booking',
    null,
    {
      reference: createdBooking.reference,
      branch: String(branch._id),
      grandTotalMinor: createdBooking.priceSnapshot.grandTotalMinor,
      status: createdBooking.status,
      isGroup,
      groupCode,
    },
    String(createdBooking._id)
  );

  if (payload.confirmImmediately && payload.paymentMethod === 'PayAtHotel') {
    const confirmed = await confirmBookingFromPayment({
      bookingId: createdBooking._id,
      method: 'PayAtHotel',
      guaranteeType: 'PayAtHotel',
      paidMinor: 0,
      actorUserId: req.user.id,
      req,
    });
    emitToBranch(branch._id, 'reservation:updated', {
      branchId: String(branch._id),
      bookingId: String(createdBooking._id),
      action: 'confirmed',
    });
    return { booking: confirmed };
  }

  if (payload.confirmImmediately && payload.paymentMethod === 'Cash') {
    const depositDue = createdBooking.priceSnapshot.depositRequiredMinor || 0;
    const grandTotal = createdBooking.priceSnapshot.grandTotalMinor || 0;
    const paidMinor =
      payload.cashPaymentMode === 'deposit' && depositDue > 0 ? depositDue : grandTotal;
    const intentNumber = await nextSequence('PI', { padLength: 6, year: yr });
    const cashIntent = await PaymentIntent.create({
      intentNumber,
      branch: branch._id,
      booking: createdBooking._id,
      guest: guest._id,
      amountMinor: Math.max(1, paidMinor),
      currency: branch.currency || 'USD',
      provider: 'simulated',
      method: 'Cash',
      status: 'Succeeded',
      authCode: `CASH-${intentNumber.slice(-6)}`,
      confirmedAt: now,
      createdBy: req.user.id,
    });
    const confirmed = await confirmBookingFromPayment({
      bookingId: createdBooking._id,
      method: 'Cash',
      guaranteeType: paidMinor >= grandTotal ? 'FullPrepaid' : 'DepositPaid',
      paidMinor,
      paymentIntentId: cashIntent._id,
      actorUserId: req.user.id,
      req,
    });
    emitToBranch(branch._id, 'reservation:updated', {
      branchId: String(branch._id),
      bookingId: String(createdBooking._id),
      action: 'confirmed',
    });
    return { booking: confirmed, paymentIntent: cashIntent.toObject() };
  }

  if (payload.confirmImmediately && payload.paymentMethod === 'CorporateAccount') {
    const confirmed = await confirmBookingFromPayment({
      bookingId: createdBooking._id,
      method: 'CorporateAccount',
      guaranteeType: 'Corporate',
      paidMinor: 0,
      actorUserId: req.user.id,
      req,
    });
    emitToBranch(branch._id, 'reservation:updated', {
      branchId: String(branch._id),
      bookingId: String(createdBooking._id),
      action: 'confirmed',
    });
    return { booking: confirmed };
  }

  emitToBranch(branch._id, 'reservation:updated', {
    branchId: String(branch._id),
    bookingId: String(createdBooking._id),
    action: 'created',
  });

  const populated = await getBookingPopulated(createdBooking._id);
  const gName = populated.guest
    ? `${populated.guest.firstName || ''} ${populated.guest.lastName || ''}`.trim()
    : '';
  await emitDomainEvent(DOMAIN_EVENTS.BOOKING_CREATED, {
    branchId: String(branch._id),
    bookingId: String(createdBooking._id),
    guestId: String(createdBooking.guest),
    reference: createdBooking.reference,
    guestName: gName,
    nights: createdBooking.nights,
    status: createdBooking.status,
  });
  return { booking: populated };
}

export async function getBookingPopulated(id) {
  return Booking.findById(id)
    .populate('branch', 'name code slug currency timezone address checkInTime checkOutTime')
    .populate(
      'guest',
      'firstName lastName email phone nationality vipTier isVip doNotRent tags idDocument.type idDocument.maskedNumber idDocument.last4 idDocument.country idDocument.expiryDate'
    )
    .populate('lines.roomType', 'name code baseRateMinor maxAdults maxChildren maxOccupancy')
    .populate('lines.ratePlan', 'name code mealPlan refundable')
    .populate('lines.assignedRooms', 'roomNumber floor status')
    .populate('promoCode', 'code discountType discountValue')
    .populate('statusHistory.changedBy', 'firstName lastName email')
    .populate('staffNotes.author', 'firstName lastName email')
    .populate('createdBy', 'firstName lastName email')
    .populate('checkInDetails.checkedInBy', 'firstName lastName email')
    .populate('checkInDetails.keysIssuedBy', 'firstName lastName email')
    .populate('checkOutDetails.checkedOutBy', 'firstName lastName email')
    .populate('checkOutDetails.unpaidBalanceOverrideBy', 'firstName lastName email')
    .lean();
}

export async function confirmBookingFromPayment({
  bookingId,
  method = 'PayAtHotel',
  guaranteeType = 'PayAtHotel',
  paidMinor = 0,
  paymentIntentId = null,
  actorUserId = null,
  req = null,
  now = new Date(),
}) {
  const existingPre = await Booking.findById(bookingId).lean();
  if (!existingPre || existingPre.isDeleted) throw new NotFoundError('Reservation not found');

  if (existingPre.status === 'Confirmed') {
    if (paymentIntentId && String(existingPre.paymentIntentId || '') === String(paymentIntentId)) {
      return getBookingPopulated(bookingId);
    }
    if (paidMinor > 0) {
      await Booking.updateOne(
        { _id: bookingId },
        {
          $inc: { paidAmountMinor: paidMinor },
          ...(paymentIntentId ? { $set: { paymentIntentId } } : {}),
        }
      );
      return getBookingPopulated(bookingId);
    }
    throw new ConflictError('Reservation is already confirmed');
  }

  if (existingPre.status !== 'Pending') {
    throw new ConflictError(`Cannot confirm a reservation in ${existingPre.status} status`);
  }

  if (existingPre.holdExpiresAt && new Date(existingPre.holdExpiresAt).getTime() <= now.getTime()) {
    throw new ConflictError('Reservation hold has expired; please start a new reservation');
  }

  const branch = await Branch.findById(existingPre.branch).lean();
  const tz = branch?.timezone || 'UTC';
  const nightDates = getNightDates(existingPre.checkIn, existingPre.checkOut, tz);

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const booking = await Booking.findById(bookingId).session(session);
      if (!booking || booking.status !== 'Pending') {
        throw new ConflictError('Reservation is no longer pending confirmation');
      }

      const qtyByType = new Map();
      for (const line of booking.lines) {
        const key = String(line.roomType);
        qtyByType.set(key, (qtyByType.get(key) || 0) + (line.quantity || 1));
      }

      for (const [rtId, qty] of qtyByType.entries()) {
        const res = await RoomAllocation.updateMany(
          {
            branch: booking.branch,
            roomType: rtId,
            date: { $in: nightDates },
            held: { $gte: qty },
          },
          { $inc: { held: -qty, booked: qty } },
          { session }
        );
        if ((res.modifiedCount || 0) < nightDates.length) {
          throw new ConflictError('Held inventory could not be converted for all stay nights');
        }
      }

      if (booking.promoCode) {
        await pricingService.redeemPromoCode({
          promoCodeId: booking.promoCode,
          bookingId: booking._id,
          guestId: booking.guest,
          branchId: booking.branch,
          discountAppliedMinor: booking.priceSnapshot?.discountTotalMinor || 0,
          now,
          session,
        });
      }

      booking.status = 'Confirmed';
      booking.confirmedAt = now;
      booking.holdExpiresAt = null;
      booking.paymentMethod = method;
      booking.guaranteeType = guaranteeType;
      if (paymentIntentId) booking.paymentIntentId = paymentIntentId;
      booking.paidAmountMinor = (booking.paidAmountMinor || 0) + paidMinor;
      booking.statusHistory.push({
        fromStatus: 'Pending',
        toStatus: 'Confirmed',
        changedBy: actorUserId,
        reason:
          method === 'PayAtHotel'
            ? 'Confirmed with Pay at Hotel guarantee'
            : `Confirmed via ${method} payment`,
        changedAt: now,
      });
      await booking.save({ session });

      await InventoryHold.updateMany(
        { booking: booking._id, status: 'Active' },
        { $set: { status: 'Converted' } },
        { session }
      );
    });
  } finally {
    await session.endSession();
  }

  const populated = await getBookingPopulated(bookingId);
  await audit(
    req,
    'booking.confirm',
    'Booking',
    { status: 'Pending' },
    { status: 'Confirmed', method, guaranteeType, paidAmountMinor: populated.paidAmountMinor },
    String(bookingId)
  );
  emitToBranch(
    bookingId ? populated.branch?._id || populated.branch : null,
    'reservation:updated',
    {
      branchId: String(populated.branch?._id || populated.branch || ''),
      bookingId: String(bookingId),
      action: 'confirmed',
    }
  );
  await sendBookingConfirmationEmail(populated, branch);
  await emitDomainEvent(DOMAIN_EVENTS.BOOKING_CONFIRMED, {
    branchId: String(populated.branch?._id || populated.branch || ''),
    bookingId: String(bookingId),
    guestId: String(populated.guest?._id || populated.guest || ''),
    reference: populated.reference,
    guestName: populated.guest
      ? `${populated.guest.firstName || ''} ${populated.guest.lastName || ''}`.trim()
      : '',
  });
  return populated;
}

export async function listBookings(req, query = {}) {
  const baseFilter = { isDeleted: false };
  if (req.user.roleName === 'Guest') {
    if (!req.user.guestProfile) {
      return { items: [], page: 1, limit: 20, total: 0, totalPages: 1 };
    }
    baseFilter.guest = req.user.guestProfile;
  } else if (req.branchFilter) {
    baseFilter.branch = req.branchFilter;
  } else if (req.user.roleName !== 'Super Admin') {
    baseFilter.branch = { $in: req.user.branches || [] };
  }

  const { filter, sort, page, limit, skip } = buildListQuery(query, {
    allowedFilters: ['status', 'source', 'branch'],
    searchFields: [
      'reference',
      'groupCode',
      'groupName',
      'specialRequests',
      'contact.firstName',
      'contact.lastName',
      'contact.email',
    ],
    defaultSort: '-createdAt',
    dateField: 'checkIn',
    baseFilter,
  });

  const [items, total] = await Promise.all([
    Booking.find(filter)
      .populate('branch', 'name code currency timezone')
      .populate('guest', 'firstName lastName email phone vipTier isVip doNotRent')
      .populate('lines.roomType', 'name code')
      .populate('lines.assignedRooms', 'roomNumber floor status')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Booking.countDocuments(filter),
  ]);

  return {
    items,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function getBookingById(req, id) {
  const booking = await getBookingPopulated(id);
  if (!booking || booking.isDeleted) throw new NotFoundError('Reservation not found');
  assertBookingAccess(req, booking);

  const paymentIntents = await PaymentIntent.find({ booking: booking._id })
    .select('-idempotencyKey -confirmIdempotencyKey')
    .sort({ createdAt: -1 })
    .lean();

  return { booking, paymentIntents };
}

// Modify Booking (Atomic Reallocation + Fresh Quote + Upgrade/Downgrade)

export async function modifyBooking(req, id, payload) {
  const existing = await Booking.findById(id);
  if (!existing || existing.isDeleted) throw new NotFoundError('Reservation not found');
  assertBookingAccess(req, existing);

  if (!['Pending', 'Confirmed'].includes(existing.status)) {
    throw new ConflictError(`Reservations in ${existing.status} status cannot be modified`);
  }

  const branch = await Branch.findById(existing.branch).lean();
  const effectiveSettings = await getEffectiveSettings(existing.branch);
  const settings = effectiveSettings.resolved || {};
  const tz = branch?.timezone || 'UTC';

  const nextCheckIn = payload.checkIn ?? existing.checkIn;
  const nextCheckOut = payload.checkOut ?? existing.checkOut;

  const linesInput = payload.lines?.length
    ? normalizeRequestedLines(payload)
    : payload.roomTypeId
      ? normalizeRequestedLines(payload)
      : existing.lines.map((l) => ({
          roomTypeId: String(l.roomType),
          quantity: payload.quantity ?? l.quantity,
          ratePlanId:
            payload.ratePlanId !== undefined
              ? payload.ratePlanId
                ? String(payload.ratePlanId)
                : null
              : l.ratePlan
                ? String(l.ratePlan)
                : null,
          adults: payload.adults ?? l.adults ?? existing.adults,
          children: payload.children ?? l.children ?? existing.children,
        }));

  const quoted = await validateStayAndQuoteLines({
    branch,
    settings,
    checkIn: nextCheckIn,
    checkOut: nextCheckOut,
    linesInput,
    promoCode: payload.promoCode !== undefined ? payload.promoCode : null,
    companyCode:
      payload.companyCode !== undefined ? payload.companyCode : existing.companyCode || null,
    loyaltyTier:
      payload.loyaltyTier !== undefined ? payload.loyaltyTier : existing.loyaltyTier || null,
    guestId: existing.guest,
    extras: existing.extras || [],
  });

  for (let i = 0; i < quoted.linesForModel.length; i += 1) {
    const newLine = quoted.linesForModel[i];
    const prevLine = existing.lines[i];
    if (
      prevLine &&
      String(prevLine.roomType) === String(newLine.roomType) &&
      prevLine.assignedRooms?.length > 0 &&
      prevLine.assignedRooms.length <= newLine.quantity
    ) {
      try {
        await validateRoomsForAssignment({
          branchId: branch._id,
          roomTypeId: newLine.roomType,
          roomIds: prevLine.assignedRooms,
          checkIn: quoted.checkInDay,
          checkOut: quoted.checkOutDay,
          excludeBookingId: existing._id,
          bookingStatus: existing.status,
        });
        newLine.assignedRooms = prevLine.assignedRooms;
      } catch {
        newLine.assignedRooms = [];
      }
    }
  }

  const oldNightDates = getNightDates(existing.checkIn, existing.checkOut, tz);
  const allRoomTypeIds = [
    ...new Set([...quoted.roomTypeIds, ...existing.lines.map((l) => String(l.roomType))]),
  ];

  await ensureAllocationsForNights({
    branchId: branch._id,
    roomTypeIds: allRoomTypeIds,
    nightDates: quoted.nightDates,
    overbookingBuffer: settings['booking.overbookingBuffer'] ?? 0,
  });

  const before = existing.toObject();
  const oldGrandTotal = existing.priceSnapshot?.grandTotalMinor || 0;
  const newGrandTotal = quoted.priceSnapshot.grandTotalMinor;
  const priceDeltaMinor = newGrandTotal - oldGrandTotal;
  const allocationField = existing.status === 'Pending' ? 'held' : 'booked';

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const booking = await Booking.findById(id).session(session);
      if (!booking || !['Pending', 'Confirmed'].includes(booking.status)) {
        throw new ConflictError('Reservation cannot be modified in its current status');
      }

      await releaseLinesInventory({
        branchId: booking.branch,
        lines: booking.lines,
        nightDates: oldNightDates,
        field: allocationField,
        session,
      });

      await reserveLinesInventory({
        branchId: booking.branch,
        lines: quoted.linesForModel,
        nightDates: quoted.nightDates,
        field: allocationField,
        session,
      });

      booking.lines = quoted.linesForModel;
      booking.checkIn = quoted.checkInDay;
      booking.checkOut = quoted.checkOutDay;
      booking.nights = quoted.nights;
      booking.adults = quoted.totalAdults;
      booking.children = quoted.totalChildren;
      if (payload.promoCode !== undefined) booking.promoCode = quoted.resolvedPromoId || null;
      if (payload.companyCode !== undefined) {
        booking.companyCode = (payload.companyCode || '').toUpperCase();
      }
      if (payload.specialRequests !== undefined) {
        booking.specialRequests = payload.specialRequests;
      }
      booking.priceSnapshot = quoted.priceSnapshot;
      booking.statusHistory.push({
        fromStatus: booking.status,
        toStatus: booking.status,
        changedBy: req.user.id,
        reason:
          priceDeltaMinor > 0
            ? `Modified reservation (upgrade +${priceDeltaMinor} minor)`
            : priceDeltaMinor < 0
              ? `Modified reservation (downgrade ${priceDeltaMinor} minor)`
              : 'Modified reservation',
        changedAt: new Date(),
      });
      await booking.save({ session });
    });
  } finally {
    await session.endSession();
  }

  const updated = await getBookingPopulated(id);
  await audit(req, 'booking.modify', 'Booking', before, updated, String(id));
  emitToBranch(existing.branch, 'reservation:updated', {
    branchId: String(existing.branch),
    bookingId: String(id),
    action: 'modified',
  });

  if (updated.status === 'Confirmed') {
    await sendBookingModificationEmail(updated, branch, priceDeltaMinor);
  }
  await emitDomainEvent(DOMAIN_EVENTS.BOOKING_MODIFIED, {
    branchId: String(existing.branch),
    bookingId: String(id),
    guestId: String(updated.guest?._id || updated.guest || ''),
    reference: updated.reference,
    revisionKey: String(Date.now()),
  });

  return {
    booking: updated,
    priceDifference: {
      previousTotalMinor: oldGrandTotal,
      newTotalMinor: newGrandTotal,
      deltaMinor: priceDeltaMinor,
      direction: priceDeltaMinor > 0 ? 'upgrade' : priceDeltaMinor < 0 ? 'downgrade' : 'unchanged',
    },
  };
}

export async function updateSpecialRequests(req, id, specialRequests) {
  const booking = await Booking.findById(id);
  if (!booking || booking.isDeleted) throw new NotFoundError('Reservation not found');
  assertBookingAccess(req, booking);

  if (['Cancelled', 'Checked-out', 'No-show'].includes(booking.status)) {
    throw new ConflictError(`Cannot update special requests for a ${booking.status} reservation`);
  }

  const before = { specialRequests: booking.specialRequests };
  booking.specialRequests = specialRequests;
  await booking.save();

  await audit(
    req,
    'booking.special_requests',
    'Booking',
    before,
    { specialRequests },
    String(booking._id)
  );
  return { booking: await getBookingPopulated(id) };
}

export async function cancelBooking(req, id, { reason = '', now = new Date() } = {}) {
  const existing = await Booking.findById(id);
  if (!existing || existing.isDeleted) throw new NotFoundError('Reservation not found');
  assertBookingAccess(req, existing);

  if (!['Pending', 'Confirmed'].includes(existing.status)) {
    throw new ConflictError(`Cannot cancel a reservation in ${existing.status} status`);
  }

  const branch = await Branch.findById(existing.branch).lean();
  const tz = branch?.timezone || 'UTC';
  const nightDates = getNightDates(existing.checkIn, existing.checkOut, tz);
  const feeMinor = calculateCancellationFeeMinor(existing, now);
  const refundPendingMinor = Math.max(0, (existing.paidAmountMinor || 0) - feeMinor);
  const allocationField = existing.status === 'Pending' ? 'held' : 'booked';
  const before = existing.toObject();

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const booking = await Booking.findById(id).session(session);
      if (!booking || !['Pending', 'Confirmed'].includes(booking.status)) {
        throw new ConflictError('Reservation cannot be cancelled in its current status');
      }

      await releaseLinesInventory({
        branchId: booking.branch,
        lines: booking.lines,
        nightDates,
        field: allocationField,
        session,
      });

      for (const line of booking.lines) {
        line.assignedRooms = [];
      }

      booking.statusHistory.push({
        fromStatus: booking.status,
        toStatus: 'Cancelled',
        changedBy: req?.user?.id || null,
        reason: reason || 'Cancelled by request',
        changedAt: now,
      });
      booking.status = 'Cancelled';
      booking.cancelledAt = now;
      booking.holdExpiresAt = null;
      booking.cancellationFeeMinor = feeMinor;
      booking.cancellationReason = reason;
      booking.refundRequestPendingMinor = refundPendingMinor;
      await booking.save({ session });

      await InventoryHold.updateMany(
        { booking: booking._id, status: 'Active' },
        { $set: { status: 'Released' } },
        { session }
      );
    });
  } finally {
    await session.endSession();
  }

  const cancelled = await getBookingPopulated(id);
  await audit(
    req,
    'booking.cancel',
    'Booking',
    before,
    {
      status: 'Cancelled',
      cancellationFeeMinor: feeMinor,
      refundRequestPendingMinor: refundPendingMinor,
      reason,
    },
    String(id)
  );
  emitToBranch(existing.branch, 'reservation:updated', {
    branchId: String(existing.branch),
    bookingId: String(id),
    action: 'cancelled',
  });
  await sendBookingCancellationEmail(cancelled, branch);
  await emitDomainEvent(DOMAIN_EVENTS.BOOKING_CANCELLED, {
    branchId: String(existing.branch),
    bookingId: String(id),
    guestId: String(cancelled.guest?._id || cancelled.guest || ''),
    reference: cancelled.reference,
    guestName: cancelled.guest
      ? `${cancelled.guest.firstName || ''} ${cancelled.guest.lastName || ''}`.trim()
      : '',
    reason,
  });

  return {
    booking: cancelled,
    cancellationFeeMinor: feeMinor,
    refundEligibleMinor: refundPendingMinor,
  };
}

export async function assignRoomToBooking(req, id, { lineId = null, roomIds = [] }) {
  const booking = await Booking.findById(id);
  if (!booking || booking.isDeleted) throw new NotFoundError('Reservation not found');
  ensureBranchAccess(req, booking.branch);

  if (!['Pending', 'Confirmed', 'Checked-in'].includes(booking.status)) {
    throw new ConflictError(`Cannot assign rooms to a ${booking.status} reservation`);
  }

  const line = lineId ? booking.lines.id(lineId) : booking.lines[0];
  if (!line) throw new NotFoundError('Booking room line not found');

  const uniqueRoomIds = [...new Set(roomIds.map(String))];
  if (uniqueRoomIds.length > line.quantity) {
    throw new ValidationError(
      `Cannot assign ${uniqueRoomIds.length} rooms to a line with quantity ${line.quantity}`
    );
  }

  if (uniqueRoomIds.length > 0) {
    await validateRoomsForAssignment({
      branchId: booking.branch,
      roomTypeId: line.roomType,
      roomIds: uniqueRoomIds,
      checkIn: booking.checkIn,
      checkOut: booking.checkOut,
      excludeBookingId: booking._id,
      bookingStatus: booking.status,
    });
  }

  const before = { lineId: String(line._id), assignedRooms: line.assignedRooms };
  line.assignedRooms = uniqueRoomIds;
  await booking.save();

  await audit(
    req,
    'booking.assign_room',
    'Booking',
    before,
    { lineId: String(line._id), assignedRooms: uniqueRoomIds },
    String(booking._id)
  );
  emitToBranch(booking.branch, 'reservation:updated', {
    branchId: String(booking.branch),
    bookingId: String(booking._id),
    action: 'assigned',
  });

  return { booking: await getBookingPopulated(id) };
}

export async function transitionBookingStatus(req, id, { status, reason = '' }) {
  const booking = await Booking.findById(id);
  if (!booking || booking.isDeleted) throw new NotFoundError('Reservation not found');
  ensureBranchAccess(req, booking.branch);

  const allowed = BOOKING_STATUS_TRANSITIONS[booking.status] || [];
  if (!allowed.includes(status)) {
    throw new ConflictError(
      `Illegal booking status transition from ${booking.status} to ${status}`
    );
  }

  if (status === 'Cancelled') {
    return cancelBooking(req, id, { reason });
  }

  if (status === 'Confirmed') {
    const confirmed = await confirmBookingFromPayment({
      bookingId: booking._id,
      method: booking.paymentMethod || 'PayAtHotel',
      guaranteeType: 'PayAtHotel',
      paidMinor: 0,
      actorUserId: req.user.id,
      req,
    });
    return { booking: confirmed };
  }

  const now = new Date();
  const beforeStatus = booking.status;

  if (status === 'No-show') {
    const branch = await Branch.findById(booking.branch).lean();
    const nightDates = getNightDates(booking.checkIn, booking.checkOut, branch?.timezone || 'UTC');
    const feeMinor = calculateCancellationFeeMinor(booking, now);

    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const b = await Booking.findById(id).session(session);
        await releaseLinesInventory({
          branchId: b.branch,
          lines: b.lines,
          nightDates,
          field: 'booked',
          session,
        });
        for (const l of b.lines) l.assignedRooms = [];
        b.status = 'No-show';
        b.noShowAt = now;
        b.cancellationFeeMinor = feeMinor;
        b.statusHistory.push({
          fromStatus: beforeStatus,
          toStatus: 'No-show',
          changedBy: req.user.id,
          reason: reason || 'Marked no-show',
          changedAt: now,
        });
        await b.save({ session });
      });
    } finally {
      await session.endSession();
    }
  } else {
    booking.status = status;
    if (status === 'Checked-in') booking.checkedInAt = now;
    if (status === 'Checked-out') booking.checkedOutAt = now;
    booking.statusHistory.push({
      fromStatus: beforeStatus,
      toStatus: status,
      changedBy: req.user.id,
      reason,
      changedAt: now,
    });
    await booking.save();
  }

  const updated = await getBookingPopulated(id);
  await audit(
    req,
    'booking.status_change',
    'Booking',
    { status: beforeStatus },
    { status, reason },
    String(id)
  );
  emitToBranch(booking.branch, 'reservation:updated', {
    branchId: String(booking.branch),
    bookingId: String(id),
    action: 'status_changed',
  });
  return { booking: updated };
}
