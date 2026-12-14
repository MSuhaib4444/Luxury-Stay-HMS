import mongoose from 'mongoose';
import { Booking, Branch, Room, RoomAllocation, RoomType } from '../models/index.js';
import { audit } from '../utils/audit.js';
import { countNights, getNightDates, rangesOverlap, toBranchCalendarDay } from '../utils/dates.js';
import { BadRequestError, ConflictError, NotFoundError, ValidationError } from '../utils/errors.js';
import { emitToBranch } from '../sockets/index.js';
import { ensureBranchAccess, resolveBranchForRequest } from './roomType.service.js';
import { getEffectiveSettings } from './settings.service.js';
import { nextSequence } from './sequence.service.js';
import {
  sendBookingConfirmationEmail,
  sendBookingModificationEmail,
} from './reservationEmail.service.js';
import {
  ACTIVE_ALLOCATED_STATUSES,
  assertBookingAccess,
  calculateCancellationFeeMinor,
  ensureAllocationsForNights,
  getBookingPopulated,
  normalizeRequestedLines,
  releaseLinesInventory,
  reserveLinesInventory,
  shortYear,
  validateRoomsForAssignment,
  validateStayAndQuoteLines,
} from './reservation.service.js';

const MS_PER_DAY = 86_400_000;
const CALENDAR_STATUSES = ['Pending', 'Confirmed', 'Checked-in', 'Checked-out'];

function toIsoDate(date) {
  return new Date(date).toISOString().slice(0, 10);
}

function guestFullName(booking) {
  const first = booking.contact?.firstName || booking.guest?.firstName || '';
  const last = booking.contact?.lastName || booking.guest?.lastName || '';
  return `${first} ${last}`.trim() || 'Guest';
}

function isGuestVip(booking) {
  return Boolean(
    booking.guest?.isVip ||
    (booking.guest?.vipTier && booking.guest.vipTier !== 'None') ||
    booking.guest?.tags?.some((t) => String(t).toLowerCase() === 'vip')
  );
}

export async function resolveStaffBranch(req, explicitBranchId) {
  let branchId = resolveBranchForRequest(req, explicitBranchId);
  if (!branchId && req.user?.roleName === 'Super Admin') {
    const first = await Branch.findOne({ isDeleted: false, isActive: true })
      .sort({ name: 1 })
      .select('_id')
      .lean();
    branchId = first ? String(first._id) : null;
  }
  if (!branchId) throw new BadRequestError('Branch is required');

  const branch = await Branch.findOne({ _id: branchId, isDeleted: false })
    .select('name code slug timezone currency checkInTime checkOutTime address')
    .lean();
  if (!branch) throw new NotFoundError('Branch not found');
  return branch;
}

