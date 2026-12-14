import {
  Booking,
  Branch,
  HousekeepingTask,
  MaintenanceTicket,
  Room,
  RoomAllocation,
  RoomType,
} from '../models/index.js';
import { ROOM_STATUSES } from '../models/constants.js';
import { audit } from '../utils/audit.js';
import { getNightDates, rangesOverlap, toBranchCalendarDay } from '../utils/dates.js';
import { BadRequestError, ConflictError, NotFoundError, ValidationError } from '../utils/errors.js';
import { getAllowedTransitions } from './roomStatus.service.js';
import { ensureBranchAccess, resolveBranchForRequest } from './roomType.service.js';

const ACTIVE_BOOKING_STATUSES = ['Pending', 'Confirmed', 'Checked-in'];

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function summarizeBooking(b) {
  return {
    _id: String(b._id),
    reference: b.reference,
    status: b.status,
    checkIn: b.checkIn,
    checkOut: b.checkOut,
    guest: b.guest,
  };
}

export async function syncFutureAllocationsCapacity(branchId, roomTypeId) {
  const activeCount = await Room.countDocuments({
    branch: branchId,
    roomType: roomTypeId,
    isActive: true,
    isArchived: false,
  });
  const todayUtc = toBranchCalendarDay(new Date(), 'UTC');
  await RoomAllocation.updateMany(
    { branch: branchId, roomType: roomTypeId, date: { $gte: todayUtc } },
    { $set: { totalSellable: activeCount } }
  );
  return activeCount;
}

async function syncConnectingRooms(branchId, roomId, nextPartnerIds = [], prevPartnerIds = []) {
  const selfId = String(roomId);
  const nextClean = [...new Set(nextPartnerIds.map(String))].filter((id) => id !== selfId);
  const prevClean = [...new Set(prevPartnerIds.map(String))].filter((id) => id !== selfId);

  if (nextClean.length > 0) {
    const validPartners = await Room.find({
      _id: { $in: nextClean },
      branch: branchId,
      isArchived: { $ne: true },
    })
      .select('_id')
      .lean();
    if (validPartners.length !== nextClean.length) {
      throw new BadRequestError('All connecting rooms must exist and belong to the same branch');
    }
  }

  const added = nextClean.filter((id) => !prevClean.includes(id));
  const removed = prevClean.filter((id) => !nextClean.includes(id));

  if (added.length > 0) {
    await Room.updateMany({ _id: { $in: added } }, { $addToSet: { connectingRooms: roomId } });
  }
  if (removed.length > 0) {
    await Room.updateMany({ _id: { $in: removed } }, { $pull: { connectingRooms: roomId } });
  }
  return nextClean;
}

