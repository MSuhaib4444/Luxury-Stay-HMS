import {
  Booking,
  Branch,
  MaintenanceTicket,
  Notification,
  PreventiveSchedule,
  Role,
  Room,
  User,
} from '../models/index.js';
import { DOMAIN_EVENTS, emitDomainEvent } from '../events/domainEvents.js';
import { emitToBranch, getIO } from '../sockets/index.js';
import { audit } from '../utils/audit.js';
import { toBranchCalendarDay } from '../utils/dates.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { nextSequence } from './sequence.service.js';
import { resolveBranchForRequest } from './roomType.service.js';
import { transitionRoomStatus } from './roomStatus.service.js';
import * as roomService from './room.service.js';

const SLA_TARGETS_HOURS = {
  Urgent: { response: 0.5, resolution: 2 },
  High: { response: 2, resolution: 8 },
  Medium: { response: 4, resolution: 24 },
  Low: { response: 12, resolution: 72 },
};

export const ALLOWED_TICKET_TRANSITIONS = {
  New: ['Assigned', 'In Progress', 'Closed'],
  Open: ['Assigned', 'In Progress', 'Closed'],
  Assigned: ['In Progress', 'Waiting for Parts', 'Resolved', 'Closed'],
  'In Progress': ['Waiting for Parts', 'Resolved', 'Assigned'],
  'Waiting for Parts': ['In Progress', 'Assigned', 'Resolved'],
  'Waiting Parts': ['In Progress', 'Assigned', 'Resolved'],
  Resolved: ['Verified', 'Reopened', 'Closed'],
  Verified: ['Closed', 'Reopened'],
  Closed: ['Reopened'],
  Reopened: ['Assigned', 'In Progress', 'Closed'],
};

const OPEN_TICKET_STATUSES = [
  'New',
  'Open',
  'Assigned',
  'In Progress',
  'Waiting for Parts',
  'Waiting Parts',
  'Reopened',
];

function resolveMaintBranch(req, explicitBranch = null) {
  const id = resolveBranchForRequest(req, explicitBranch);
  if (!id) throw new BadRequestError('Branch is required');
  return id;
}

function computeSlaDeadlines(priority = 'Medium', baseDate = new Date()) {
  const cfg = SLA_TARGETS_HOURS[priority] || SLA_TARGETS_HOURS.Medium;
  const responseSlaDueAt = new Date(baseDate.getTime() + cfg.response * 3_600_000);
  const resolutionSlaDueAt = new Date(baseDate.getTime() + cfg.resolution * 3_600_000);
  return {
    responseSlaDueAt,
    resolutionSlaDueAt,
    slaDueAt: resolutionSlaDueAt,
  };
}

function canVerifyOrManageBranch(req) {
  if (!req?.user) return false;
  if (req.user.roleName === 'Super Admin') return true;
  const perms = req.user.permissions || [];
  return perms.includes('maintenance.verify');
}

function assertTicketReadAccess(req, ticket) {
  if (req.user?.roleName === 'Guest') {
    const isOwnReport = String(ticket.reportedBy?._id || ticket.reportedBy) === String(req.user.id);
    const isOwnGuest =
      ticket.guest &&
      req.user.guestProfile &&
      String(ticket.guest?._id || ticket.guest) === String(req.user.guestProfile);
    if (!isOwnReport && !isOwnGuest) {
      throw new ForbiddenError('Guests may only view their own maintenance reports');
    }
    return;
  }
  resolveMaintBranch(req, ticket.branch);
}

function assertTechnicianOrManagerMutationAccess(req, ticket) {
  if (canVerifyOrManageBranch(req)) return;
  if (req.user?.roleName === 'Maintenance Technician') {
    const assigneeId = String(ticket.assignedTo?._id || ticket.assignedTo || '');
    if (assigneeId && assigneeId !== String(req.user.id)) {
      throw new ForbiddenError('Technicians may only update tickets assigned to themselves');
    }
  }
}

async function populateTicket(ticketOrId) {
  const id = ticketOrId?._id || ticketOrId;
  return MaintenanceTicket.findById(id)
    .populate({
      path: 'room',
      select: 'roomNumber floor wing status roomType outOfOrderBlocks',
      populate: { path: 'roomType', select: 'name code' },
    })
    .populate('assignedTo', 'firstName lastName email specialties')
    .populate('reportedBy', 'firstName lastName email')
    .populate('verifiedBy', 'firstName lastName email')
    .populate('escalatedTo', 'firstName lastName email')
    .populate('guest', 'firstName lastName email vipTier')
    .populate('booking', 'reference status checkIn checkOut')
    .populate('comments.author', 'firstName lastName')
    .populate('workLog.technician', 'firstName lastName')
    .populate('statusHistory.changedBy', 'firstName lastName')
    .lean();
}

async function notifyUsers({ userIds = [], branchId, title, body, link = '/console/maintenance' }) {
  const uniqueIds = [...new Set(userIds.filter(Boolean).map(String))];
  if (!uniqueIds.length) return;
  try {
    await Notification.insertMany(
      uniqueIds.map((uid) => ({
        user: uid,
        branch: branchId,
        channel: 'InApp',
        title,
        body,
        type: 'maintenance',
        link,
      }))
    );
    const io = getIO();
    if (io) {
      for (const uid of uniqueIds) {
        io.of('/staff')
          .to(`user:${uid}`)
          .emit('maintenance:notification', {
            title,
            body,
            link,
            branchId: String(branchId),
            createdAt: new Date().toISOString(),
          });
      }
    }
  } catch (err) {
    logger.warn('Failed creating maintenance notification', { error: err.message });
  }
}