export async function getReservationCalendar(req, query = {}) {
  const branch = await resolveStaffBranch(req, query.branchId);
  const tz = branch.timezone || 'UTC';
  const daysCount = [7, 14, 30].includes(Number(query.days)) ? Number(query.days) : 14;
  const todayDay = toBranchCalendarDay(new Date(), tz);
  const todayIso = toIsoDate(todayDay);

  let startDay;
  try {
    startDay = query.startDate ? toBranchCalendarDay(query.startDate, tz) : todayDay;
  } catch {
    throw new ValidationError('Invalid calendar startDate');
  }
  const endDay = new Date(startDay.getTime() + daysCount * MS_PER_DAY);

  const dayColumns = Array.from({ length: daysCount }, (_, idx) => {
    const d = new Date(startDay.getTime() + idx * MS_PER_DAY);
    const iso = toIsoDate(d);
    const dow = d.getUTCDay();
    return {
      iso,
      dayNum: d.getUTCDate(),
      dowLabel: d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }),
      monthLabel: d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }),
      isWeekend: dow === 5 || dow === 6,
      isToday: iso === todayIso,
    };
  });

  const roomFilter = { branch: branch._id, isActive: true, isArchived: { $ne: true } };
  if (query.roomTypeId) roomFilter.roomType = query.roomTypeId;
  if (query.floor !== undefined && query.floor !== '') roomFilter.floor = Number(query.floor);

  const bookingFilter = {
    branch: branch._id,
    isDeleted: false,
    status: query.status ? query.status : { $in: CALENDAR_STATUSES },
    checkIn: { $lt: endDay },
    checkOut: { $gt: startDay },
  };

  const [roomTypes, allBranchRooms, filteredRooms, bookings] = await Promise.all([
    RoomType.find({ branch: branch._id, isActive: true, isArchived: { $ne: true } })
      .select('name code baseRateMinor maxAdults maxChildren maxOccupancy sortOrder')
      .sort({ sortOrder: 1, name: 1 })
      .lean(),
    Room.find({ branch: branch._id, isActive: true, isArchived: { $ne: true } })
      .select('floor')
      .lean(),
    Room.find(roomFilter)
      .populate('roomType', 'name code baseRateMinor maxAdults maxChildren maxOccupancy sortOrder')
      .sort({ floor: 1, roomNumber: 1 })
      .lean(),
    Booking.find(bookingFilter)
      .populate('guest', 'firstName lastName email phone isVip vipTier doNotRent tags')
      .populate('lines.roomType', 'name code')
      .populate('lines.ratePlan', 'name code')
      .populate('lines.assignedRooms', 'roomNumber floor status')
      .sort({ checkIn: 1 })
      .lean(),
  ]);

  const rtSortOrder = new Map(roomTypes.map((rt, idx) => [String(rt._id), rt.sortOrder ?? idx]));
  const sortedRooms = [...filteredRooms].sort((a, b) => {
    const orderA = rtSortOrder.get(String(a.roomType?._id || a.roomType)) ?? 999;
    const orderB = rtSortOrder.get(String(b.roomType?._id || b.roomType)) ?? 999;
    if (orderA !== orderB) return orderA - orderB;
    if (a.floor !== b.floor) return a.floor - b.floor;
    return String(a.roomNumber).localeCompare(String(b.roomNumber), undefined, { numeric: true });
  });

  const searchNeedle = query.search ? query.search.trim().toLowerCase() : '';
  const visibleRoomIds = new Set(sortedRooms.map((r) => String(r._id)));

  const roomsPayload = sortedRooms.map((r) => {
    const activeOoo = (r.outOfOrderBlocks || [])
      .filter(
        (b) => b.status !== 'Cancelled' && rangesOverlap(startDay, endDay, b.startDate, b.endDate)
      )
      .map((b) => ({
        _id: String(b._id),
        roomId: String(r._id),
        startDate: toIsoDate(b.startDate),
        endDate: toIsoDate(b.endDate),
        reason: b.reason,
        status: b.status,
      }));
    return {
      _id: String(r._id),
      roomNumber: r.roomNumber,
      floor: r.floor,
      wing: r.wing || '',
      status: r.status,
      roomType: r.roomType
        ? {
            _id: String(r.roomType._id),
            name: r.roomType.name,
            code: r.roomType.code,
            baseRateMinor: r.roomType.baseRateMinor,
            maxAdults: r.roomType.maxAdults,
            maxChildren: r.roomType.maxChildren,
            maxOccupancy: r.roomType.maxOccupancy,
          }
        : null,
      outOfOrderBlocks: activeOoo,
    };
  });

  const bars = [];
  const unassigned = [];

  for (const b of bookings) {
    const gName = guestFullName(b);
    const vip = isGuestVip(b);
    const roomNumbers = (b.lines || []).flatMap((l) =>
      (l.assignedRooms || []).map((ar) => ar?.roomNumber).filter(Boolean)
    );
    if (searchNeedle) {
      const hay = [
        b.reference,
        b.groupCode,
        b.groupName,
        gName,
        b.contact?.email,
        b.guest?.email,
        ...roomNumbers,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(searchNeedle)) continue;
    }

    const checkInIso = toIsoDate(b.checkIn);
    const checkOutIso = toIsoDate(b.checkOut);
    let totalNeeded = 0;
    let totalAssigned = 0;

    for (const line of b.lines || []) {
      totalNeeded += line.quantity || 1;
      const assignedList = line.assignedRooms || [];
      totalAssigned += assignedList.length;

      for (const roomDoc of assignedList) {
        const roomId = String(roomDoc._id || roomDoc);
        if (!visibleRoomIds.has(roomId)) continue;
        bars.push({
          id: `${String(b._id)}:${String(line._id)}:${roomId}`,
          bookingId: String(b._id),
          lineId: String(line._id),
          roomId,
          roomTypeId: String(line.roomType?._id || line.roomType),
          roomTypeName: line.roomType?.name || '',
          reference: b.reference,
          status: b.status,
          guestName: gName,
          guestId: b.guest?._id ? String(b.guest._id) : null,
          isVip: vip,
          isGroup: Boolean(b.isGroup || (b.lines || []).length > 1 || totalNeeded > 1),
          groupCode: b.groupCode || '',
          groupName: b.groupName || '',
          checkIn: checkInIso,
          checkOut: checkOutIso,
          nights: b.nights,
          adults: line.adults || b.adults,
          children: line.children ?? b.children ?? 0,
          paymentMethod: b.paymentMethod,
          paidAmountMinor: b.paidAmountMinor || 0,
          grandTotalMinor: b.priceSnapshot?.grandTotalMinor || 0,
          currency: b.priceSnapshot?.currency || branch.currency || 'USD',
          specialRequests: b.specialRequests || '',
        });
      }
    }

    if (totalAssigned < totalNeeded && b.status !== 'Checked-out') {
      unassigned.push({
        bookingId: String(b._id),
        reference: b.reference,
        status: b.status,
        guestName: gName,
        isVip: vip,
        isGroup: Boolean(b.isGroup || (b.lines || []).length > 1 || totalNeeded > 1),
        groupCode: b.groupCode || '',
        groupName: b.groupName || '',
        checkIn: checkInIso,
        checkOut: checkOutIso,
        nights: b.nights,
        unassignedCount: totalNeeded - totalAssigned,
        totalRooms: totalNeeded,
        linesSummary: (b.lines || [])
          .map((l) => `${l.quantity}× ${l.roomType?.code || l.roomType?.name || 'Room'}`)
          .join(', '),
      });
    }
  }

  const occupancyByDay = {};
  for (const col of dayColumns) {
    const colStart = new Date(`${col.iso}T00:00:00.000Z`);
    const colEnd = new Date(colStart.getTime() + MS_PER_DAY);
    let bookedRooms = 0;
    let oooRooms = 0;

    for (const r of roomsPayload) {
      const hasOoo = r.outOfOrderBlocks.some((blk) =>
        rangesOverlap(
          colStart,
          colEnd,
          new Date(`${blk.startDate}T00:00:00.000Z`),
          new Date(`${blk.endDate}T00:00:00.000Z`)
        )
      );
      if (hasOoo) oooRooms += 1;
    }
    for (const b of bookings) {
      if (!ACTIVE_ALLOCATED_STATUSES.includes(b.status)) continue;
      if (rangesOverlap(b.checkIn, b.checkOut, colStart, colEnd)) {
        const qty = (b.lines || []).reduce((s, l) => s + (l.quantity || 1), 0);
        bookedRooms += qty;
      }
    }
    const sellable = Math.max(0, roomsPayload.length - oooRooms);
    occupancyByDay[col.iso] = {
      date: col.iso,
      bookedRooms,
      oooRooms,
      totalRooms: roomsPayload.length,
      occupancyPercent:
        sellable > 0 ? Math.min(100, Math.round((bookedRooms / sellable) * 100)) : 0,
    };
  }

  const floors = [...new Set(allBranchRooms.map((r) => r.floor))].sort((a, b) => a - b);

  return {
    branchId: String(branch._id),
    branch,
    startDate: toIsoDate(startDay),
    endDate: toIsoDate(endDay),
    daysCount,
    todayIso,
    dayColumns,
    roomTypes,
    floors,
    rooms: roomsPayload,
    bars,
    unassigned,
    occupancyByDay,
  };
}