export async function listRooms(req, query = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const filter = {};
  if (query.includeArchived !== 'true') {
    filter.isArchived = { $ne: true };
  }

  if (req.branchFilter) {
    filter.branch = req.branchFilter;
  } else if (req.user.roleName !== 'Super Admin') {
    filter.branch = { $in: req.user.branches || [] };
  }

  if (query.floor !== undefined) filter.floor = Number(query.floor);
  if (query.wing) filter.wing = new RegExp(`^${escapeRegex(query.wing)}$`, 'i');
  if (query.roomType) filter.roomType = query.roomType;
  if (query.status) filter.status = query.status;
  if (query.feature) filter.features = new RegExp(escapeRegex(query.feature), 'i');
  if (query.isAccessible === 'true') filter.isAccessible = true;
  if (query.isAccessible === 'false') filter.isAccessible = false;
  if (query.isSmoking === 'true') filter.isSmoking = true;
  if (query.isSmoking === 'false') filter.isSmoking = false;

  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ roomNumber: regex }, { wing: regex }, { notes: regex }, { features: regex }];
  }

  const sortMap = {
    roomNumber: { roomNumber: 1 },
    '-roomNumber': { roomNumber: -1 },
    floor: { floor: 1, roomNumber: 1 },
    '-floor': { floor: -1, roomNumber: 1 },
    status: { status: 1, roomNumber: 1 },
  };
  const sort = sortMap[query.sort] || { floor: 1, roomNumber: 1 };

  const [items, total] = await Promise.all([
    Room.find(filter)
      .populate('roomType', 'name code baseRateMinor maxAdults maxChildren maxOccupancy view')
      .populate('connectingRooms', 'roomNumber floor status')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Room.countDocuments(filter),
  ]);

  return {
    items,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function getRoomById(req, id) {
  const room = await Room.findById(id)
    .populate('branch', 'name code timezone currency')
    .populate(
      'roomType',
      'name code baseRateMinor maxAdults maxChildren maxOccupancy bedConfig view'
    )
    .populate('connectingRooms', 'roomNumber floor wing status')
    .populate('statusHistory.changedBy', 'firstName lastName email')
    .lean();

  if (!room) throw new NotFoundError('Room not found');
  ensureBranchAccess(req, room.branch?._id || room.branch);

  const now = new Date();
  const roomBookings = await Booking.find({
    branch: room.branch?._id || room.branch,
    isDeleted: false,
    status: { $in: ACTIVE_BOOKING_STATUSES },
    'lines.assignedRooms': room._id,
    checkOut: { $gte: now },
  })
    .populate('guest', 'firstName lastName isVip tags')
    .select('reference status checkIn checkOut nights guest adults children')
    .sort({ checkIn: 1 })
    .lean();

  const currentBooking =
    roomBookings.find((b) => b.status === 'Checked-in') ||
    roomBookings.find((b) => new Date(b.checkIn) <= now && new Date(b.checkOut) > now) ||
    null;
  const nextBooking =
    roomBookings.find(
      (b) => String(b._id) !== String(currentBooking?._id) && new Date(b.checkIn) >= now
    ) || (currentBooking ? null : roomBookings[0] || null);

  const allowedTransitions = getAllowedTransitions(
    room.status,
    req.user?.roleName,
    req.user?.permissions
  );

  return { room, currentBooking, nextBooking, allowedTransitions };
}

export async function createRoom(req, payload) {
  const branchId = resolveBranchForRequest(req, payload.branch);
  if (!branchId) throw new BadRequestError('Branch is required to create a room');

  const rt = await RoomType.findOne({
    _id: payload.roomType,
    branch: branchId,
    isArchived: { $ne: true },
  }).lean();
  if (!rt) throw new NotFoundError('Room type not found in the specified branch');

  const exists = await Room.exists({ branch: branchId, roomNumber: payload.roomNumber });
  if (exists) {
    throw new ConflictError(`Room number "${payload.roomNumber}" already exists in this branch`);
  }

  const room = await Room.create({
    branch: branchId,
    roomType: payload.roomType,
    roomNumber: payload.roomNumber,
    floor: payload.floor,
    wing: payload.wing || '',
    isAccessible: Boolean(payload.isAccessible),
    isSmoking: Boolean(payload.isSmoking),
    features: payload.features || [],
    connectingRooms: [],
    notes: payload.notes || '',
    isActive: payload.isActive ?? true,
    isArchived: false,
  });

  if (payload.connectingRooms?.length) {
    const linked = await syncConnectingRooms(branchId, room._id, payload.connectingRooms, []);
    room.connectingRooms = linked;
    await room.save();
  }

  await syncFutureAllocationsCapacity(branchId, payload.roomType);
  await audit(req, 'room.create', 'Room', null, room.toObject(), String(room._id));

  return { room };
}

export async function bulkCreateRooms(req, payload) {
  const branchId = resolveBranchForRequest(req, payload.branch);
  if (!branchId) throw new BadRequestError('Branch is required to bulk create rooms');

  const rt = await RoomType.findOne({
    _id: payload.roomType,
    branch: branchId,
    isArchived: { $ne: true },
  }).lean();
  if (!rt) throw new NotFoundError('Room type not found in the specified branch');

  const roomNumbers = [];
  for (let n = payload.startNumber; n <= payload.endNumber; n += 1) {
    roomNumbers.push(`${payload.prefix || ''}${n}`);
  }

  const existing = await Room.find({
    branch: branchId,
    roomNumber: { $in: roomNumbers },
  })
    .select('roomNumber')
    .lean();

  if (existing.length > 0) {
    const conflicts = existing.map((e) => ({
      field: 'roomNumber',
      message: `Room number "${e.roomNumber}" already exists`,
    }));
    throw new ConflictError(
      `Cannot bulk create: ${existing.map((e) => e.roomNumber).join(', ')} already exist in this branch`,
      conflicts
    );
  }

  const docs = roomNumbers.map((roomNumber) => ({
    branch: branchId,
    roomType: payload.roomType,
    roomNumber,
    floor: payload.floor,
    wing: payload.wing || '',
    isAccessible: Boolean(payload.isAccessible),
    isSmoking: Boolean(payload.isSmoking),
    features: payload.features || [],
    notes: payload.notes || '',
    isActive: true,
    isArchived: false,
  }));

  const created = await Room.insertMany(docs);
  await syncFutureAllocationsCapacity(branchId, payload.roomType);
  await audit(req, 'room.bulk_create', 'Room', null, {
    branch: branchId,
    roomType: payload.roomType,
    count: created.length,
    range: `${roomNumbers[0]}..${roomNumbers[roomNumbers.length - 1]}`,
  });

  return { createdCount: created.length, rooms: created };
}

export async function cloneRoom(req, sourceId, payload) {
  const source = await Room.findById(sourceId).lean();
  if (!source || source.isArchived) throw new NotFoundError('Source room not found');
  ensureBranchAccess(req, source.branch);

  const exists = await Room.exists({ branch: source.branch, roomNumber: payload.roomNumber });
  if (exists) {
    throw new ConflictError(`Room number "${payload.roomNumber}" already exists in this branch`);
  }

  const cloned = await Room.create({
    branch: source.branch,
    roomType: source.roomType,
    roomNumber: payload.roomNumber,
    floor: payload.floor ?? source.floor,
    wing: payload.wing ?? source.wing,
    isAccessible: source.isAccessible,
    isSmoking: source.isSmoking,
    features: [...(source.features || [])],
    notes: payload.notes ?? source.notes,
    isActive: true,
    isArchived: false,
  });

  await syncFutureAllocationsCapacity(source.branch, source.roomType);
  await audit(
    req,
    'room.clone',
    'Room',
    { sourceRoomId: String(source._id), sourceRoomNumber: source.roomNumber },
    cloned.toObject(),
    String(cloned._id)
  );

  return { room: cloned };
}

export async function updateRoom(req, id, payload) {
  const room = await Room.findById(id);
  if (!room || room.isArchived) throw new NotFoundError('Room not found');
  ensureBranchAccess(req, room.branch);

  const before = room.toObject();
  const prevType = String(room.roomType);

  if (payload.roomNumber && payload.roomNumber !== room.roomNumber) {
    const clash = await Room.exists({
      _id: { $ne: room._id },
      branch: room.branch,
      roomNumber: payload.roomNumber,
    });
    if (clash) {
      throw new ConflictError(`Room number "${payload.roomNumber}" already exists in this branch`);
    }
    room.roomNumber = payload.roomNumber;
  }

  if (payload.roomType && String(payload.roomType) !== prevType) {
    const validType = await RoomType.exists({
      _id: payload.roomType,
      branch: room.branch,
      isArchived: { $ne: true },
    });
    if (!validType) throw new NotFoundError('Target room type not found in this branch');
    room.roomType = payload.roomType;
  }

  if (payload.connectingRooms !== undefined) {
    room.connectingRooms = await syncConnectingRooms(
      room.branch,
      room._id,
      payload.connectingRooms,
      room.connectingRooms
    );
  }

  Object.assign(room, {
    ...(payload.floor !== undefined ? { floor: payload.floor } : {}),
    ...(payload.wing !== undefined ? { wing: payload.wing } : {}),
    ...(payload.isAccessible !== undefined ? { isAccessible: payload.isAccessible } : {}),
    ...(payload.isSmoking !== undefined ? { isSmoking: payload.isSmoking } : {}),
    ...(payload.features !== undefined ? { features: payload.features } : {}),
    ...(payload.notes !== undefined ? { notes: payload.notes } : {}),
    ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
  });

  await room.save();

  if (payload.roomType && String(payload.roomType) !== prevType) {
    await Promise.all([
      syncFutureAllocationsCapacity(room.branch, prevType),
      syncFutureAllocationsCapacity(room.branch, room.roomType),
    ]);
  } else if (payload.isActive !== undefined) {
    await syncFutureAllocationsCapacity(room.branch, room.roomType);
  }

  await audit(req, 'room.update', 'Room', before, room.toObject(), String(room._id));
  return { room };
}

export async function archiveRoom(req, id) {
  const room = await Room.findById(id);
  if (!room || room.isArchived) throw new NotFoundError('Room not found');
  ensureBranchAccess(req, room.branch);

  if (room.status === 'Occupied') {
    throw new ConflictError('Cannot archive an occupied room; check out the guest first');
  }

  const now = new Date();
  const futureAssigned = await Booking.find({
    branch: room.branch,
    isDeleted: false,
    status: { $in: ACTIVE_BOOKING_STATUSES },
    'lines.assignedRooms': room._id,
    checkOut: { $gt: now },
  })
    .select('reference status checkIn checkOut')
    .lean();

  if (futureAssigned.length > 0) {
    throw new ConflictError(
      'Cannot archive room while assigned to active or upcoming reservations',
      futureAssigned.map(summarizeBooking)
    );
  }

  const before = room.toObject();
  await syncConnectingRooms(room.branch, room._id, [], room.connectingRooms);

  room.connectingRooms = [];
  room.isArchived = true;
  room.isActive = false;
  await room.save();

  await syncFutureAllocationsCapacity(room.branch, room.roomType);
  await audit(req, 'room.archive', 'Room', before, room.toObject(), String(room._id));
  return { archived: true, room };
}

async function ensureAndCheckOooMutation({
  room,
  timezone,
  oldStart = null,
  oldEnd = null,
  newStart = null,
  newEnd = null,
  excludeBlockId = null,
}) {
  const newNights = newStart && newEnd ? getNightDates(newStart, newEnd, timezone) : [];
  const oldNights = oldStart && oldEnd ? getNightDates(oldStart, oldEnd, timezone) : [];

  if (newStart && newEnd && newNights.length === 0) {
    throw new ValidationError('Out-of-order end date must be after start date');
  }

  if (newStart && newEnd) {
    const overlappingOwn = (room.outOfOrderBlocks || []).find(
      (b) =>
        b.status !== 'Cancelled' &&
        (!excludeBlockId || String(b._id) !== String(excludeBlockId)) &&
        rangesOverlap(newStart, newEnd, b.startDate, b.endDate)
    );
    if (overlappingOwn) {
      throw new ConflictError('This room already has an active out-of-order block in that range');
    }
  }

  const deltaByIso = new Map();
  for (const d of oldNights) {
    const iso = d.toISOString();
    deltaByIso.set(iso, (deltaByIso.get(iso) || 0) - 1);
  }
  for (const d of newNights) {
    const iso = d.toISOString();
    deltaByIso.set(iso, (deltaByIso.get(iso) || 0) + 1);
  }

  if (newStart && newEnd) {
    const directConflicts = await Booking.find({
      branch: room.branch,
      isDeleted: false,
      status: { $in: ACTIVE_BOOKING_STATUSES },
      'lines.assignedRooms': room._id,
      checkIn: { $lt: newEnd },
      checkOut: { $gt: newStart },
    })
      .select('reference status checkIn checkOut guest')
      .lean();

    if (directConflicts.length > 0) {
      throw new ConflictError(
        `Cannot set out-of-order block: room ${room.roomNumber} is assigned to existing booking(s)`,
        directConflicts.map(summarizeBooking)
      );
    }
  }

  const activePhysicalCount = await Room.countDocuments({
    branch: room.branch,
    roomType: room.roomType,
    isActive: true,
    isArchived: false,
  });

  const allDates = [...deltaByIso.keys()].map((iso) => new Date(iso));
  if (allDates.length === 0) return;

  await Promise.all(
    allDates.map((date) =>
      RoomAllocation.findOneAndUpdate(
        { branch: room.branch, roomType: room.roomType, date },
        {
          $setOnInsert: {
            branch: room.branch,
            roomType: room.roomType,
            date,
            totalSellable: activePhysicalCount,
            held: 0,
            booked: 0,
            outOfOrder: 0,
          },
        },
        { upsert: true, new: true }
      )
    )
  );

  const allocDocs = await RoomAllocation.find({
    branch: room.branch,
    roomType: room.roomType,
    date: { $in: allDates },
  }).lean();
  const allocMap = new Map(allocDocs.map((a) => [a.date.toISOString(), a]));

  const minDate = new Date(Math.min(...allDates.map((d) => d.getTime())));
  const maxDateEnd = new Date(Math.max(...allDates.map((d) => d.getTime())) + 86_400_000);

  const activeTypeBookings = await Booking.find({
    branch: room.branch,
    isDeleted: false,
    status: { $in: ACTIVE_BOOKING_STATUSES },
    'lines.roomType': room.roomType,
    checkIn: { $lt: maxDateEnd },
    checkOut: { $gt: minDate },
  })
    .select('reference status checkIn checkOut guest lines')
    .lean();

  const conflictingMap = new Map();
  let capacityViolation = false;

  for (const [iso, delta] of deltaByIso.entries()) {
    if (delta <= 0) continue;

    const nightStart = new Date(iso);
    const nightEnd = new Date(nightStart.getTime() + 86_400_000);
    const alloc = allocMap.get(iso);

    let bookingsQty = 0;
    const nightConflicts = [];
    for (const b of activeTypeBookings) {
      if (rangesOverlap(b.checkIn, b.checkOut, nightStart, nightEnd)) {
        const typeQty = (b.lines || [])
          .filter((l) => String(l.roomType) === String(room.roomType))
          .reduce((sum, l) => sum + (l.quantity || 1), 0);
        if (typeQty > 0) {
          bookingsQty += typeQty;
          nightConflicts.push(b);
        }
      }
    }

    const used = Math.max((alloc?.booked || 0) + (alloc?.held || 0), bookingsQty);
    const projectedOoo = Math.max(0, (alloc?.outOfOrder || 0) + delta);
    const totalSellable = alloc?.totalSellable ?? activePhysicalCount;

    if (used + projectedOoo > totalSellable) {
      capacityViolation = true;
      for (const c of nightConflicts) {
        conflictingMap.set(String(c._id), summarizeBooking(c));
      }
    }
  }

  if (capacityViolation) {
    const conflicts = [...conflictingMap.values()];
    throw new ConflictError(
      'Out-of-order block would exceed sellable capacity for existing bookings',
      conflicts
    );
  }

  for (const [iso, delta] of deltaByIso.entries()) {
    if (delta === 0) continue;
    const date = new Date(iso);
    const alloc = allocMap.get(iso);
    const nextOoo = Math.max(0, (alloc?.outOfOrder || 0) + delta);
    await RoomAllocation.updateOne(
      { branch: room.branch, roomType: room.roomType, date },
      { $set: { outOfOrder: nextOoo } }
    );
  }
}

export async function createOooBlock(req, roomId, payload) {
  const room = await Room.findById(roomId);
  if (!room || room.isArchived) throw new NotFoundError('Room not found');
  ensureBranchAccess(req, room.branch);

  const branch = await Branch.findById(room.branch).select('timezone').lean();
  const tz = branch?.timezone || 'UTC';
  const startDate = toBranchCalendarDay(payload.startDate, tz);
  const endDate = toBranchCalendarDay(payload.endDate, tz);

  await ensureAndCheckOooMutation({
    room,
    timezone: tz,
    newStart: startDate,
    newEnd: endDate,
  });

  room.outOfOrderBlocks.push({
    startDate,
    endDate,
    reason: payload.reason,
    status: 'Active',
    createdBy: req.user.id,
    ticket: payload.ticket || null,
  });
  await room.save();

  const block = room.outOfOrderBlocks[room.outOfOrderBlocks.length - 1];
  await audit(
    req,
    'room.ooo_create',
    'Room',
    null,
    {
      roomId: String(room._id),
      blockId: String(block._id),
      startDate,
      endDate,
      reason: payload.reason,
    },
    String(room._id)
  );

  return { block, room };
}

export async function updateOooBlock(req, roomId, blockId, payload) {
  const room = await Room.findById(roomId);
  if (!room || room.isArchived) throw new NotFoundError('Room not found');
  ensureBranchAccess(req, room.branch);

  const block = room.outOfOrderBlocks.id(blockId);
  if (!block || block.status === 'Cancelled') {
    throw new NotFoundError('Active out-of-order block not found');
  }

  const branch = await Branch.findById(room.branch).select('timezone').lean();
  const tz = branch?.timezone || 'UTC';

  const oldStart = toBranchCalendarDay(block.startDate, tz);
  const oldEnd = toBranchCalendarDay(block.endDate, tz);
  const newStart = payload.startDate ? toBranchCalendarDay(payload.startDate, tz) : oldStart;
  const newEnd = payload.endDate ? toBranchCalendarDay(payload.endDate, tz) : oldEnd;

  await ensureAndCheckOooMutation({
    room,
    timezone: tz,
    oldStart,
    oldEnd,
    newStart,
    newEnd,
    excludeBlockId: blockId,
  });

  const before = block.toObject();
  block.startDate = newStart;
  block.endDate = newEnd;
  if (payload.reason !== undefined) block.reason = payload.reason;
  await room.save();

  await audit(req, 'room.ooo_update', 'Room', before, block.toObject(), String(room._id));
  return { block, room };
}

export async function cancelOooBlock(req, roomId, blockId) {
  const room = await Room.findById(roomId);
  if (!room || room.isArchived) throw new NotFoundError('Room not found');
  ensureBranchAccess(req, room.branch);

  const block = room.outOfOrderBlocks.id(blockId);
  if (!block || block.status === 'Cancelled') {
    throw new NotFoundError('Active out-of-order block not found');
  }

  const branch = await Branch.findById(room.branch).select('timezone').lean();
  const tz = branch?.timezone || 'UTC';
  const oldStart = toBranchCalendarDay(block.startDate, tz);
  const oldEnd = toBranchCalendarDay(block.endDate, tz);

  await ensureAndCheckOooMutation({
    room,
    timezone: tz,
    oldStart,
    oldEnd,
  });

  const before = block.toObject();
  block.status = 'Cancelled';
  block.cancelledAt = new Date();
  block.cancelledBy = req.user.id;
  await room.save();

  await audit(req, 'room.ooo_cancel', 'Room', before, block.toObject(), String(room._id));
  return { block, room };
}

export async function getRoomHistory(req, roomId) {
  const room = await Room.findById(roomId)
    .populate('statusHistory.changedBy', 'firstName lastName role')
    .lean();
  if (!room) throw new NotFoundError('Room not found');
  ensureBranchAccess(req, room.branch);

  const [stays, maintenanceEvents] = await Promise.all([
    Booking.find({ 'lines.assignedRooms': room._id, isDeleted: false })
      .populate('guest', 'firstName lastName email')
      .select('reference status checkIn checkOut nights guest adults children createdAt')
      .sort({ checkIn: -1 })
      .lean(),
    MaintenanceTicket.find({ room: room._id })
      .populate('reportedBy assignedTo', 'firstName lastName')
      .select(
        'ticketNumber title category priority status roomOutOfOrder createdAt resolvedAt slaDueAt'
      )
      .sort({ createdAt: -1 })
      .lean(),
  ]);

  const timeline = [
    ...(room.statusHistory || []).map((entry) => ({
      type: 'status',
      timestamp: entry.changedAt,
      summary: `${entry.fromStatus || 'Initial'} -> ${entry.toStatus}`,
      reason: entry.reason || '',
      actor: entry.changedBy || null,
    })),
    ...stays.map((stay) => ({
      type: 'stay',
      timestamp: stay.checkIn,
      summary: `Reservation ${stay.reference} (${stay.status})`,
      reference: stay.reference,
      status: stay.status,
      checkIn: stay.checkIn,
      checkOut: stay.checkOut,
      guest: stay.guest || null,
    })),
    ...maintenanceEvents.map((ticket) => ({
      type: 'maintenance',
      timestamp: ticket.createdAt,
      summary: `${ticket.ticketNumber}: ${ticket.title} (${ticket.status})`,
      ticketNumber: ticket.ticketNumber,
      category: ticket.category,
      priority: ticket.priority,
      status: ticket.status,
      resolvedAt: ticket.resolvedAt,
    })),
  ].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  return {
    room: {
      _id: room._id,
      roomNumber: room.roomNumber,
      floor: room.floor,
      status: room.status,
    },
    statusHistory: room.statusHistory || [],
    stays,
    maintenanceEvents,
    timeline,
  };
}

export async function getRoomRack(req, query = {}) {
  let branchId = resolveBranchForRequest(req, query.branchId);

  if (!branchId && req.user?.roleName === 'Super Admin') {
    const firstBranch = await Branch.findOne({ isDeleted: false })
      .sort({ name: 1 })
      .select('_id')
      .lean();
    branchId = firstBranch ? String(firstBranch._id) : null;
  }

  if (!branchId) {
    return {
      branchId: null,
      branch: null,
      rooms: [],
      roomTypes: [],
      floors: [],
      summaryCounts: Object.fromEntries(ROOM_STATUSES.map((s) => [s, 0])),
    };
  }

  const branch = await Branch.findOne({ _id: branchId, isDeleted: false })
    .select('name code timezone currency checkInTime checkOutTime')
    .lean();
  if (!branch) throw new NotFoundError('Branch not found');

  const tz = branch.timezone || 'UTC';
  const todayStart = toBranchCalendarDay(new Date(), tz);
  const tomorrowStart = new Date(todayStart.getTime() + 86_400_000);

  const [rooms, roomTypes, activeBookings, openTickets, activeTasks] = await Promise.all([
    Room.find({ branch: branchId, isArchived: { $ne: true } })
      .populate(
        'roomType',
        'name code baseRateMinor maxAdults maxChildren maxOccupancy bedConfig view'
      )
      .populate('connectingRooms', 'roomNumber floor')
      .sort({ floor: 1, roomNumber: 1 })
      .lean(),
    RoomType.find({ branch: branchId, isArchived: { $ne: true } })
      .select('name code baseRateMinor sortOrder isActive')
      .sort({ sortOrder: 1, name: 1 })
      .lean(),
    Booking.find({
      branch: branchId,
      isDeleted: false,
      status: { $in: ACTIVE_BOOKING_STATUSES },
      checkOut: { $gt: todayStart },
    })
      .populate('guest', 'firstName lastName isVip tags')
      .select('reference status checkIn checkOut nights guest lines.assignedRooms')
      .sort({ checkIn: 1 })
      .lean(),
    MaintenanceTicket.find({
      branch: branchId,
      room: { $ne: null },
      status: { $nin: ['Resolved', 'Closed'] },
    })
      .select('room priority status title ticketNumber')
      .lean(),
    HousekeepingTask.find({
      branch: branchId,
      status: 'In Progress',
    })
      .select('room taskType status')
      .lean(),
  ]);

  const bookingsByRoom = new Map();
  for (const b of activeBookings) {
    for (const line of b.lines || []) {
      for (const rId of line.assignedRooms || []) {
        const key = String(rId);
        if (!bookingsByRoom.has(key)) bookingsByRoom.set(key, []);
        bookingsByRoom.get(key).push(b);
      }
    }
  }

  const openMaintRoomIds = new Set(openTickets.map((t) => String(t.room)));
  const inProgressCleanRoomIds = new Set(activeTasks.map((t) => String(t.room)));

  const summaryCounts = Object.fromEntries(ROOM_STATUSES.map((s) => [s, 0]));
  const floorSet = new Set();

  const enrichedRooms = rooms.map((r) => {
    const rid = String(r._id);
    floorSet.add(r.floor);
    summaryCounts[r.status] = (summaryCounts[r.status] || 0) + 1;

    const assigned = bookingsByRoom.get(rid) || [];
    const currentBooking =
      assigned.find((b) => b.status === 'Checked-in') ||
      (r.status === 'Occupied'
        ? assigned.find((b) => new Date(b.checkIn) <= tomorrowStart) || null
        : null);

    const nextBooking =
      assigned.find(
        (b) =>
          String(b._id) !== String(currentBooking?._id) &&
          b.status !== 'Checked-in' &&
          new Date(b.checkIn) >= todayStart
      ) || null;

    const occupantSurname =
      r.status === 'Occupied' && currentBooking?.guest?.lastName
        ? currentBooking.guest.lastName
        : null;

    const vipGuestOnCurrent =
      Boolean(currentBooking?.guest?.isVip) ||
      Boolean(currentBooking?.guest?.tags?.includes('VIP'));
    const vipGuestArrivingToday =
      Boolean(nextBooking) &&
      new Date(nextBooking.checkIn) < tomorrowStart &&
      (Boolean(nextBooking.guest?.isVip) || Boolean(nextBooking.guest?.tags?.includes('VIP')));

    const featureSet = (r.features || []).map((f) => f.toUpperCase());
    const dnd = featureSet.includes('DND') || /\bDND\b/i.test(r.notes || '');

    return {
      ...r,
      occupantSurname,
      currentBooking: currentBooking
        ? {
            _id: currentBooking._id,
            reference: currentBooking.reference,
            status: currentBooking.status,
            checkIn: currentBooking.checkIn,
            checkOut: currentBooking.checkOut,
            guest: currentBooking.guest,
          }
        : null,
      nextBooking: nextBooking
        ? {
            _id: nextBooking._id,
            reference: nextBooking.reference,
            status: nextBooking.status,
            checkIn: nextBooking.checkIn,
            checkOut: nextBooking.checkOut,
            guest: nextBooking.guest,
          }
        : null,
      flags: {
        vipArrival: vipGuestOnCurrent || vipGuestArrivingToday,
        dnd,
        cleaningInProgress: r.status === 'Cleaning' || inProgressCleanRoomIds.has(rid),
        maintenance:
          r.status === 'Maintenance' || r.status === 'Out of Order' || openMaintRoomIds.has(rid),
      },
      allowedTransitions: getAllowedTransitions(
        r.status,
        req.user?.roleName,
        req.user?.permissions
      ),
    };
  });

  return {
    branchId: String(branch._id),
    branch,
    rooms: enrichedRooms,
    roomTypes,
    floors: [...floorSet].sort((a, b) => a - b),
    summaryCounts,
  };
}