async function getRoleUserIdsForBranch(branchId, roleSlugs = []) {
  const roles = await Role.find({ slug: { $in: roleSlugs } })
    .select('_id')
    .lean();
  if (!roles.length) return [];
  const users = await User.find({
    role: { $in: roles.map((r) => r._id) },
    branches: branchId,
    status: 'Active',
  })
    .select('_id')
    .lean();
  return users.map((u) => String(u._id));
}

function emitTicketEvent(branchId, event, ticket) {
  const bId = String(branchId);
  emitToBranch(bId, 'maintenance:ticket', {
    event,
    branchId: bId,
    ticketId: String(ticket._id),
    ticketNumber: ticket.ticketNumber,
    status: ticket.status,
    priority: ticket.priority,
    roomId: ticket.room?._id ? String(ticket.room._id) : ticket.room ? String(ticket.room) : null,
    roomNumber: ticket.room?.roomNumber || '',
    assignedTo: ticket.assignedTo?._id
      ? String(ticket.assignedTo._id)
      : ticket.assignedTo
        ? String(ticket.assignedTo)
        : null,
    timestamp: new Date().toISOString(),
  });
}

export async function detectBookingConflictsAndSuggestRelocation({
  branchId,
  room,
  startDate,
  endDate,
}) {
  if (!room) return [];

  const overlappingBookings = await Booking.find({
    branch: branchId,
    isDeleted: false,
    status: { $in: ['Pending', 'Confirmed', 'Checked-in'] },
    'lines.assignedRooms': room._id,
    checkIn: { $lt: endDate },
    checkOut: { $gt: startDate },
  })
    .populate('guest', 'firstName lastName email')
    .select('reference status checkIn checkOut guest lines contact')
    .lean();

  if (!overlappingBookings.length) return [];

  const candidateRooms = await Room.find({
    branch: branchId,
    _id: { $ne: room._id },
    isActive: true,
    isArchived: false,
    status: { $in: ['Available', 'Ready'] },
  })
    .select('roomNumber floor roomType outOfOrderBlocks')
    .lean();

  const busyBookingsInBranch = await Booking.find({
    branch: branchId,
    isDeleted: false,
    status: { $in: ['Pending', 'Confirmed', 'Checked-in'] },
    checkIn: { $lt: endDate },
    checkOut: { $gt: startDate },
  })
    .select('checkIn checkOut lines.assignedRooms')
    .lean();

  const conflicts = [];
  for (const booking of overlappingBookings) {
    const sameTypeFirst = [
      ...candidateRooms.filter((r) => String(r.roomType) === String(room.roomType)),
      ...candidateRooms.filter((r) => String(r.roomType) !== String(room.roomType)),
    ];

    const replacement = sameTypeFirst.find((cand) => {
      const hasOoo = (cand.outOfOrderBlocks || []).some(
        (b) =>
          b.status === 'Active' &&
          new Date(b.startDate) < new Date(booking.checkOut) &&
          new Date(b.endDate) > new Date(booking.checkIn)
      );
      if (hasOoo) return false;
      const busy = busyBookingsInBranch.some((other) => {
        if (String(other._id) === String(booking._id)) return false;
        const overlaps =
          new Date(other.checkIn) < new Date(booking.checkOut) &&
          new Date(other.checkOut) > new Date(booking.checkIn);
        if (!overlaps) return false;
        return (other.lines || []).some((l) =>
          (l.assignedRooms || []).some((rid) => String(rid) === String(cand._id))
        );
      });
      return !busy;
    });

    const guestName = booking.guest?.firstName
      ? `${booking.guest.firstName} ${booking.guest.lastName || ''}`.trim()
      : booking.contact?.firstName
        ? `${booking.contact.firstName} ${booking.contact.lastName || ''}`.trim()
        : 'Guest';

    conflicts.push({
      bookingId: booking._id,
      reference: booking.reference,
      guestName,
      status: booking.status,
      checkIn: booking.checkIn,
      checkOut: booking.checkOut,
      suggestedRoomId: replacement?._id || null,
      suggestedRoomNumber: replacement?.roomNumber || '',
    });
  }

  return conflicts;
}