export async function getDayLists(req, query = {}) {
  const branch = await resolveStaffBranch(req, query.branchId);
  const tz = branch.timezone || 'UTC';
  let targetDay;
  try {
    targetDay = query.date
      ? toBranchCalendarDay(query.date, tz)
      : toBranchCalendarDay(new Date(), tz);
  } catch {
    throw new ValidationError('Invalid day-list date');
  }

  const nextDay = new Date(targetDay.getTime() + MS_PER_DAY);
  const targetIso = toIsoDate(targetDay);
  const searchNeedle = query.search ? query.search.trim().toLowerCase() : '';
  const vipOnly = query.vipOnly === 'true';

  const candidates = await Booking.find({
    branch: branch._id,
    isDeleted: false,
    status: { $in: ['Pending', 'Confirmed', 'Checked-in', 'Checked-out', 'No-show'] },
    $or: [
      { checkIn: { $gte: targetDay, $lt: nextDay } },
      { checkOut: { $gte: targetDay, $lt: nextDay } },
      { status: 'Checked-in' },
      { checkIn: { $lt: targetDay }, checkOut: { $gt: targetDay } },
    ],
  })
    .populate('guest', 'firstName lastName email phone isVip vipTier doNotRent tags')
    .populate('lines.roomType', 'name code')
    .populate('lines.ratePlan', 'name code')
    .populate('lines.assignedRooms', 'roomNumber floor status')
    .sort({ checkIn: 1, reference: 1 })
    .lean();

  const matchesFilters = (b) => {
    if (query.status && b.status !== query.status) return false;
    if (query.roomTypeId) {
      const hasType = (b.lines || []).some(
        (l) => String(l.roomType?._id || l.roomType) === String(query.roomTypeId)
      );
      if (!hasType) return false;
    }
    if (vipOnly && !isGuestVip(b)) return false;
    if (searchNeedle) {
      const rooms = (b.lines || []).flatMap((l) =>
        (l.assignedRooms || []).map((ar) => ar?.roomNumber).filter(Boolean)
      );
      const hay = [
        b.reference,
        b.groupCode,
        b.groupName,
        guestFullName(b),
        b.contact?.email,
        b.contact?.phone,
        b.guest?.email,
        b.guest?.phone,
        ...rooms,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(searchNeedle)) return false;
    }
    return true;
  };

  const serializeRow = (b) => {
    const assignedRooms = (b.lines || []).flatMap((l) => l.assignedRooms || []);
    const totalRooms = (b.lines || []).reduce((s, l) => s + (l.quantity || 1), 0);
    return {
      ...b,
      guestName: guestFullName(b),
      isVip: isGuestVip(b),
      totalRooms,
      assignedCount: assignedRooms.length,
      assignedRoomNumbers: assignedRooms.map((r) => r.roomNumber).filter(Boolean),
    };
  };

  const arrivals = [];
  const departures = [];
  const inhouse = [];

  for (const b of candidates) {
    if (!matchesFilters(b)) continue;
    const ciIso = toIsoDate(b.checkIn);
    const coIso = toIsoDate(b.checkOut);
    const row = serializeRow(b);

    if (
      ciIso === targetIso &&
      ['Pending', 'Confirmed', 'Checked-in', 'No-show'].includes(b.status)
    ) {
      arrivals.push(row);
    }
    if (coIso === targetIso && ['Confirmed', 'Checked-in', 'Checked-out'].includes(b.status)) {
      departures.push(row);
    }
    if (
      b.status === 'Checked-in' ||
      (b.status === 'Checked-out' && b.checkIn < targetDay && b.checkOut > targetDay)
    ) {
      inhouse.push(row);
    }
  }

  return {
    branchId: String(branch._id),
    branch,
    date: targetIso,
    counts: {
      arrivals: arrivals.length,
      departures: departures.length,
      inhouse: inhouse.length,
    },
    arrivals,
    departures,
    inhouse,
  };
}

