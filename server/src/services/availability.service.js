import { Booking, Branch, Room, RoomAllocation, RoomType } from '../models/index.js';
import { countNights, getNightDates, rangesOverlap, toBranchCalendarDay } from '../utils/dates.js';
import { BadRequestError, NotFoundError, ValidationError } from '../utils/errors.js';
import { resolveBranchForRequest } from './roomType.service.js';

const ACTIVE_BOOKING_STATUSES = ['Pending', 'Confirmed', 'Checked-in'];

export async function searchRoomTypeAvailability({
  branchId,
  checkIn,
  checkOut,
  adults = 1,
  children = 0,
}) {
  const branch = await Branch.findOne({ _id: branchId, isDeleted: false, isActive: true })
    .select('name code timezone currency checkInTime checkOutTime')
    .lean();
  if (!branch) throw new NotFoundError('Active branch not found');

  const tz = branch.timezone || 'UTC';
  let nightsCount = 0;
  let nightDates = [];
  try {
    nightsCount = countNights(checkIn, checkOut, tz);
    nightDates = getNightDates(checkIn, checkOut, tz);
  } catch {
    throw new ValidationError('Invalid check-in or check-out date');
  }

  if (nightsCount < 1) {
    throw new ValidationError('Check-out date must be at least 1 night after check-in date');
  }

  const totalGuests = adults + children;
  const roomTypes = await RoomType.find({
    branch: branchId,
    isActive: true,
    isArchived: { $ne: true },
    maxAdults: { $gte: adults },
    maxChildren: { $gte: children },
    maxOccupancy: { $gte: totalGuests },
  })
    .populate('amenities', 'name slug icon category')
    .sort({ sortOrder: 1, baseRateMinor: 1 })
    .lean();

  if (roomTypes.length === 0) {
    return {
      branchId,
      checkIn: nightDates[0],
      checkOut: toBranchCalendarDay(checkOut, tz),
      nights: nightsCount,
      adults,
      children,
      roomTypes: [],
    };
  }

  const typeIds = roomTypes.map((rt) => rt._id);

  const [rooms, allocations] = await Promise.all([
    Room.find({
      branch: branchId,
      roomType: { $in: typeIds },
      isActive: true,
      isArchived: { $ne: true },
    })
      .select('_id roomType outOfOrderBlocks')
      .lean(),
    RoomAllocation.find({
      branch: branchId,
      roomType: { $in: typeIds },
      date: { $in: nightDates },
    }).lean(),
  ]);

  const roomsByType = new Map();
  for (const r of rooms) {
    const key = String(r.roomType);
    if (!roomsByType.has(key)) roomsByType.set(key, []);
    roomsByType.get(key).push(r);
  }

  const allocMap = new Map();
  for (const a of allocations) {
    allocMap.set(`${String(a.roomType)}:${a.date.toISOString()}`, a);
  }

  const results = roomTypes.map((rt) => {
    const typeRooms = roomsByType.get(String(rt._id)) || [];
    const totalPhysical = typeRooms.length;

    let minRemaining = totalPhysical;
    if (totalPhysical === 0 && allocations.every((a) => String(a.roomType) !== String(rt._id))) {
      minRemaining = 0;
    } else {
      minRemaining = Number.POSITIVE_INFINITY;
      for (const nightDate of nightDates) {
        const key = `${String(rt._id)}:${nightDate.toISOString()}`;
        const alloc = allocMap.get(key);
        if (alloc) {
          const remaining = Math.max(
            0,
            alloc.totalSellable - alloc.held - alloc.booked - alloc.outOfOrder
          );
          minRemaining = Math.min(minRemaining, remaining);
        } else {
          const nightEnd = new Date(nightDate.getTime() + 86_400_000);
          const blockedOnNight = typeRooms.filter((r) =>
            (r.outOfOrderBlocks || []).some(
              (b) =>
                b.status !== 'Cancelled' &&
                rangesOverlap(nightDate, nightEnd, b.startDate, b.endDate)
            )
          ).length;
          minRemaining = Math.min(minRemaining, Math.max(0, totalPhysical - blockedOnNight));
        }
      }
      if (!Number.isFinite(minRemaining)) minRemaining = 0;
    }

    return {
      roomType: {
        ...rt,
        gallery: rt.images || [],
      },
      totalRooms: totalPhysical,
      availableCount: minRemaining,
    };
  });

  return {
    branchId,
    checkIn: nightDates[0],
    checkOut: toBranchCalendarDay(checkOut, tz),
    nights: nightsCount,
    adults,
    children,
    roomTypes: results,
  };
}

export async function listAvailableRoomsForAssignment(
  req,
  { branchId: explicitBranchId, roomTypeId, checkIn, checkOut, includeAllStatuses = false }
) {
  const branchId = resolveBranchForRequest(req, explicitBranchId);
  if (!branchId) throw new BadRequestError('Branch is required');

  const branch = await Branch.findOne({ _id: branchId, isDeleted: false })
    .select('timezone')
    .lean();
  if (!branch) throw new NotFoundError('Branch not found');

  const tz = branch.timezone || 'UTC';
  let nightsCount = 0;
  try {
    nightsCount = countNights(checkIn, checkOut, tz);
  } catch {
    throw new ValidationError('Invalid check-in or check-out date');
  }
  if (nightsCount < 1) {
    throw new ValidationError('Check-out date must be at least 1 night after check-in date');
  }

  const startDay = toBranchCalendarDay(checkIn, tz);
  const endDay = toBranchCalendarDay(checkOut, tz);

  const roomFilter = {
    branch: branchId,
    isActive: true,
    isArchived: { $ne: true },
    ...(roomTypeId ? { roomType: roomTypeId } : {}),
    ...(includeAllStatuses
      ? { status: { $nin: ['Maintenance', 'Out of Order'] } }
      : { status: { $in: ['Available', 'Ready'] } }),
  };

  const [rooms, overlappingBookings] = await Promise.all([
    Room.find(roomFilter)
      .populate('roomType', 'name code baseRateMinor maxOccupancy')
      .sort({ floor: 1, roomNumber: 1 })
      .lean(),
    Booking.find({
      branch: branchId,
      isDeleted: false,
      status: { $in: ACTIVE_BOOKING_STATUSES },
      checkIn: { $lt: endDay },
      checkOut: { $gt: startDay },
    })
      .select('lines.assignedRooms')
      .lean(),
  ]);

  const busyRoomIds = new Set();
  for (const b of overlappingBookings) {
    for (const line of b.lines || []) {
      for (const roomId of line.assignedRooms || []) {
        busyRoomIds.add(String(roomId));
      }
    }
  }

  const availableRooms = rooms.filter((r) => {
    if (busyRoomIds.has(String(r._id))) return false;
    const hasOoo = (r.outOfOrderBlocks || []).some(
      (b) => b.status !== 'Cancelled' && rangesOverlap(startDay, endDay, b.startDate, b.endDate)
    );
    return !hasOoo;
  });

  return {
    branchId,
    checkIn: startDay,
    checkOut: endDay,
    nights: nightsCount,
    items: availableRooms,
  };
}