async function applyImpactInternal({ req, ticket, roomImpact, expectedReturnDate = null }) {
  if (!ticket.room) {
    throw new ValidationError('Room is required to apply room status impact');
  }
  const room = await Room.findOne({ _id: ticket.room, isArchived: false });
  if (!room) throw new NotFoundError('Room not found');

  const branch = await Branch.findById(room.branch).select('timezone').lean();
  const tz = branch?.timezone || 'UTC';
  const startDate = toBranchCalendarDay(new Date(), tz);
  const resolvedEnd = expectedReturnDate
    ? toBranchCalendarDay(expectedReturnDate, tz)
    : new Date(startDate.getTime() + 2 * 86_400_000);
  const endDate =
    resolvedEnd > startDate ? resolvedEnd : new Date(startDate.getTime() + 86_400_000);

  const conflicts = await detectBookingConflictsAndSuggestRelocation({
    branchId: room.branch,
    room,
    startDate,
    endDate,
  });

  if (conflicts.length > 0) {
    const mgrAndRecIds = await getRoleUserIdsForBranch(room.branch, [
      'branch-manager',
      'receptionist',
    ]);
    const summaryText = conflicts
      .map(
        (c) =>
          `${c.reference} (${c.guestName})${c.suggestedRoomNumber ? ` -> relocate to Room ${c.suggestedRoomNumber}` : ' -> review alternative availability'}`
      )
      .join('; ');

    await notifyUsers({
      userIds: mgrAndRecIds,
      branchId: room.branch,
      title: `Booking Conflict Alert: Room ${room.roomNumber} (${ticket.ticketNumber})`,
      body: `Relocation needed: ${summaryText}`,
    });

    await emitDomainEvent(DOMAIN_EVENTS.MAINTENANCE_BOOKING_CONFLICT, {
      branchId: String(room.branch),
      ticketId: String(ticket._id),
      ticketNumber: ticket.ticketNumber,
      roomId: String(room._id),
      roomNumber: room.roomNumber,
      conflicts,
    });

    emitToBranch(String(room.branch), 'maintenance:conflict', {
      branchId: String(room.branch),
      ticketId: String(ticket._id),
      roomNumber: room.roomNumber,
      conflicts,
    });
  }

  if (roomImpact === 'Out of Order') {
    if (ticket.oooBlockId) {
      try {
        await roomService.cancelOooBlock(req, room._id, ticket.oooBlockId);
      } catch (err) {
        logger.debug('Prior OOO block already inactive', { error: err.message });
      }
      ticket.oooBlockId = null;
    }

    let oooResult;
    try {
      oooResult = await roomService.createOooBlock(req, room._id, {
        startDate,
        endDate,
        reason: `${ticket.ticketNumber}: ${ticket.title}`,
        ticket: ticket._id,
      });
    } catch (err) {
      if (err instanceof ConflictError) {
        ticket.conflictingBookingsSnapshot = conflicts;
        ticket.roomOutOfOrder = false;
        ticket.roomImpact = 'None';
        ticket.expectedReturnDate = endDate;
        await ticket.save();
        return { ticket, conflicts, applied: false };
      }
      throw err;
    }

    ticket.oooBlockId = oooResult.block._id;
    ticket.roomOutOfOrder = true;
    ticket.roomImpact = 'Out of Order';
    ticket.expectedReturnDate = endDate;
    ticket.conflictingBookingsSnapshot = conflicts;
    await ticket.save();

    if (room.status !== 'Out of Order' && room.status !== 'Occupied') {
      await transitionRoomStatus({
        req,
        roomId: room._id,
        toStatus: 'Out of Order',
        reason: `${ticket.ticketNumber}: ${ticket.title}`,
        bypassRoleCheck: true,
      });
    }

    return { ticket, conflicts, applied: true };
  }

  if (roomImpact === 'Maintenance') {
    if (ticket.oooBlockId) {
      try {
        await roomService.cancelOooBlock(req, room._id, ticket.oooBlockId);
      } catch (err) {
        logger.debug('Skipped OOO cancel', { error: err.message });
      }
      ticket.oooBlockId = null;
    }

    ticket.roomOutOfOrder = false;
    ticket.roomImpact = 'Maintenance';
    ticket.expectedReturnDate = expectedReturnDate ? endDate : null;
    ticket.conflictingBookingsSnapshot = conflicts;
    await ticket.save();

    if (['Available', 'Ready', 'Dirty', 'Cleaning'].includes(room.status)) {
      await transitionRoomStatus({
        req,
        roomId: room._id,
        toStatus: 'Maintenance',
        reason: `${ticket.ticketNumber}: ${ticket.title}`,
        bypassRoleCheck: true,
      });
    }

    return { ticket, conflicts };
  }

  return { ticket, conflicts };
}

async function releaseImpactInternal({ req, ticket, reason }) {
  if (!ticket.room) return;
  const room = await Room.findById(ticket.room);
  if (!room) return;

  if (ticket.oooBlockId) {
    try {
      await roomService.cancelOooBlock(req, room._id, ticket.oooBlockId);
    } catch (err) {
      logger.debug('OOO block already released', { error: err.message });
    }
    ticket.oooBlockId = null;
  }

  ticket.roomOutOfOrder = false;
  ticket.roomImpact = 'None';
  await ticket.save();

  if (['Maintenance', 'Out of Order'].includes(room.status)) {
    await transitionRoomStatus({
      req,
      roomId: room._id,
      toStatus: 'Dirty',
      reason: reason || `Maintenance ${ticket.ticketNumber} verified — return to housekeeping`,
      bypassRoleCheck: true,
    });

    await emitDomainEvent(DOMAIN_EVENTS.HOUSEKEEPING_TASK_REQUESTED, {
      branchId: String(room.branch),
      roomId: String(room._id),
      roomNumber: room.roomNumber,
      taskType: 'CheckoutClean',
      priority: 'High',
      reference: `${ticket.ticketNumber} release`,
    });
  }
}