// Calendar Drag/Resize Validation & Atomic Move

async function evaluateMoveBooking(req, id, payload) {
  const existing = await Booking.findById(id);
  if (!existing || existing.isDeleted) throw new NotFoundError('Reservation not found');
  ensureBranchAccess(req, existing.branch);

  const fail = (code, reason, extra = {}) => ({
    valid: false,
    code,
    reason,
    ...extra,
  });

  if (['Checked-out', 'Cancelled', 'No-show'].includes(existing.status)) {
    return fail(
      'INVALID_STATUS',
      `Reservations in ${existing.status} status cannot be moved or resized`
    );
  }

  const branch = await Branch.findById(existing.branch).lean();
  const effectiveSettings = await getEffectiveSettings(existing.branch);
  const settings = effectiveSettings.resolved || {};
  const tz = branch?.timezone || 'UTC';

  const line = payload.lineId
    ? existing.lines.id(payload.lineId)
    : payload.fromRoomId
      ? existing.lines.find((l) =>
          (l.assignedRooms || []).some((r) => String(r) === String(payload.fromRoomId))
        )
      : existing.lines[0];

  if (!line) {
    throw new NotFoundError('Booking room line not found');
  }
  const lineIndex = existing.lines.findIndex((l) => String(l._id) === String(line._id));

  const oldCheckInDay = toBranchCalendarDay(existing.checkIn, tz);
  const oldCheckOutDay = toBranchCalendarDay(existing.checkOut, tz);
  let newCheckInDay;
  let newCheckOutDay;
  try {
    newCheckInDay = payload.checkIn ? toBranchCalendarDay(payload.checkIn, tz) : oldCheckInDay;
    newCheckOutDay = payload.checkOut ? toBranchCalendarDay(payload.checkOut, tz) : oldCheckOutDay;
  } catch {
    return fail('INVALID_DATES', 'Invalid check-in or check-out date');
  }

  const todayDay = toBranchCalendarDay(new Date(), tz);
  const checkInChanged = newCheckInDay.getTime() !== oldCheckInDay.getTime();
  const datesChanged = checkInChanged || newCheckOutDay.getTime() !== oldCheckOutDay.getTime();

  if (existing.status === 'Checked-in' && checkInChanged) {
    return fail('INVALID_STATUS', 'Cannot change check-in date once the guest has checked in');
  }

  const newNights = countNights(newCheckInDay, newCheckOutDay, tz);
  if (newNights < 1) {
    return fail('INVALID_DATES', 'Check-out date must be at least 1 night after check-in');
  }
  if (checkInChanged && newCheckInDay.getTime() < todayDay.getTime()) {
    return fail('INVALID_DATES', 'Check-in date cannot be moved into the past');
  }
  if (existing.status === 'Checked-in' && newCheckOutDay.getTime() < todayDay.getTime()) {
    return fail('INVALID_DATES', 'Check-out date cannot be before today');
  }

  let targetRoom = null;
  let categoryChanged = false;
  const targetRoomId = payload.targetRoomId ? String(payload.targetRoomId) : null;
  const fromRoomId = payload.fromRoomId ? String(payload.fromRoomId) : null;

  if (targetRoomId) {
    targetRoom = await Room.findOne({
      _id: targetRoomId,
      branch: existing.branch,
      isActive: true,
      isArchived: { $ne: true },
    })
      .populate('roomType', 'name code baseRateMinor maxAdults maxChildren maxOccupancy')
      .lean();

    if (!targetRoom) {
      return fail('ROOM_NOT_FOUND', 'Target room was not found in this branch');
    }

    if (['Maintenance', 'Out of Order'].includes(targetRoom.status)) {
      return fail(
        'ROOM_UNAVAILABLE',
        `Room ${targetRoom.roomNumber} is currently ${targetRoom.status}`
      );
    }

    const roomActuallyChanged = !fromRoomId || fromRoomId !== targetRoomId;
    if (
      existing.status === 'Checked-in' &&
      roomActuallyChanged &&
      !['Available', 'Ready'].includes(targetRoom.status)
    ) {
      return fail(
        'ROOM_UNAVAILABLE',
        `Room ${targetRoom.roomNumber} is ${targetRoom.status}; only Ready or Available rooms can accept an in-house transfer`
      );
    }

    const oooConflict = (targetRoom.outOfOrderBlocks || []).find(
      (b) =>
        b.status !== 'Cancelled' &&
        rangesOverlap(newCheckInDay, newCheckOutDay, b.startDate, b.endDate)
    );
    if (oooConflict) {
      return fail(
        'OOO_CONFLICT',
        `Room ${targetRoom.roomNumber} has an out-of-order block (${oooConflict.reason}) during those dates`
      );
    }

    const conflictBooking = await Booking.findOne({
      _id: { $ne: existing._id },
      branch: existing.branch,
      isDeleted: false,
      status: { $in: ACTIVE_ALLOCATED_STATUSES },
      checkIn: { $lt: newCheckOutDay },
      checkOut: { $gt: newCheckInDay },
      'lines.assignedRooms': targetRoom._id,
    })
      .select('reference checkIn checkOut status')
      .lean();

    if (conflictBooking) {
      return fail(
        'ROOM_CONFLICT',
        `Room ${targetRoom.roomNumber} conflicts with reservation ${conflictBooking.reference}`
      );
    }

    categoryChanged = String(targetRoom.roomType._id) !== String(line.roomType);
    if (categoryChanged) {
      if (payload.allowCategoryChange === false) {
        return fail(
          'CATEGORY_MISMATCH',
          `Room ${targetRoom.roomNumber} belongs to ${targetRoom.roomType.name}`
        );
      }
      if ((line.quantity || 1) > 1) {
        return fail(
          'MULTI_ROOM_CATEGORY_CHANGE',
          'Cannot change room category for a multi-room line by dragging; edit rooms in the detail drawer'
        );
      }
    }
  }

  const updatedRoomIdsByLine = existing.lines.map((l, idx) => {
    const existingIds = (l.assignedRooms || []).map(String);
    if (idx !== lineIndex || !targetRoomId) return existingIds;
    if (fromRoomId && existingIds.includes(fromRoomId)) {
      return existingIds.map((rid) => (rid === fromRoomId ? targetRoomId : rid));
    }
    if (existingIds.includes(targetRoomId)) return existingIds;
    if (existingIds.length < (l.quantity || 1)) return [...existingIds, targetRoomId];
    return [targetRoomId, ...existingIds.slice(1)];
  });

  if (datesChanged) {
    for (let idx = 0; idx < existing.lines.length; idx += 1) {
      const keptRoomIds = updatedRoomIdsByLine[idx].filter((rid) => rid !== targetRoomId);
      if (keptRoomIds.length === 0) continue;
      try {
        await validateRoomsForAssignment({
          branchId: existing.branch,
          roomTypeId: existing.lines[idx].roomType,
          roomIds: keptRoomIds,
          checkIn: newCheckInDay,
          checkOut: newCheckOutDay,
          excludeBookingId: existing._id,
          bookingStatus: existing.status,
        });
      } catch (err) {
        return fail('ROOM_CONFLICT', err.message);
      }
    }
  }

  const nextLinesInput = existing.lines.map((l, idx) => ({
    roomTypeId:
      idx === lineIndex && targetRoom && categoryChanged
        ? String(targetRoom.roomType._id)
        : String(l.roomType),
    quantity: l.quantity || 1,
    ratePlanId: l.ratePlan ? String(l.ratePlan) : null,
    adults: l.adults ?? existing.adults,
    children: l.children ?? existing.children ?? 0,
  }));

  let quoted;
  try {
    const quoteCheckIn =
      existing.status === 'Checked-in' && newCheckInDay.getTime() < todayDay.getTime()
        ? todayDay
        : newCheckInDay;
    const effectiveCheckOut =
      existing.status === 'Checked-in' && newCheckInDay.getTime() < todayDay.getTime()
        ? new Date(todayDay.getTime() + newNights * MS_PER_DAY)
        : newCheckOutDay;

    quoted = await validateStayAndQuoteLines({
      branch,
      settings,
      checkIn: quoteCheckIn,
      checkOut: effectiveCheckOut,
      linesInput: nextLinesInput,
      promoCode: null,
      companyCode: existing.companyCode || null,
      loyaltyTier: existing.loyaltyTier || null,
      guestId: existing.guest,
      extras: existing.extras || [],
    });

    if (quoteCheckIn.getTime() !== newCheckInDay.getTime()) {
      quoted.checkInDay = newCheckInDay;
      quoted.checkOutDay = newCheckOutDay;
      quoted.nightDates = getNightDates(newCheckInDay, newCheckOutDay, tz);
    }
  } catch (err) {
    return fail('VALIDATION_ERROR', err.message);
  }

  const oldNightDates = getNightDates(oldCheckInDay, oldCheckOutDay, tz);
  const newNightDates = getNightDates(newCheckInDay, newCheckOutDay, tz);
  const allRoomTypeIds = [
    ...new Set([...existing.lines.map((l) => String(l.roomType)), ...quoted.roomTypeIds]),
  ];

  const uniqueAllNightDates = [
    ...new Map([...oldNightDates, ...newNightDates].map((d) => [d.toISOString(), d])).values(),
  ];

  await ensureAllocationsForNights({
    branchId: branch._id,
    roomTypeIds: allRoomTypeIds,
    nightDates: uniqueAllNightDates,
    overbookingBuffer: settings['booking.overbookingBuffer'] ?? 0,
  });

  const oldDemand = new Map();
  for (const l of existing.lines) {
    for (const nd of oldNightDates) {
      const k = `${String(l.roomType)}|${nd.toISOString()}`;
      oldDemand.set(k, (oldDemand.get(k) || 0) + (l.quantity || 1));
    }
  }
  const newDemand = new Map();
  for (const l of quoted.linesForModel) {
    for (const nd of newNightDates) {
      const k = `${String(l.roomType)}|${nd.toISOString()}`;
      newDemand.set(k, (newDemand.get(k) || 0) + (l.quantity || 1));
    }
  }

  const positiveChecks = [];
  for (const [key, qtyNeeded] of newDemand.entries()) {
    const netDelta = qtyNeeded - (oldDemand.get(key) || 0);
    if (netDelta > 0) {
      const [rtId, iso] = key.split('|');
      positiveChecks.push({ rtId, date: new Date(iso), iso: iso.slice(0, 10), netDelta });
    }
  }

  if (positiveChecks.length > 0) {
    const allocs = await RoomAllocation.find({
      branch: branch._id,
      roomType: { $in: [...new Set(positiveChecks.map((p) => p.rtId))] },
      date: { $in: positiveChecks.map((p) => p.date) },
    }).lean();
    const allocMap = new Map(
      allocs.map((a) => [`${String(a.roomType)}:${new Date(a.date).toISOString()}`, a])
    );

    for (const check of positiveChecks) {
      const alloc = allocMap.get(`${check.rtId}:${check.date.toISOString()}`);
      const remaining = alloc
        ? alloc.totalSellable - alloc.held - alloc.booked - alloc.outOfOrder
        : 0;
      if (remaining < check.netDelta) {
        return fail('INVENTORY_FULL', `No remaining room-category availability on ${check.iso}`);
      }
    }
  }

  const oldGrandTotal = existing.priceSnapshot?.grandTotalMinor || 0;
  const newGrandTotal = quoted.priceSnapshot.grandTotalMinor;
  const deltaMinor = newGrandTotal - oldGrandTotal;

  return {
    valid: true,
    categoryChanged,
    datesChanged,
    targetRoom: targetRoom
      ? {
          _id: String(targetRoom._id),
          roomNumber: targetRoom.roomNumber,
          floor: targetRoom.floor,
          roomType: targetRoom.roomType,
        }
      : null,
    pricePreview: {
      previousTotalMinor: oldGrandTotal,
      newTotalMinor: newGrandTotal,
      deltaMinor,
      direction: deltaMinor > 0 ? 'upgrade' : deltaMinor < 0 ? 'downgrade' : 'unchanged',
      currency: branch.currency || 'USD',
    },
    computed: {
      existing,
      branch,
      quoted,
      oldNightDates,
      newNightDates,
      updatedRoomIdsByLine,
      newCheckInDay,
      newCheckOutDay,
      newNights,
      lineIndex,
      fromRoomId,
      targetRoomId,
    },
  };
}

export async function validateMoveBooking(req, id, payload) {
  const result = await evaluateMoveBooking(req, id, payload);
  const { computed: _c, ...publicResult } = result;
  return publicResult;
}

export async function moveBooking(req, id, payload) {
  const evaluation = await evaluateMoveBooking(req, id, payload);
  if (!evaluation.valid) {
    if (['INVALID_DATES', 'VALIDATION_ERROR'].includes(evaluation.code)) {
      throw new ValidationError(evaluation.reason);
    }
    if (evaluation.code === 'ROOM_NOT_FOUND') {
      throw new NotFoundError(evaluation.reason);
    }
    throw new ConflictError(evaluation.reason);
  }

  const {
    existing,
    branch,
    quoted,
    oldNightDates,
    newNightDates,
    updatedRoomIdsByLine,
    newCheckInDay,
    newCheckOutDay,
    newNights,
  } = evaluation.computed;

  const before = existing.toObject();
  const allocationField = existing.status === 'Pending' ? 'held' : 'booked';
  const needsInventoryUpdate = evaluation.datesChanged || evaluation.categoryChanged;

  const nextLines = quoted.linesForModel.map((l, idx) => ({
    ...l,
    assignedRooms: updatedRoomIdsByLine[idx] || [],
  }));

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const booking = await Booking.findById(id).session(session);
      if (!booking || ['Checked-out', 'Cancelled', 'No-show'].includes(booking.status)) {
        throw new ConflictError('Reservation cannot be moved in its current status');
      }

      if (needsInventoryUpdate) {
        await releaseLinesInventory({
          branchId: booking.branch,
          lines: booking.lines,
          nightDates: oldNightDates,
          field: allocationField,
          session,
        });

        await reserveLinesInventory({
          branchId: booking.branch,
          lines: nextLines,
          nightDates: newNightDates,
          field: allocationField,
          session,
        });
      }

      booking.lines = nextLines;
      booking.checkIn = newCheckInDay;
      booking.checkOut = newCheckOutDay;
      booking.nights = newNights;
      if (needsInventoryUpdate) {
        booking.priceSnapshot = quoted.priceSnapshot;
      }

      const summaryParts = [];
      if (evaluation.targetRoom) {
        summaryParts.push(`Room ${evaluation.targetRoom.roomNumber}`);
      }
      if (evaluation.datesChanged) {
        summaryParts.push(`${toIsoDate(newCheckInDay)} to ${toIsoDate(newCheckOutDay)}`);
      }
      booking.statusHistory.push({
        fromStatus: booking.status,
        toStatus: booking.status,
        changedBy: req.user.id,
        reason: `Calendar update: ${summaryParts.join(' · ') || 'Reassigned'}`,
        changedAt: new Date(),
      });
      await booking.save({ session });
    });
  } finally {
    await session.endSession();
  }

  const updated = await getBookingPopulated(id);
  await audit(req, 'booking.calendar_move', 'Booking', before, updated, String(id));
  emitToBranch(existing.branch, 'reservation:updated', {
    branchId: String(existing.branch),
    bookingId: String(id),
    action: 'moved',
  });

  if (updated.status === 'Confirmed' && needsInventoryUpdate) {
    await sendBookingModificationEmail(updated, branch, evaluation.pricePreview.deltaMinor);
  }

  return {
    booking: updated,
    priceDifference: evaluation.pricePreview,
    categoryChanged: evaluation.categoryChanged,
  };
}