export async function createTicket({ req, body, files = [] }) {
  const isGuest = req.user?.roleName === 'Guest';
  let branchId = null;
  let roomId = body.roomId || null;
  let bookingId = body.bookingId || null;
  let guestId = isGuest ? req.user.guestProfile : null;
  let reportedByRole = isGuest ? 'Guest' : req.user?.roleName || 'Staff';

  if (isGuest) {
    if (bookingId) {
      const booking = await Booking.findById(bookingId).lean();
      if (!booking) throw new NotFoundError('Booking not found');
      if (String(booking.guest) !== String(req.user.guestProfile)) {
        throw new ForbiddenError('Cannot report issue for another guest booking');
      }
      if (!['Confirmed', 'Checked-in'].includes(booking.status)) {
        throw new ConflictError('Issues may only be reported during confirmed or active stays');
      }
      branchId = String(booking.branch);
      const assigned = booking.lines?.flatMap((l) => l.assignedRooms || []) || [];
      if (!roomId && assigned.length) roomId = assigned[0];
      if (roomId && assigned.length && !assigned.some((r) => String(r) === String(roomId))) {
        throw new ForbiddenError('Requested room does not belong to your stay');
      }
    } else if (roomId) {
      const activeBooking = await Booking.findOne({
        guest: req.user.guestProfile,
        status: 'Checked-in',
        'lines.assignedRooms': roomId,
      }).lean();
      if (!activeBooking) {
        throw new ForbiddenError('No active stay found for the selected room');
      }
      branchId = String(activeBooking.branch);
      bookingId = activeBooking._id;
    } else {
      throw new ValidationError('Select your stay or room to submit a maintenance report');
    }
  } else {
    branchId = resolveMaintBranch(req, body.branchId);
  }

  let room = null;
  if (roomId) {
    room = await Room.findOne({ _id: roomId, isArchived: false }).lean();
    if (!room) throw new NotFoundError('Room not found');
    if (String(room.branch) !== String(branchId)) {
      throw new ForbiddenError('Room does not belong to the active branch');
    }
  }

  let validAssignee = null;
  if (body.assignedTo && !isGuest) {
    const tech = await User.findOne({
      _id: body.assignedTo,
      branches: branchId,
      status: 'Active',
    }).lean();
    if (!tech) throw new BadRequestError('Assigned technician is not active in this branch');
    validAssignee = tech._id;
  }

  const now = new Date();
  const priority = body.priority || 'Medium';
  const sla = computeSlaDeadlines(priority, now);
  const ticketNumber = await nextSequence('MNT');
  const initialStatus = validAssignee ? 'Assigned' : 'New';

  const photos = (files || []).map((f) => ({
    url: `/uploads/${f.filename}`,
    originalName: f.originalname || f.filename,
    uploadedAt: now,
  }));

  const ticket = await MaintenanceTicket.create({
    ticketNumber,
    branch: branchId,
    room: room ? room._id : null,
    booking: bookingId || null,
    guest: guestId || null,
    reportedByRole,
    location: body.location || '',
    title: body.title,
    description: body.description,
    category: body.category || 'General',
    severity: body.severity || 'Moderate',
    priority,
    status: initialStatus,
    ...sla,
    firstRespondedAt: validAssignee ? now : null,
    assignedTo: validAssignee,
    reportedBy: req.user.id,
    roomOutOfOrder: false,
    roomImpact: 'None',
    photos,
    statusHistory: [
      {
        fromStatus: '',
        toStatus: initialStatus,
        changedBy: req.user.id,
        reason: isGuest ? 'Reported by guest' : 'Ticket created',
        changedAt: now,
      },
    ],
  });

  if (!isGuest && room && body.roomImpact && body.roomImpact !== 'None') {
    await applyImpactInternal({
      req,
      ticket,
      roomImpact: body.roomImpact,
      expectedReturnDate: body.expectedReturnDate || null,
    });
  }

  const pop = await populateTicket(ticket._id);
  await audit(
    req,
    'MAINTENANCE_TICKET_CREATED',
    'MaintenanceTicket',
    null,
    {
      ticketNumber,
      category: ticket.category,
      priority: ticket.priority,
      roomImpact: ticket.roomImpact,
    },
    String(ticket._id)
  );

  emitTicketEvent(branchId, 'ticket:created', pop);
  await emitDomainEvent(DOMAIN_EVENTS.MAINTENANCE_TICKET_CREATED, {
    branchId,
    ticketId: String(ticket._id),
    ticketNumber,
    priority: ticket.priority,
    category: ticket.category,
  });

  const notifyIds = validAssignee
    ? [validAssignee]
    : await getRoleUserIdsForBranch(branchId, ['branch-manager', 'maintenance-technician']);
  await notifyUsers({
    userIds: notifyIds,
    branchId,
    title: `Maintenance ${ticketNumber}: ${ticket.title}`,
    body: `${ticket.category} • Priority ${ticket.priority}${room ? ` • Room ${room.roomNumber}` : ''}`,
  });

  return pop;
}

export async function listTickets({ req, query = {} }) {
  const isGuest = req.user?.roleName === 'Guest';
  const filter = {};

  if (isGuest) {
    filter.$or = [
      { reportedBy: req.user.id },
      ...(req.user.guestProfile ? [{ guest: req.user.guestProfile }] : []),
    ];
  } else {
    const branchId = resolveMaintBranch(req, query.branchId);
    filter.branch = branchId;

    if (query.mine === 'true' || query.assignedTo === 'me') {
      filter.assignedTo = req.user.id;
    } else if (query.assignedTo === 'unassigned') {
      filter.assignedTo = null;
    } else if (query.assignedTo) {
      filter.assignedTo = query.assignedTo;
    }
  }

  if (query.status) {
    const statuses = String(query.status)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    filter.status = statuses.length > 1 ? { $in: statuses } : statuses[0];
  }
  if (query.category) filter.category = query.category;
  if (query.priority) filter.priority = query.priority;
  if (query.roomId) filter.room = query.roomId;
  if (query.breached === 'true') filter.slaResolutionBreached = true;
  if (query.search) {
    const rx = new RegExp(String(query.search).trim(), 'i');
    filter.$and = [
      ...(filter.$and || []),
      { $or: [{ ticketNumber: rx }, { title: rx }, { description: rx }, { location: rx }] },
    ];
  }

  const page = Math.max(1, Number(query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(query.limit || 50)));

  const [items, total] = await Promise.all([
    MaintenanceTicket.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate({
        path: 'room',
        select: 'roomNumber floor status roomType',
        populate: { path: 'roomType', select: 'name code' },
      })
      .populate('assignedTo', 'firstName lastName email specialties')
      .populate('reportedBy', 'firstName lastName email')
      .lean(),
    MaintenanceTicket.countDocuments(filter),
  ]);

  return {
    items,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function getTicketById({ req, ticketId }) {
  const ticket = await populateTicket(ticketId);
  if (!ticket) throw new NotFoundError('Maintenance ticket not found');
  assertTicketReadAccess(req, ticket);
  return ticket;
}

export async function suggestTechnicians({ req, branchId = null, category = 'General' }) {
  const resolvedBranchId = resolveMaintBranch(req, branchId);
  const techRole = await Role.findOne({ slug: 'maintenance-technician' }).select('_id').lean();
  if (!techRole) return [];

  const techs = await User.find({
    role: techRole._id,
    branches: resolvedBranchId,
    status: 'Active',
  })
    .select('firstName lastName email specialties')
    .sort({ firstName: 1 })
    .lean();

  if (!techs.length) return [];

  const openTickets = await MaintenanceTicket.find({
    branch: resolvedBranchId,
    assignedTo: { $in: techs.map((t) => t._id) },
    status: { $in: OPEN_TICKET_STATUSES },
  })
    .select('assignedTo')
    .lean();

  const resolvedCategoryCounts = await MaintenanceTicket.aggregate([
    {
      $match: {
        category,
        status: { $in: ['Resolved', 'Verified', 'Closed'] },
        assignedTo: { $in: techs.map((t) => t._id) },
      },
    },
    { $group: { _id: '$assignedTo', count: { $sum: 1 } } },
  ]);

  const resolvedMap = new Map(resolvedCategoryCounts.map((r) => [String(r._id), r.count]));
  const workloadMap = new Map();
  for (const t of openTickets) {
    const id = String(t.assignedTo);
    workloadMap.set(id, (workloadMap.get(id) || 0) + 1);
  }

  const ranked = techs.map((tech) => {
    const uid = String(tech._id);
    const openWorkload = workloadMap.get(uid) || 0;
    const categoryResolvedCount = resolvedMap.get(uid) || 0;
    const isSpecialtyMatch = (tech.specialties || []).includes(category);
    const score =
      (isSpecialtyMatch ? 30 : 0) + Math.min(20, categoryResolvedCount * 5) - openWorkload * 10;

    return {
      _id: tech._id,
      firstName: tech.firstName,
      lastName: tech.lastName,
      email: tech.email,
      specialties: tech.specialties || [],
      openWorkload,
      categoryResolvedCount,
      isSpecialtyMatch,
      score,
    };
  });

  ranked.sort((a, b) => b.score - a.score || a.openWorkload - b.openWorkload);
  return ranked.map((r, idx) => ({ ...r, recommended: idx === 0 }));
}

export async function assignTicket({ req, ticketId, assignedTo = null, autoAssign = false }) {
  if (req.user?.roleName === 'Maintenance Technician' && !canVerifyOrManageBranch(req)) {
    throw new ForbiddenError('Technicians cannot assign or reassign maintenance tickets');
  }
  const ticket = await MaintenanceTicket.findById(ticketId);
  if (!ticket) throw new NotFoundError('Maintenance ticket not found');
  const branchId = resolveMaintBranch(req, ticket.branch);

  let targetTechId = assignedTo;
  if (autoAssign && !targetTechId) {
    const suggestions = await suggestTechnicians({ req, branchId, category: ticket.category });
    if (!suggestions.length) throw new ConflictError('No active maintenance technicians in branch');
    targetTechId = suggestions[0]._id;
  }

  if (targetTechId) {
    const tech = await User.findOne({
      _id: targetTechId,
      branches: branchId,
      status: 'Active',
    }).lean();
    if (!tech) throw new BadRequestError('Selected technician is not active in this branch');
  }

  const prevStatus = ticket.status;
  ticket.assignedTo = targetTechId || null;
  if (targetTechId && ['New', 'Open', 'Reopened'].includes(ticket.status)) {
    ticket.status = 'Assigned';
    ticket.firstRespondedAt = ticket.firstRespondedAt || new Date();
    ticket.statusHistory.push({
      fromStatus: prevStatus,
      toStatus: 'Assigned',
      changedBy: req.user.id,
      reason: autoAssign ? 'Auto-suggested technician assignment' : 'Technician assigned',
      changedAt: new Date(),
    });
  }
  await ticket.save();

  const pop = await populateTicket(ticket._id);
  await audit(
    req,
    'MAINTENANCE_TICKET_ASSIGNED',
    'MaintenanceTicket',
    { status: prevStatus },
    { status: ticket.status, assignedTo: targetTechId ? String(targetTechId) : null },
    String(ticket._id)
  );
  emitTicketEvent(branchId, 'ticket:assigned', pop);

  if (targetTechId) {
    await notifyUsers({
      userIds: [targetTechId],
      branchId,
      title: `Assigned: ${ticket.ticketNumber} (${ticket.category})`,
      body: ticket.title,
    });
  }

  await emitDomainEvent(DOMAIN_EVENTS.MAINTENANCE_TICKET_ASSIGNED, {
    branchId,
    ticketId: String(ticket._id),
    assignedTo: targetTechId ? String(targetTechId) : null,
  });

  return pop;
}

export async function transitionTicketStatus({ req, ticketId, toStatus, reason = '' }) {
  const ticket = await MaintenanceTicket.findById(ticketId);
  if (!ticket) throw new NotFoundError('Maintenance ticket not found');
  const branchId = resolveMaintBranch(req, ticket.branch);
  assertTechnicianOrManagerMutationAccess(req, ticket);

  const allowedNext = ALLOWED_TICKET_TRANSITIONS[ticket.status] || [];
  if (!allowedNext.includes(toStatus)) {
    throw new ConflictError(
      `Illegal ticket status transition from "${ticket.status}" to "${toStatus}"`
    );
  }

  if (['Verified', 'Closed'].includes(toStatus) && !canVerifyOrManageBranch(req)) {
    throw new ForbiddenError(
      'Only a manager or supervisor can verify or close maintenance tickets'
    );
  }

  const now = new Date();
  const fromStatus = ticket.status;
  ticket.status = toStatus;

  if (['Assigned', 'In Progress'].includes(toStatus)) {
    if (!ticket.assignedTo && req.user.roleName === 'Maintenance Technician') {
      ticket.assignedTo = req.user.id;
    }
    if (!ticket.firstRespondedAt) {
      ticket.firstRespondedAt = now;
      if (ticket.responseSlaDueAt && now > ticket.responseSlaDueAt) {
        ticket.slaResponseBreached = true;
      }
    }
  }

  if (toStatus === 'Resolved') {
    ticket.resolvedAt = now;
    const deadline = ticket.resolutionSlaDueAt || ticket.slaDueAt;
    if (deadline && now > deadline) {
      ticket.slaResolutionBreached = true;
    }
  }

  if (toStatus === 'Verified') {
    ticket.verifiedBy = req.user.id;
    ticket.verifiedAt = now;
  }

  if (toStatus === 'Closed') {
    ticket.closedAt = now;
  }

  if (toStatus === 'Reopened') {
    ticket.reopenedCount = Number(ticket.reopenedCount || 0) + 1;
    ticket.resolvedAt = null;
    ticket.verifiedAt = null;
    ticket.verifiedBy = null;
    ticket.closedAt = null;
  }

  ticket.statusHistory.push({
    fromStatus,
    toStatus,
    changedBy: req.user.id,
    reason,
    changedAt: now,
  });

  await ticket.save();

  if (toStatus === 'Verified') {
    await releaseImpactInternal({
      req,
      ticket,
      reason: reason || `Verified repair ${ticket.ticketNumber}`,
    });
  }

  const pop = await populateTicket(ticket._id);
  await audit(
    req,
    'MAINTENANCE_TICKET_TRANSITION',
    'MaintenanceTicket',
    { status: fromStatus },
    { status: toStatus, reason },
    String(ticket._id)
  );
  emitTicketEvent(branchId, 'ticket:status', pop);
  await emitDomainEvent(DOMAIN_EVENTS.MAINTENANCE_TICKET_STATUS_CHANGED, {
    branchId,
    ticketId: String(ticket._id),
    fromStatus,
    toStatus,
  });

  return pop;
}

export async function applyRoomImpactEndpoint({
  req,
  ticketId,
  roomImpact,
  expectedReturnDate = null,
}) {
  const ticket = await MaintenanceTicket.findById(ticketId);
  if (!ticket) throw new NotFoundError('Maintenance ticket not found');
  resolveMaintBranch(req, ticket.branch);

  if (roomImpact === 'None') {
    await releaseImpactInternal({ req, ticket, reason: 'Room impact cleared manually' });
    return { ticket: await populateTicket(ticket._id), conflicts: [] };
  }

  const { conflicts } = await applyImpactInternal({
    req,
    ticket,
    roomImpact,
    expectedReturnDate,
  });
  return { ticket: await populateTicket(ticket._id), conflicts };
}

export async function addComment({ req, ticketId, body }) {
  const ticket = await MaintenanceTicket.findById(ticketId);
  if (!ticket) throw new NotFoundError('Maintenance ticket not found');
  assertTicketReadAccess(req, ticket);

  ticket.comments.push({
    author: req.user.id,
    body: body.trim(),
    createdAt: new Date(),
  });
  await ticket.save();

  const pop = await populateTicket(ticket._id);
  if (req.user.roleName !== 'Guest') {
    emitTicketEvent(ticket.branch, 'ticket:comment', pop);
  }
  return pop;
}

export async function addWorkLog({
  req,
  ticketId,
  summary,
  minutesSpent,
  partsUsed = [],
  costMinor = 0,
}) {
  const ticket = await MaintenanceTicket.findById(ticketId);
  if (!ticket) throw new NotFoundError('Maintenance ticket not found');
  resolveMaintBranch(req, ticket.branch);
  assertTechnicianOrManagerMutationAccess(req, ticket);

  const now = new Date();
  if (!ticket.firstRespondedAt) {
    ticket.firstRespondedAt = now;
    if (ticket.responseSlaDueAt && now > ticket.responseSlaDueAt) {
      ticket.slaResponseBreached = true;
    }
  }

  ticket.workLog.push({
    technician: req.user.id,
    summary,
    minutesSpent: Number(minutesSpent || 15),
    partsUsed,
    costMinor: Number(costMinor || 0),
    loggedAt: now,
  });

  ticket.totalMinutesSpent = ticket.workLog.reduce(
    (sum, w) => sum + Number(w.minutesSpent || 0),
    0
  );
  ticket.totalCostMinor = ticket.workLog.reduce((sum, w) => sum + Number(w.costMinor || 0), 0);
  await ticket.save();

  const pop = await populateTicket(ticket._id);
  await audit(
    req,
    'MAINTENANCE_WORK_LOGGED',
    'MaintenanceTicket',
    null,
    { summary, minutesSpent, costMinor },
    String(ticket._id)
  );
  emitTicketEvent(ticket.branch, 'ticket:worklog', pop);
  return pop;
}

export async function uploadTicketPhotos({ req, ticketId, files = [] }) {
  const ticket = await MaintenanceTicket.findById(ticketId);
  if (!ticket) throw new NotFoundError('Maintenance ticket not found');
  assertTicketReadAccess(req, ticket);
  if (!files.length) throw new ValidationError('At least one photo file is required');

  const now = new Date();
  for (const file of files) {
    ticket.photos.push({
      url: `/uploads/${file.filename}`,
      originalName: file.originalname || file.filename,
      uploadedAt: now,
    });
  }
  await ticket.save();
  return populateTicket(ticket._id);
}

export async function runSlaEscalationScan({ req = null, branchId = null, now = new Date() } = {}) {
  const resolvedBranchId = branchId ? String(branchId) : req ? resolveMaintBranch(req) : null;

  const filter = {
    status: { $in: OPEN_TICKET_STATUSES },
  };
  if (resolvedBranchId) filter.branch = resolvedBranchId;

  const tickets = await MaintenanceTicket.find(filter).populate('room', 'roomNumber');
  let responseBreaches = 0;
  let resolutionEscalations = 0;
  const escalatedIds = [];

  for (const ticket of tickets) {
    let dirty = false;

    if (!ticket.firstRespondedAt && ticket.responseSlaDueAt && now > ticket.responseSlaDueAt) {
      if (!ticket.slaResponseBreached) {
        ticket.slaResponseBreached = true;
        responseBreaches += 1;
        dirty = true;
      }
    }

    const resDeadline = ticket.resolutionSlaDueAt || ticket.slaDueAt;
    if (resDeadline && now > resDeadline && !ticket.escalatedAt) {
      ticket.slaResolutionBreached = true;
      ticket.escalatedAt = now;
      dirty = true;

      const mgrIds = await getRoleUserIdsForBranch(ticket.branch, ['branch-manager']);
      ticket.escalatedTo = mgrIds[0] || null;
      resolutionEscalations += 1;
      escalatedIds.push(String(ticket._id));

      await emitDomainEvent(DOMAIN_EVENTS.MAINTENANCE_SLA_ESCALATED, {
        branchId: String(ticket.branch),
        ticketId: String(ticket._id),
        ticketNumber: ticket.ticketNumber,
        priority: ticket.priority,
        escalatedAt: now.toISOString(),
      });

      emitToBranch(String(ticket.branch), 'maintenance:sla-escalated', {
        branchId: String(ticket.branch),
        ticketId: String(ticket._id),
        ticketNumber: ticket.ticketNumber,
      });

      await audit(
        req,
        'MAINTENANCE_SLA_ESCALATED',
        'MaintenanceTicket',
        null,
        { ticketNumber: ticket.ticketNumber, escalatedAt: now },
        String(ticket._id)
      );
    }

    if (dirty) await ticket.save();
  }

  return {
    scannedCount: tickets.length,
    responseBreaches,
    resolutionEscalations,
    escalatedIds,
  };
}

export async function listPreventiveSchedules({ req, query = {} }) {
  const branchId = resolveMaintBranch(req, query.branchId);
  return PreventiveSchedule.find({ branch: branchId })
    .populate('room', 'roomNumber floor')
    .populate('roomType', 'name code')
    .populate('assignedTo', 'firstName lastName')
    .sort({ nextDueAt: 1 })
    .lean();
}

export async function createPreventiveSchedule({ req, body }) {
  const branchId = resolveMaintBranch(req, body.branchId);
  const schedule = await PreventiveSchedule.create({
    branch: branchId,
    room: body.roomId || null,
    roomType: body.roomTypeId || null,
    location: body.location || '',
    title: body.title,
    description: body.description || '',
    category: body.category || 'General',
    priority: body.priority || 'Medium',
    assignedTo: body.assignedTo || null,
    frequencyDays: Number(body.frequencyDays),
    nextDueAt: body.nextDueAt ? new Date(body.nextDueAt) : new Date(),
    isActive: body.isActive !== false,
    createdBy: req.user.id,
  });

  await audit(
    req,
    'PREVENTIVE_SCHEDULE_CREATED',
    'PreventiveSchedule',
    null,
    schedule.toObject(),
    String(schedule._id)
  );
  return PreventiveSchedule.findById(schedule._id)
    .populate('room', 'roomNumber floor')
    .populate('roomType', 'name code')
    .populate('assignedTo', 'firstName lastName')
    .lean();
}

export async function runDuePreventiveSchedules({
  req = null,
  branchId = null,
  now = new Date(),
} = {}) {
  const filter = { isActive: true, nextDueAt: { $lte: now } };
  if (req) filter.branch = resolveMaintBranch(req, branchId);
  else if (branchId) filter.branch = branchId;

  const schedules = await PreventiveSchedule.find(filter);
  const generatedTickets = [];

  for (const sched of schedules) {
    const sla = computeSlaDeadlines(sched.priority || 'Medium', now);
    const ticketNumber = await nextSequence('MNT');
    const status = sched.assignedTo ? 'Assigned' : 'New';

    const ticket = await MaintenanceTicket.create({
      ticketNumber,
      branch: sched.branch,
      room: sched.room || null,
      sourceSchedule: sched._id,
      location: sched.location || (sched.room ? '' : 'Facility-Wide'),
      title: `[PM] ${sched.title}`,
      description:
        sched.description || `Recurring preventive maintenance every ${sched.frequencyDays} days`,
      category: sched.category || 'General',
      severity: sched.priority === 'Urgent' ? 'Major' : 'Moderate',
      priority: sched.priority || 'Medium',
      status,
      ...sla,
      assignedTo: sched.assignedTo || null,
      reportedBy: sched.createdBy || req?.user?.id || sched.assignedTo,
      reportedByRole: 'PreventiveSchedule',
      statusHistory: [
        {
          fromStatus: '',
          toStatus: status,
          changedBy: req?.user?.id || sched.createdBy || null,
          reason: `Generated by preventive schedule "${sched.title}"`,
          changedAt: now,
        },
      ],
    });

    sched.lastRunAt = now;
    sched.nextDueAt = new Date(now.getTime() + sched.frequencyDays * 86_400_000);
    await sched.save();

    const pop = await populateTicket(ticket._id);
    generatedTickets.push(pop);
    emitTicketEvent(sched.branch, 'ticket:created', pop);
  }

  return {
    generatedCount: generatedTickets.length,
    tickets: generatedTickets,
  };
}

export async function getMaintenanceReports({ req, query = {} }) {
  const branchId = resolveMaintBranch(req, query.branchId);
  const startDate = query.startDate
    ? new Date(`${query.startDate}T00:00:00.000Z`)
    : new Date(Date.now() - 90 * 86_400_000);
  const endDate = query.endDate ? new Date(`${query.endDate}T23:59:59.999Z`) : new Date();

  const tickets = await MaintenanceTicket.find({
    branch: branchId,
    createdAt: { $gte: startDate, $lte: endDate },
  })
    .populate('room', 'roomNumber floor')
    .lean();

  let openCount = 0;
  let resolvedCount = 0;
  let breachedCount = 0;
  let totalCostMinor = 0;
  let totalMinutesSpent = 0;
  let resDurationMinutesSum = 0;
  let resDurationSamples = 0;

  const byCategoryMap = new Map();
  const byRoomMap = new Map();
  const byMonthMap = new Map();
  const byStatus = {};

  for (const t of tickets) {
    byStatus[t.status] = (byStatus[t.status] || 0) + 1;
    if (OPEN_TICKET_STATUSES.includes(t.status)) openCount += 1;
    if (['Resolved', 'Verified', 'Closed'].includes(t.status)) resolvedCount += 1;
    if (t.slaResolutionBreached) breachedCount += 1;

    const cost = Number(t.totalCostMinor || 0);
    totalCostMinor += cost;
    totalMinutesSpent += Number(t.totalMinutesSpent || 0);

    let resMins = 0;
    if (t.resolvedAt && t.createdAt) {
      resMins = Math.max(
        1,
        Math.round((new Date(t.resolvedAt).getTime() - new Date(t.createdAt).getTime()) / 60_000)
      );
      resDurationMinutesSum += resMins;
      resDurationSamples += 1;
    }

    if (!byCategoryMap.has(t.category)) {
      byCategoryMap.set(t.category, {
        category: t.category,
        count: 0,
        totalCostMinor: 0,
        resMinsSum: 0,
        resSamples: 0,
      });
    }
    const cRow = byCategoryMap.get(t.category);
    cRow.count += 1;
    cRow.totalCostMinor += cost;
    if (resMins > 0) {
      cRow.resMinsSum += resMins;
      cRow.resSamples += 1;
    }

    if (t.room?._id) {
      const rid = String(t.room._id);
      if (!byRoomMap.has(rid)) {
        byRoomMap.set(rid, {
          roomId: rid,
          roomNumber: t.room.roomNumber,
          floor: t.room.floor,
          count: 0,
          totalCostMinor: 0,
        });
      }
      const rRow = byRoomMap.get(rid);
      rRow.count += 1;
      rRow.totalCostMinor += cost;
    }

    const monthKey = new Date(t.createdAt).toISOString().slice(0, 7);
    if (!byMonthMap.has(monthKey)) {
      byMonthMap.set(monthKey, { month: monthKey, count: 0, costMinor: 0 });
    }
    const mRow = byMonthMap.get(monthKey);
    mRow.count += 1;
    mRow.costMinor += cost;
  }

  const totalTickets = tickets.length;
  const avgResolutionMinutes = resDurationSamples
    ? Math.round((resDurationMinutesSum / resDurationSamples) * 10) / 10
    : 0;
  const slaComplianceRate = totalTickets
    ? Math.round(((totalTickets - breachedCount) / totalTickets) * 1000) / 10
    : 100;

  return {
    branchId,
    summary: {
      totalTickets,
      openCount,
      resolvedCount,
      breachedCount,
      avgResolutionMinutes,
      avgResolutionHours: Math.round((avgResolutionMinutes / 60) * 10) / 10,
      slaComplianceRate,
      totalCostMinor,
      totalMinutesSpent,
    },
    byCategory: [...byCategoryMap.values()]
      .map((c) => ({
        category: c.category,
        count: c.count,
        totalCostMinor: c.totalCostMinor,
        avgResolutionMinutes: c.resSamples
          ? Math.round((c.resMinsSum / c.resSamples) * 10) / 10
          : 0,
      }))
      .sort((a, b) => b.count - a.count),
    byRoom: [...byRoomMap.values()].sort((a, b) => b.count - a.count),
    byMonth: [...byMonthMap.values()].sort((a, b) => a.month.localeCompare(b.month)),
    byStatus,
  };
}