export async function previewBookingCancellation(req, id) {
  const booking = await Booking.findById(id).lean();
  if (!booking || booking.isDeleted) throw new NotFoundError('Reservation not found');
  assertBookingAccess(req, booking);

  const feeMinor = calculateCancellationFeeMinor(booking, new Date());
  const paidAmountMinor = booking.paidAmountMinor || 0;
  const refundEligibleMinor = Math.max(0, paidAmountMinor - feeMinor);

  return {
    bookingId: String(booking._id),
    reference: booking.reference,
    status: booking.status,
    currency: booking.priceSnapshot?.currency || 'USD',
    grandTotalMinor: booking.priceSnapshot?.grandTotalMinor || 0,
    paidAmountMinor,
    cancellationFeeMinor: feeMinor,
    refundEligibleMinor,
    policySummary:
      booking.priceSnapshot?.snapshot?.cancellationPolicy?.summary ||
      'Standard property cancellation terms apply.',
    canCancel: ['Pending', 'Confirmed'].includes(booking.status),
  };
}

export async function addBookingNote(req, id, { note }) {
  const booking = await Booking.findById(id);
  if (!booking || booking.isDeleted) throw new NotFoundError('Reservation not found');
  ensureBranchAccess(req, booking.branch);

  const cleanNote = String(note || '').trim();
  booking.staffNotes.push({
    author: req.user.id,
    note: cleanNote,
    createdAt: new Date(),
  });
  await booking.save();

  await audit(
    req,
    'booking.note_add',
    'Booking',
    null,
    { note: cleanNote, reference: booking.reference },
    String(booking._id)
  );
  emitToBranch(booking.branch, 'reservation:updated', {
    branchId: String(booking.branch),
    bookingId: String(booking._id),
    action: 'note_added',
  });

  return { booking: await getBookingPopulated(id) };
}

export async function resendBookingConfirmation(req, id) {
  const booking = await getBookingPopulated(id);
  if (!booking || booking.isDeleted) throw new NotFoundError('Reservation not found');
  ensureBranchAccess(req, booking.branch?._id || booking.branch);

  if (!['Confirmed', 'Checked-in'].includes(booking.status)) {
    throw new ConflictError(
      'Only Confirmed or Checked-in reservations can resend confirmation emails'
    );
  }

  const recipient = booking.contact?.email || booking.guest?.email || '';
  if (!recipient) {
    throw new ValidationError('No guest email address is on file for this reservation');
  }

  const branch = await Branch.findById(booking.branch?._id || booking.branch).lean();
  await sendBookingConfirmationEmail(booking, branch);

  await audit(
    req,
    'booking.resend_confirmation',
    'Booking',
    null,
    { reference: booking.reference, recipient },
    String(booking._id)
  );

  return { sent: true, recipient };
}

export async function convertBookingToGroup(req, id, payload = {}) {
  const existing = await Booking.findById(id);
  if (!existing || existing.isDeleted) throw new NotFoundError('Reservation not found');
  ensureBranchAccess(req, existing.branch);

  if (!['Pending', 'Confirmed'].includes(existing.status)) {
    throw new ConflictError(
      `Reservations in ${existing.status} status cannot be converted to a group`
    );
  }

  const branch = await Branch.findById(existing.branch).lean();
  const effectiveSettings = await getEffectiveSettings(existing.branch);
  const settings = effectiveSettings.resolved || {};
  const tz = branch?.timezone || 'UTC';
  const yr = shortYear(new Date());

  const hasNewLines = Boolean(payload.lines?.length || payload.additionalLines?.length);
  const before = existing.toObject();
  const groupCode =
    payload.groupCode?.trim().toUpperCase() ||
    existing.groupCode ||
    (await nextSequence('GRP', { padLength: 5, year: yr }));
  const groupName = payload.groupName?.trim() || existing.groupName || 'Group Reservation';

  let priceDifference = null;

  if (hasNewLines) {
    const existingLinesInput = existing.lines.map((l) => ({
      roomTypeId: String(l.roomType),
      quantity: l.quantity || 1,
      ratePlanId: l.ratePlan ? String(l.ratePlan) : null,
      adults: l.adults ?? existing.adults,
      children: l.children ?? existing.children ?? 0,
      assignedRoomIds: (l.assignedRooms || []).map(String),
    }));

    const nextLinesInput = payload.lines?.length
      ? normalizeRequestedLines({ lines: payload.lines })
      : [...existingLinesInput, ...normalizeRequestedLines({ lines: payload.additionalLines })];

    const quoted = await validateStayAndQuoteLines({
      branch,
      settings,
      checkIn: existing.checkIn,
      checkOut: existing.checkOut,
      linesInput: nextLinesInput,
      promoCode: null,
      companyCode: existing.companyCode || null,
      loyaltyTier: existing.loyaltyTier || null,
      guestId: existing.guest,
      extras: existing.extras || [],
    });

    const nightDates = getNightDates(existing.checkIn, existing.checkOut, tz);
    const allRoomTypeIds = [
      ...new Set([...quoted.roomTypeIds, ...existing.lines.map((l) => String(l.roomType))]),
    ];

    await ensureAllocationsForNights({
      branchId: branch._id,
      roomTypeIds: allRoomTypeIds,
      nightDates,
      overbookingBuffer: settings['booking.overbookingBuffer'] ?? 0,
    });

    for (let i = 0; i < quoted.linesForModel.length; i += 1) {
      const candidateRooms = nextLinesInput[i]?.assignedRoomIds || [];
      if (candidateRooms.length > 0 && candidateRooms.length <= quoted.linesForModel[i].quantity) {
        try {
          await validateRoomsForAssignment({
            branchId: branch._id,
            roomTypeId: quoted.linesForModel[i].roomType,
            roomIds: candidateRooms,
            checkIn: quoted.checkInDay,
            checkOut: quoted.checkOutDay,
            excludeBookingId: existing._id,
            bookingStatus: existing.status,
          });
          quoted.linesForModel[i].assignedRooms = candidateRooms;
        } catch {
          quoted.linesForModel[i].assignedRooms = [];
        }
      }
    }

    const oldGrandTotal = existing.priceSnapshot?.grandTotalMinor || 0;
    const newGrandTotal = quoted.priceSnapshot.grandTotalMinor;
    const deltaMinor = newGrandTotal - oldGrandTotal;
    const allocationField = existing.status === 'Pending' ? 'held' : 'booked';

    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const booking = await Booking.findById(id).session(session);
        if (!booking || !['Pending', 'Confirmed'].includes(booking.status)) {
          throw new ConflictError('Reservation cannot be converted in its current status');
        }

        await releaseLinesInventory({
          branchId: booking.branch,
          lines: booking.lines,
          nightDates,
          field: allocationField,
          session,
        });

        await reserveLinesInventory({
          branchId: booking.branch,
          lines: quoted.linesForModel,
          nightDates,
          field: allocationField,
          session,
        });

        booking.lines = quoted.linesForModel;
        booking.adults = quoted.totalAdults;
        booking.children = quoted.totalChildren;
        booking.priceSnapshot = quoted.priceSnapshot;
        booking.isGroup = true;
        booking.groupName = groupName;
        booking.groupCode = groupCode;
        booking.statusHistory.push({
          fromStatus: booking.status,
          toStatus: booking.status,
          changedBy: req.user.id,
          reason: `Converted to group booking (${groupCode}) with ${quoted.linesForModel.reduce((s, l) => s + l.quantity, 0)} rooms`,
          changedAt: new Date(),
        });
        await booking.save({ session });
      });
    } finally {
      await session.endSession();
    }

    priceDifference = {
      previousTotalMinor: oldGrandTotal,
      newTotalMinor: newGrandTotal,
      deltaMinor,
      direction: deltaMinor > 0 ? 'upgrade' : deltaMinor < 0 ? 'downgrade' : 'unchanged',
    };
  } else {
    existing.isGroup = true;
    existing.groupName = groupName;
    existing.groupCode = groupCode;
    existing.statusHistory.push({
      fromStatus: existing.status,
      toStatus: existing.status,
      changedBy: req.user.id,
      reason: `Converted to group booking (${groupCode})`,
      changedAt: new Date(),
    });
    await existing.save();
  }

  const updated = await getBookingPopulated(id);
  await audit(req, 'booking.convert_to_group', 'Booking', before, updated, String(id));
  emitToBranch(existing.branch, 'reservation:updated', {
    branchId: String(existing.branch),
    bookingId: String(id),
    action: 'converted_to_group',
  });

  if (updated.status === 'Confirmed' && priceDifference) {
    await sendBookingModificationEmail(updated, branch, priceDifference.deltaMinor);
  }

  return { booking: updated, priceDifference };
}
