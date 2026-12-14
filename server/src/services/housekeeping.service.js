import {
  Booking,
  Branch,
  ChecklistTemplate,
  DeepCleanSchedule,
  HousekeepingAttendance,
  HousekeepingTask,
  LostFoundItem,
  MaintenanceTicket,
  Notification,
  Room,
  Role,
  SupplyItem,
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
import { transitionRoomStatus } from './roomStatus.service.js';
import { resolveBranchForRequest } from './roomType.service.js';

function resolveHkBranch(req, explicitBranch = null) {
  const branchId = resolveBranchForRequest(req, explicitBranch);
  if (!branchId) throw new BadRequestError('Branch is required');
  return branchId;
}

const PRIORITY_TAG_SCORE = {
  VIPArrival: 100,
  EarlyCheckIn: 90,
  MakeUpRoom: 80,
  Checkout: 70,
  Standard: 30,
};

const PRIORITY_BONUS = {
  Urgent: 15,
  High: 10,
  Medium: 5,
  Low: 0,
};

const SEVERITY_TO_PRIORITY = {
  Critical: 'Urgent',
  Major: 'High',
  Moderate: 'Medium',
  Minor: 'Low',
};

const SLA_HOURS_BY_PRIORITY = {
  Urgent: 2,
  High: 6,
  Medium: 24,
  Low: 48,
};

const DEFAULT_CHECKLISTS = {
  CheckoutClean: [
    { label: 'Strip bed linen and remake with crisp sheets', required: true },
    { label: 'Sanitize bathroom, marble vanity, and glass shower', required: true },
    { label: 'Replenish bath robes, towels, and luxury amenities', required: true },
    { label: 'Vacuum carpets, dust fixtures, and polish mirrors', required: true },
    { label: 'Inspect minibar, espresso station, and room electronics', required: true },
  ],
  Stayover: [
    { label: 'Make bed neatly and refresh pillows', required: true },
    { label: 'Replace used towels and tidy bathroom', required: true },
    { label: 'Empty bins and refresh glassware and water', required: true },
    { label: 'Light vacuum and arrange guest items neatly', required: false },
  ],
  DeepClean: [
    { label: 'Move furniture and deep vacuum carpets and under bed', required: true },
    { label: 'Descale showerheads, grout lines, and marble polish', required: true },
    { label: 'Clean HVAC vents, drapery, and window interiors', required: true },
    { label: 'Flip or rotate mattress and sanitize upholstery', required: true },
    { label: 'Verify lighting, safe battery, and HVAC calibration', required: true },
  ],
  Turndown: [
    { label: 'Draw curtains and dim ambient bedside lighting', required: true },
    { label: 'Fold back bed coverlet and place evening slippers', required: true },
    { label: 'Refresh ice bucket, water carafes, and empty bins', required: false },
  ],
  Inspection: [
    { label: 'Verify room fragrance, temperature, and lighting scene', required: true },
    { label: 'Inspect linen presentation and bathroom spotless finish', required: true },
    { label: 'Confirm amenity count and welcome stationery', required: true },
  ],
  SpecialRequest: [
    { label: 'Complete guest requested service or refresh', required: true },
    { label: 'Tidy surface areas and replenish requested items', required: true },
  ],
};

function computePriorityMeta({
  priority = 'Medium',
  priorityTag = null,
  taskType = 'CheckoutClean',
}) {
  let resolvedTag = priorityTag;
  if (!resolvedTag) {
    if (taskType === 'CheckoutClean') resolvedTag = 'Checkout';
    else if (taskType === 'SpecialRequest') resolvedTag = 'MakeUpRoom';
    else resolvedTag = 'Standard';
  }
  const base = PRIORITY_TAG_SCORE[resolvedTag] ?? PRIORITY_TAG_SCORE.Standard;
  const bonus = PRIORITY_BONUS[priority] ?? PRIORITY_BONUS.Medium;
  return {
    priorityTag: resolvedTag,
    priorityScore: base + bonus,
  };
}

async function getBranchShiftDate(branchId, refDate = new Date()) {
  const branch = await Branch.findById(branchId).select('timezone').lean();
  const tz = branch?.timezone || 'UTC';
  return toBranchCalendarDay(refDate, tz);
}

async function resolveChecklistItems(branchId, taskType, roomTypeId) {
  let template = null;
  if (roomTypeId) {
    template = await ChecklistTemplate.findOne({
      branch: branchId,
      taskType,
      roomType: roomTypeId,
      isActive: true,
    }).lean();
  }
  if (!template) {
    template = await ChecklistTemplate.findOne({
      branch: branchId,
      taskType,
      roomType: null,
      isActive: true,
    }).lean();
  }
  const baseItems = template?.items?.length
    ? template.items
    : DEFAULT_CHECKLISTS[taskType] || DEFAULT_CHECKLISTS.CheckoutClean;
  return baseItems.map((item) => ({
    label: item.label,
    required: item.required !== false,
    checked: false,
  }));
}

function isSupervisorOrManager(req) {
  const perms = req?.user?.permissions || [];
  const roleName = req?.user?.roleName || '';
  if (roleName === 'Housekeeping Staff') return false;
  return (
    perms.includes('housekeeping.inspect') ||
    roleName === 'Super Admin' ||
    roleName === 'Branch Manager' ||
    roleName === 'Housekeeping Supervisor' ||
    roleName === 'Receptionist'
  );
}

function assertStaffTaskAccess(req, task) {
  if (isSupervisorOrManager(req)) return;
  const userId = String(req.user?.id || '');
  const assigneeId = task.assignedTo?._id
    ? String(task.assignedTo._id)
    : String(task.assignedTo || '');
  if (!assigneeId || assigneeId !== userId) {
    throw new ForbiddenError(
      'Housekeeping staff can only view and update their own assigned tasks'
    );
  }
}

async function populateTask(taskOrId) {
  const id = taskOrId?._id || taskOrId;
  return HousekeepingTask.findById(id)
    .populate({
      path: 'room',
      select: 'roomNumber floor wing status doNotDisturb roomType',
      populate: { path: 'roomType', select: 'name code' },
    })
    .populate('assignedTo', 'firstName lastName email')
    .populate('inspectedBy', 'firstName lastName email')
    .populate('booking', 'reference status checkIn checkOut specialRequests checkInDetails')
    .populate('maintenanceTickets', 'ticketNumber title severity priority status')
    .lean();
}

async function emitTaskRealtime(branchId, eventName, task) {
  const bId = String(branchId);
  const payload = {
    event: eventName,
    branchId: bId,
    taskId: String(task._id),
    roomId: String(task.room?._id || task.room),
    roomNumber: task.room?.roomNumber || '',
    floor: task.floor ?? task.room?.floor ?? null,
    taskType: task.taskType,
    status: task.status,
    priority: task.priority,
    priorityTag: task.priorityTag,
    assignedTo: task.assignedTo?._id
      ? String(task.assignedTo._id)
      : task.assignedTo
        ? String(task.assignedTo)
        : null,
    assignedToName: task.assignedTo?.firstName
      ? `${task.assignedTo.firstName} ${task.assignedTo.lastName || ''}`.trim()
      : null,
    timestamp: new Date().toISOString(),
  };

  emitToBranch(bId, 'housekeeping:task', payload);

  const io = getIO();
  if (io && payload.assignedTo) {
    io.of('/staff').to(`user:${payload.assignedTo}`).emit('housekeeping:task', payload);
  }
}

async function createInAppNotification({
  userIds = [],
  branchId,
  title,
  body,
  link = '/console/housekeeping',
}) {
  const uniqueIds = [...new Set(userIds.filter(Boolean).map(String))];
  if (!uniqueIds.length) return;
  try {
    await Notification.insertMany(
      uniqueIds.map((userId) => ({
        user: userId,
        branch: branchId,
        channel: 'InApp',
        title,
        body,
        type: 'housekeeping',
        link,
      }))
    );
    const io = getIO();
    if (io) {
      for (const uid of uniqueIds) {
        io.of('/staff')
          .to(`user:${uid}`)
          .emit('housekeeping:notification', {
            title,
            body,
            link,
            branchId: String(branchId),
            createdAt: new Date().toISOString(),
          });
      }
    }
  } catch (err) {
    logger.warn('Failed creating housekeeping notification', { error: err.message });
  }
}

async function getSupervisorIdsForBranch(branchId) {
  const supervisorRoles = await Role.find({
    slug: { $in: ['housekeeping-supervisor', 'branch-manager'] },
  })
    .select('_id')
    .lean();
  const roleIds = supervisorRoles.map((r) => r._id);
  const users = await User.find({
    role: { $in: roleIds },
    branches: branchId,
    status: 'Active',
  })
    .select('_id')
    .lean();
  return users.map((u) => String(u._id));
}

async function inferVipOrEarlyPriority(roomId, bookingId, initialPriority, initialTag, taskType) {
  let priority = initialPriority || 'Medium';
  let priorityTag = initialTag || null;

  if (bookingId) {
    const booking = await Booking.findById(bookingId)
      .populate('guest', 'isVip vipTier')
      .select('guest checkInDetails specialRequests status')
      .lean();
    if (booking?.guest?.isVip || (booking?.guest?.vipTier && booking.guest.vipTier !== 'None')) {
      priority = 'Urgent';
      priorityTag = 'VIPArrival';
    } else if (
      booking?.checkInDetails?.earlyCheckIn ||
      /early/i.test(booking?.specialRequests || '')
    ) {
      priority = priority === 'Urgent' ? 'Urgent' : 'High';
      priorityTag = priorityTag || 'EarlyCheckIn';
    }
  }

  if (!priorityTag || priorityTag === 'Checkout' || priorityTag === 'Standard') {
    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);
    const todayEnd = new Date(todayStart.getTime() + 86_400_000 * 2);
    const nextArrival = await Booking.findOne({
      'lines.assignedRooms': roomId,
      status: { $in: ['Confirmed'] },
      checkIn: { $gte: todayStart, $lte: todayEnd },
    })
      .populate('guest', 'isVip vipTier')
      .select('guest checkInDetails specialRequests')
      .lean();

    if (
      nextArrival?.guest?.isVip ||
      (nextArrival?.guest?.vipTier && nextArrival.guest.vipTier !== 'None')
    ) {
      priority = 'Urgent';
      priorityTag = 'VIPArrival';
    } else if (
      nextArrival?.checkInDetails?.earlyCheckIn ||
      /early/i.test(nextArrival?.specialRequests || '')
    ) {
      priority = priority === 'Urgent' ? 'Urgent' : 'High';
      priorityTag = 'EarlyCheckIn';
    }
  }

  const meta = computePriorityMeta({ priority, priorityTag, taskType });
  return { priority, ...meta };
}

export async function createTask({
  req = null,
  branchId = null,
  roomId,
  taskType = 'CheckoutClean',
  priority = 'Medium',
  priorityTag = null,
  bookingId = null,
  scheduledFor = new Date(),
  notes = '',
  assignedTo = null,
  sourceType = 'Manual',
  sourceRef = '',
  checklist = null,
}) {
  const room = await Room.findOne({ _id: roomId, isArchived: false }).lean();
  if (!room) throw new NotFoundError('Room not found');

  const resolvedBranchId =
    req && req.user?.roleName !== 'Guest'
      ? resolveHkBranch(req, branchId || room.branch)
      : String(branchId || room.branch);

  if (String(room.branch) !== String(resolvedBranchId)) {
    throw new ForbiddenError('Room does not belong to the active branch');
  }

  const normalizedSourceRef = String(sourceRef || '').trim();
  if (normalizedSourceRef) {
    const existing = await HousekeepingTask.findOne({
      branch: resolvedBranchId,
      sourceType,
      sourceRef: normalizedSourceRef,
    }).lean();
    if (existing) {
      return { created: false, task: await populateTask(existing._id) };
    }
  }

  const shiftDate = await getBranchShiftDate(resolvedBranchId, scheduledFor);
  const {
    priority: finalPriority,
    priorityTag: finalTag,
    priorityScore,
  } = await inferVipOrEarlyPriority(room._id, bookingId, priority, priorityTag, taskType);

  let validAssignee = null;
  if (assignedTo) {
    const staffUser = await User.findOne({
      _id: assignedTo,
      branches: resolvedBranchId,
      status: 'Active',
    }).lean();
    if (!staffUser) throw new BadRequestError('Assigned housekeeper is not active in this branch');
    validAssignee = staffUser._id;
  }

  const resolvedChecklist =
    Array.isArray(checklist) && checklist.length > 0
      ? checklist.map((c) => ({ label: c.label, required: c.required !== false, checked: false }))
      : await resolveChecklistItems(resolvedBranchId, taskType, room.roomType);

  let task;
  try {
    task = await HousekeepingTask.create({
      branch: resolvedBranchId,
      room: room._id,
      booking: bookingId || null,
      taskType,
      status: validAssignee ? 'Assigned' : 'Pending',
      priority: finalPriority,
      priorityTag: finalTag,
      priorityScore,
      floor: room.floor,
      shiftDate,
      sourceType,
      sourceRef: normalizedSourceRef,
      assignedTo: validAssignee,
      assignedAt: validAssignee ? new Date() : null,
      assignedBy: validAssignee && req?.user?.id ? req.user.id : null,
      checklist: resolvedChecklist,
      notes,
      scheduledFor: new Date(scheduledFor),
      createdBy: req?.user?.id || null,
    });
  } catch (err) {
    if (err?.code === 11000 && normalizedSourceRef) {
      const existing = await HousekeepingTask.findOne({
        branch: resolvedBranchId,
        sourceType,
        sourceRef: normalizedSourceRef,
      }).lean();
      if (existing) return { created: false, task: await populateTask(existing._id) };
    }
    throw err;
  }

  const populated = await populateTask(task._id);
  if (req) {
    await audit(req, 'HOUSEKEEPING_TASK_CREATED', 'HousekeepingTask', null, {
      taskId: String(task._id),
      roomNumber: room.roomNumber,
      taskType,
      priority: finalPriority,
      priorityTag: finalTag,
    });
  }

  await emitTaskRealtime(resolvedBranchId, 'task:created', populated);

  if (validAssignee) {
    await createInAppNotification({
      userIds: [validAssignee],
      branchId: resolvedBranchId,
      title: `Assigned: Room ${room.roomNumber} (${taskType})`,
      body: `${finalTag} • Priority ${finalPriority}`,
    });
  } else {
    const supIds = await getSupervisorIdsForBranch(resolvedBranchId);
    await createInAppNotification({
      userIds: supIds,
      branchId: resolvedBranchId,
      title: `New Housekeeping Task: Room ${room.roomNumber}`,
      body: `${taskType} • ${finalTag} (${finalPriority})`,
    });
  }

  return { created: true, task: populated };
}

export async function listTasks({ req, query = {} }) {
  const branchId = resolveHkBranch(req, query.branchId);
  const filter = { branch: branchId };

  if (!isSupervisorOrManager(req)) {
    filter.assignedTo = req.user.id;
  } else if (query.assignedTo) {
    if (query.assignedTo === 'unassigned') {
      filter.assignedTo = null;
    } else {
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
  if (query.taskType) filter.taskType = query.taskType;
  if (query.floor !== undefined && query.floor !== '' && !Number.isNaN(Number(query.floor))) {
    filter.floor = Number(query.floor);
  }
  if (query.shiftDate) {
    filter.shiftDate = query.shiftDate;
  }
  if (query.search) {
    const matchingRooms = await Room.find({
      branch: branchId,
      roomNumber: { $regex: String(query.search).trim(), $options: 'i' },
    })
      .select('_id')
      .lean();
    filter.room = { $in: matchingRooms.map((r) => r._id) };
  }

  const page = Math.max(1, Number(query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(query.limit || 50)));

  const [items, total] = await Promise.all([
    HousekeepingTask.find(filter)
      .sort({ priorityScore: -1, scheduledFor: 1, createdAt: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate({
        path: 'room',
        select: 'roomNumber floor wing status doNotDisturb roomType',
        populate: { path: 'roomType', select: 'name code' },
      })
      .populate('assignedTo', 'firstName lastName email')
      .populate('inspectedBy', 'firstName lastName email')
      .populate('booking', 'reference status checkIn checkOut specialRequests checkInDetails')
      .populate('maintenanceTickets', 'ticketNumber title severity priority status')
      .lean(),
    HousekeepingTask.countDocuments(filter),
  ]);

  return {
    items,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function getBoard({ req, query = {} }) {
  const branchId = resolveHkBranch(req, query.branchId);
  const shiftDate = query.shiftDate || (await getBranchShiftDate(branchId));

  const taskResult = await listTasks({
    req,
    query: { ...query, branchId, limit: 100 },
  });

  const staffRole = await Role.findOne({ slug: 'housekeeping-staff' }).select('_id').lean();
  const hkUsers = staffRole
    ? await User.find({
        role: staffRole._id,
        branches: branchId,
        status: 'Active',
      })
        .select('firstName lastName email')
        .sort({ firstName: 1 })
        .lean()
    : [];

  const attendanceDocs = await HousekeepingAttendance.find({
    branch: branchId,
    date: shiftDate,
  }).lean();
  const attendanceMap = new Map(attendanceDocs.map((a) => [String(a.staff), a]));

  const activeTasks = await HousekeepingTask.find({
    branch: branchId,
    assignedTo: { $ne: null },
    status: { $in: ['Assigned', 'In Progress', 'Rejected'] },
  })
    .select('assignedTo floor status')
    .lean();

  const staff = hkUsers.map((u) => {
    const uid = String(u._id);
    const att = attendanceMap.get(uid);
    const assigned = activeTasks.filter((t) => String(t.assignedTo) === uid);
    const floors = [
      ...new Set(assigned.map((t) => t.floor).filter((f) => f !== null && f !== undefined)),
    ];
    return {
      _id: u._id,
      firstName: u.firstName,
      lastName: u.lastName,
      email: u.email,
      attendanceStatus: att?.status || 'Present',
      absenceReason: att?.reason || '',
      activeWorkload: assigned.length,
      floors,
    };
  });

  const statusCounts = {
    Pending: 0,
    Assigned: 0,
    'In Progress': 0,
    Completed: 0,
    Inspected: 0,
    Rejected: 0,
  };
  for (const t of taskResult.items) {
    if (statusCounts[t.status] !== undefined) statusCounts[t.status] += 1;
  }

  return {
    branchId,
    shiftDate,
    tasks: taskResult.items,
    staff,
    statusCounts,
  };
}

export async function getTaskById({ req, taskId }) {
  const task = await populateTask(taskId);
  if (!task) throw new NotFoundError('Housekeeping task not found');
  resolveHkBranch(req, task.branch);
  assertStaffTaskAccess(req, task);
  return task;
}

export async function assignTasks({ req, taskIds, assignedTo }) {
  if (!Array.isArray(taskIds) || taskIds.length === 0) {
    throw new ValidationError('At least one taskId is required');
  }

  const tasks = await HousekeepingTask.find({ _id: { $in: taskIds } });
  if (tasks.length === 0) throw new NotFoundError('No matching tasks found');

  const branchId = resolveHkBranch(req, tasks[0].branch);
  for (const t of tasks) {
    if (String(t.branch) !== String(branchId)) {
      throw new ForbiddenError('Cannot assign tasks across branches');
    }
    if (t.status === 'Inspected') {
      throw new ConflictError('Cannot reassign an already inspected task');
    }
  }

  let assigneeUser = null;
  if (assignedTo) {
    assigneeUser = await User.findOne({
      _id: assignedTo,
      branches: branchId,
      status: 'Active',
    }).lean();
    if (!assigneeUser)
      throw new BadRequestError('Assigned housekeeper is not active in this branch');

    const shiftDate = await getBranchShiftDate(branchId);
    const absentDoc = await HousekeepingAttendance.findOne({
      branch: branchId,
      staff: assignedTo,
      date: shiftDate,
      status: 'Absent',
    }).lean();
    if (absentDoc) {
      throw new ConflictError(
        `${assigneeUser.firstName} ${assigneeUser.lastName} is marked absent today`
      );
    }
  }

  const updated = [];
  for (const task of tasks) {
    const beforeStatus = task.status;
    const beforeAssigned = task.assignedTo;
    task.assignedTo = assignedTo || null;
    task.assignedAt = assignedTo ? new Date() : null;
    task.assignedBy = assignedTo ? req.user.id : null;
    if (assignedTo && task.status === 'Pending') {
      task.status = 'Assigned';
    } else if (!assignedTo && task.status === 'Assigned') {
      task.status = 'Pending';
    }
    await task.save();

    const pop = await populateTask(task._id);
    updated.push(pop);

    await audit(
      req,
      'HOUSEKEEPING_TASK_ASSIGNED',
      'HousekeepingTask',
      { status: beforeStatus, assignedTo: beforeAssigned },
      { status: task.status, assignedTo: task.assignedTo },
      String(task._id)
    );
    await emitTaskRealtime(branchId, 'task:assigned', pop);
  }

  if (assigneeUser) {
    await createInAppNotification({
      userIds: [assigneeUser._id],
      branchId,
      title: `${updated.length} housekeeping ${updated.length === 1 ? 'task' : 'tasks'} assigned`,
      body: updated.map((u) => `Room ${u.room?.roomNumber || ''}`).join(', '),
    });
  }

  await emitDomainEvent(DOMAIN_EVENTS.HOUSEKEEPING_TASK_ASSIGNED, {
    branchId,
    taskIds: updated.map((t) => String(t._id)),
    assignedTo: assignedTo ? String(assignedTo) : null,
  });

  return updated;
}

export async function autoBalanceTasks({ req, branchId, taskIds = null }) {
  const resolvedBranchId = resolveHkBranch(req, branchId);
  const shiftDate = await getBranchShiftDate(resolvedBranchId);

  const staffRole = await Role.findOne({ slug: 'housekeeping-staff' }).select('_id').lean();
  if (!staffRole) throw new BadRequestError('Housekeeping Staff role not configured');

  const allHk = await User.find({
    role: staffRole._id,
    branches: resolvedBranchId,
    status: 'Active',
  })
    .select('firstName lastName')
    .lean();

  const absentIds = new Set(
    (
      await HousekeepingAttendance.find({
        branch: resolvedBranchId,
        date: shiftDate,
        status: 'Absent',
      })
        .select('staff')
        .lean()
    ).map((a) => String(a.staff))
  );

  const presentHk = allHk.filter((u) => !absentIds.has(String(u._id)));
  if (presentHk.length === 0) {
    throw new ConflictError('No present housekeeping staff available in this branch');
  }

  const openFilter = {
    branch: resolvedBranchId,
    status: { $in: ['Pending', 'Rejected'] },
    assignedTo: null,
  };
  if (Array.isArray(taskIds) && taskIds.length > 0) {
    openFilter._id = { $in: taskIds };
  }

  const tasksToAssign = await HousekeepingTask.find(openFilter)
    .sort({ priorityScore: -1, floor: 1, scheduledFor: 1 })
    .exec();

  if (tasksToAssign.length === 0) {
    return { assignedCount: 0, tasks: [] };
  }

  const currentAssigned = await HousekeepingTask.find({
    branch: resolvedBranchId,
    assignedTo: { $in: presentHk.map((u) => u._id) },
    status: { $in: ['Assigned', 'In Progress', 'Rejected'] },
  })
    .select('assignedTo floor')
    .lean();

  const tracker = new Map(
    presentHk.map((u) => {
      const uid = String(u._id);
      const mine = currentAssigned.filter((t) => String(t.assignedTo) === uid);
      return [
        uid,
        {
          user: u,
          count: mine.length,
          floors: new Set(mine.map((m) => m.floor).filter((f) => f !== null && f !== undefined)),
        },
      ];
    })
  );

  const assigned = [];
  for (const task of tasksToAssign) {
    let bestCandidate = null;
    let bestCost = Number.POSITIVE_INFINITY;

    for (const candidate of tracker.values()) {
      const hasFloor =
        task.floor !== null && task.floor !== undefined && candidate.floors.has(task.floor);
      const cost = candidate.count * 10 + (hasFloor ? 0 : 2);
      if (cost < bestCost) {
        bestCost = cost;
        bestCandidate = candidate;
      }
    }

    if (!bestCandidate) continue;

    task.assignedTo = bestCandidate.user._id;
    task.assignedAt = new Date();
    task.assignedBy = req.user.id;
    if (task.status === 'Pending') task.status = 'Assigned';
    await task.save();

    bestCandidate.count += 1;
    if (task.floor !== null && task.floor !== undefined) {
      bestCandidate.floors.add(task.floor);
    }

    const pop = await populateTask(task._id);
    assigned.push(pop);
    await emitTaskRealtime(resolvedBranchId, 'task:assigned', pop);
  }

  await audit(req, 'HOUSEKEEPING_AUTO_BALANCED', 'HousekeepingTask', null, {
    branchId: resolvedBranchId,
    assignedCount: assigned.length,
    staffCount: presentHk.length,
  });

  return { assignedCount: assigned.length, tasks: assigned };
}

export async function markStaffAttendance({
  req,
  branchId,
  staffId,
  status,
  date = null,
  reason = '',
}) {
  const resolvedBranchId = resolveHkBranch(req, branchId);
  const shiftDate = date || (await getBranchShiftDate(resolvedBranchId));

  const staffUser = await User.findOne({
    _id: staffId,
    branches: resolvedBranchId,
    status: 'Active',
  }).lean();
  if (!staffUser) throw new NotFoundError('Staff member not found in this branch');

  const attendance = await HousekeepingAttendance.findOneAndUpdate(
    { branch: resolvedBranchId, staff: staffId, date: shiftDate },
    {
      $set: {
        status,
        reason,
        markedBy: req.user.id,
      },
    },
    { upsert: true, new: true }
  );

  let redistributed = { assignedCount: 0, tasks: [] };

  if (status === 'Absent') {
    const openTasks = await HousekeepingTask.find({
      branch: resolvedBranchId,
      assignedTo: staffId,
      status: { $in: ['Assigned', 'In Progress', 'Rejected'] },
    });

    const reopenedIds = [];
    for (const t of openTasks) {
      t.assignedTo = null;
      if (t.status === 'Assigned' || t.status === 'In Progress') {
        t.status = 'Pending';
      }
      await t.save();
      reopenedIds.push(t._id);
    }

    if (reopenedIds.length > 0) {
      try {
        redistributed = await autoBalanceTasks({
          req,
          branchId: resolvedBranchId,
          taskIds: reopenedIds,
        });
      } catch (err) {
        logger.warn('Could not auto-redistribute all tasks on absence', { error: err.message });
      }

      attendance.redistributedCount = redistributed.assignedCount;
      await attendance.save();
    }
  }

  await audit(req, 'HOUSEKEEPING_ATTENDANCE_UPDATED', 'HousekeepingAttendance', null, {
    staffId,
    date: shiftDate,
    status,
    redistributedCount: redistributed.assignedCount,
  });

  return {
    attendance: attendance.toObject(),
    redistributedCount: redistributed.assignedCount,
    redistributedTasks: redistributed.tasks,
  };
}

export async function startTask({ req, taskId, overrideDnd = false }) {
  const task = await HousekeepingTask.findById(taskId);
  if (!task) throw new NotFoundError('Housekeeping task not found');
  resolveHkBranch(req, task.branch);
  assertStaffTaskAccess(req, task);

  if (!['Pending', 'Assigned', 'Rejected', 'Rework'].includes(task.status)) {
    throw new ConflictError(`Cannot start task in status "${task.status}"`);
  }

  const room = await Room.findById(task.room);
  if (!room) throw new NotFoundError('Room not found');
  if (room.doNotDisturb && !overrideDnd) {
    throw new ConflictError('Room has Do Not Disturb active. Skip task or clear DND first.');
  }

  const beforeStatus = task.status;
  if (!task.assignedTo) {
    task.assignedTo = req.user.id;
    task.assignedAt = new Date();
  }
  task.status = 'In Progress';
  task.startedAt = new Date();
  task.completedAt = null;
  task.dndSkipped = false;
  task.dndSkippedReason = '';
  await task.save();

  if (room.status === 'Dirty') {
    await transitionRoomStatus({
      req,
      roomId: room._id,
      toStatus: 'Cleaning',
      reason: `Housekeeping ${task.taskType} started`,
      bypassRoleCheck: true,
    });
  }

  const pop = await populateTask(task._id);
  await audit(
    req,
    'HOUSEKEEPING_TASK_STARTED',
    'HousekeepingTask',
    { status: beforeStatus },
    { status: 'In Progress', roomNumber: room.roomNumber },
    String(task._id)
  );
  await emitTaskRealtime(task.branch, 'task:started', pop);
  return pop;
}

export async function updateTaskProgress({ req, taskId, checklist = null, notes = undefined }) {
  const task = await HousekeepingTask.findById(taskId);
  if (!task) throw new NotFoundError('Housekeeping task not found');
  resolveHkBranch(req, task.branch);
  assertStaffTaskAccess(req, task);

  if (task.status === 'Inspected') {
    throw new ConflictError('Inspected tasks cannot be edited');
  }

  if (Array.isArray(checklist)) {
    for (const patch of checklist) {
      if (typeof patch.index === 'number' && task.checklist[patch.index]) {
        task.checklist[patch.index].checked = Boolean(patch.checked);
      } else if (patch.label) {
        const target = task.checklist.find((c) => c.label === patch.label);
        if (target) target.checked = Boolean(patch.checked);
      }
    }
  }
  if (notes !== undefined) {
    task.notes = notes;
  }

  await task.save();
  const pop = await populateTask(task._id);
  await emitTaskRealtime(task.branch, 'task:updated', pop);
  return pop;
}

export async function addTaskPhotos({ req, taskId, files = [], caption = '' }) {
  const task = await HousekeepingTask.findById(taskId);
  if (!task) throw new NotFoundError('Housekeeping task not found');
  resolveHkBranch(req, task.branch);
  assertStaffTaskAccess(req, task);

  if (!files || files.length === 0) {
    throw new ValidationError('At least one photo file is required');
  }

  for (const file of files) {
    task.photos.push({
      url: `/uploads/${file.filename}`,
      originalName: file.originalname || file.filename,
      caption,
      uploadedAt: new Date(),
    });
  }
  await task.save();
  const pop = await populateTask(task._id);
  await emitTaskRealtime(task.branch, 'task:updated', pop);
  return pop;
}

export async function finishTask({ req, taskId, notes = undefined, consumables = null }) {
  const task = await HousekeepingTask.findById(taskId);
  if (!task) throw new NotFoundError('Housekeeping task not found');
  resolveHkBranch(req, task.branch);
  assertStaffTaskAccess(req, task);

  if (task.status !== 'In Progress') {
    throw new ConflictError(
      `Only "In Progress" tasks can be finished (current status: "${task.status}")`
    );
  }

  const missingRequired = task.checklist.filter((item) => item.required !== false && !item.checked);
  if (missingRequired.length > 0) {
    throw new ValidationError(
      `Complete required checklist items before finishing: ${missingRequired
        .map((m) => m.label)
        .slice(0, 2)
        .join(', ')}`
    );
  }

  const finishedAt = new Date();
  const elapsedMs = task.startedAt
    ? Math.max(60_000, finishedAt.getTime() - task.startedAt.getTime())
    : 60_000;
  task.completedAt = finishedAt;
  task.actualMinutes = Math.max(1, Math.round(elapsedMs / 60_000));
  task.status = 'Completed';
  if (notes !== undefined) task.notes = notes;

  const consumed = [];
  if (Array.isArray(consumables) && consumables.length > 0) {
    for (const c of consumables) {
      if (!c.supplyItemId || !(c.quantity > 0)) continue;
      const item = await SupplyItem.findOne({ _id: c.supplyItemId, branch: task.branch });
      if (item) {
        item.stockQty = Math.max(0, item.stockQty - Number(c.quantity));
        await item.save();
        consumed.push({ supplyItem: item._id, name: item.name, quantity: Number(c.quantity) });
        if (item.stockQty <= item.reorderLevel) {
          await emitDomainEvent(DOMAIN_EVENTS.SUPPLY_LOW_STOCK, {
            branchId: String(task.branch),
            supplyItemId: String(item._id),
            name: item.name,
            stockQty: item.stockQty,
            reorderLevel: item.reorderLevel,
          });
        }
      }
    }
  } else {
    const supplies = await SupplyItem.find({ branch: task.branch, isActive: true });
    for (const item of supplies) {
      const qty = Number(item.defaultUsagePerTask?.[task.taskType] || 0);
      if (qty > 0) {
        item.stockQty = Math.max(0, item.stockQty - qty);
        await item.save();
        consumed.push({ supplyItem: item._id, name: item.name, quantity: qty });
        if (item.stockQty <= item.reorderLevel) {
          await emitDomainEvent(DOMAIN_EVENTS.SUPPLY_LOW_STOCK, {
            branchId: String(task.branch),
            supplyItemId: String(item._id),
            name: item.name,
            stockQty: item.stockQty,
            reorderLevel: item.reorderLevel,
          });
        }
      }
    }
  }
  if (consumed.length > 0) {
    task.consumablesUsed.push(...consumed);
  }

  await task.save();

  const pop = await populateTask(task._id);
  await audit(
    req,
    'HOUSEKEEPING_TASK_COMPLETED',
    'HousekeepingTask',
    { status: 'In Progress' },
    { status: 'Completed', actualMinutes: task.actualMinutes },
    String(task._id)
  );
  await emitTaskRealtime(task.branch, 'task:completed', pop);

  const supIds = await getSupervisorIdsForBranch(task.branch);
  await createInAppNotification({
    userIds: supIds,
    branchId: task.branch,
    title: `Inspection Ready: Room ${pop.room?.roomNumber || ''}`,
    body: `${task.taskType} completed in ${task.actualMinutes}m`,
  });

  await emitDomainEvent(DOMAIN_EVENTS.HOUSEKEEPING_TASK_COMPLETED, {
    branchId: String(task.branch),
    taskId: String(task._id),
    roomId: String(task.room),
    actualMinutes: task.actualMinutes,
  });

  return pop;
}

export async function skipDndTask({ req, taskId, reason = 'Guest Do Not Disturb sign active' }) {
  const task = await HousekeepingTask.findById(taskId);
  if (!task) throw new NotFoundError('Housekeeping task not found');
  resolveHkBranch(req, task.branch);
  assertStaffTaskAccess(req, task);

  await Room.findByIdAndUpdate(task.room, {
    $set: { doNotDisturb: true, dndUpdatedAt: new Date() },
  });

  task.dndSkipped = true;
  task.dndSkippedAt = new Date();
  task.dndSkippedReason = reason;
  await task.save();

  const pop = await populateTask(task._id);
  await audit(req, 'HOUSEKEEPING_TASK_DND_SKIPPED', 'HousekeepingTask', null, {
    taskId: String(task._id),
    roomNumber: pop.room?.roomNumber,
    reason,
  });
  await emitTaskRealtime(task.branch, 'task:dnd-skipped', pop);

  const supIds = await getSupervisorIdsForBranch(task.branch);
  await createInAppNotification({
    userIds: supIds,
    branchId: task.branch,
    title: `DND Skip: Room ${pop.room?.roomNumber || ''}`,
    body: reason,
  });

  return pop;
}

export async function inspectTask({ req, taskId, decision, comment = '' }) {
  const task = await HousekeepingTask.findById(taskId);
  if (!task) throw new NotFoundError('Housekeeping task not found');
  resolveHkBranch(req, task.branch);

  if (task.status !== 'Completed') {
    throw new ConflictError(
      `Only "Completed" tasks can be inspected (current status: "${task.status}")`
    );
  }

  const room = await Room.findById(task.room);
  if (!room) throw new NotFoundError('Room not found');

  if (decision === 'Pass') {
    task.status = 'Inspected';
    task.inspectedBy = req.user.id;
    task.inspectedAt = new Date();
    task.inspectionNotes = comment;
    await task.save();

    if (room.status === 'Cleaning' || room.status === 'Dirty') {
      await transitionRoomStatus({
        req,
        roomId: room._id,
        toStatus: 'Ready',
        reason: comment || 'Housekeeping inspection passed',
        bypassRoleCheck: true,
      });
    }
    if (task.taskType === 'DeepClean') {
      await Room.findByIdAndUpdate(room._id, { $set: { lastDeepCleanAt: new Date() } });
    }

    const pop = await populateTask(task._id);
    await audit(
      req,
      'HOUSEKEEPING_TASK_INSPECTED',
      'HousekeepingTask',
      { status: 'Completed' },
      { status: 'Inspected', comment },
      String(task._id)
    );
    await emitTaskRealtime(task.branch, 'task:inspected', pop);
    await emitDomainEvent(DOMAIN_EVENTS.HOUSEKEEPING_TASK_INSPECTED, {
      branchId: String(task.branch),
      taskId: String(task._id),
      roomId: String(room._id),
      inspectedBy: String(req.user.id),
    });
    return pop;
  }

  if (decision === 'Reject') {
    if (!String(comment || '').trim()) {
      throw new ValidationError('Inspection rejection comment is required');
    }
    task.status = 'Rejected';
    task.rejectionCount = Number(task.rejectionCount || 0) + 1;
    task.rejectionHistory.push({
      rejectedBy: req.user.id,
      comment: comment.trim(),
      rejectedAt: new Date(),
    });
    task.inspectionNotes = comment.trim();
    task.inspectedBy = req.user.id;
    task.inspectedAt = new Date();
    task.startedAt = null;
    task.completedAt = null;
    await task.save();

    if (room.status === 'Cleaning') {
      await transitionRoomStatus({
        req,
        roomId: room._id,
        toStatus: 'Dirty',
        reason: `Inspection rejected: ${comment.trim()}`,
        bypassRoleCheck: true,
      });
    }

    const pop = await populateTask(task._id);
    await audit(
      req,
      'HOUSEKEEPING_TASK_REJECTED',
      'HousekeepingTask',
      { status: 'Completed' },
      { status: 'Rejected', rejectionCount: task.rejectionCount, comment: comment.trim() },
      String(task._id)
    );
    await emitTaskRealtime(task.branch, 'task:rejected', pop);

    if (task.assignedTo) {
      await createInAppNotification({
        userIds: [task.assignedTo],
        branchId: task.branch,
        title: `Rework Needed: Room ${room.roomNumber}`,
        body: `Inspection feedback: ${comment.trim()}`,
      });
    }

    await emitDomainEvent(DOMAIN_EVENTS.HOUSEKEEPING_TASK_REJECTED, {
      branchId: String(task.branch),
      taskId: String(task._id),
      roomId: String(room._id),
      rejectionCount: task.rejectionCount,
      comment: comment.trim(),
    });
    return pop;
  }

  throw new ValidationError('Decision must be "Pass" or "Reject"');
}

export async function reportMaintenanceIssue({
  req,
  taskId,
  title,
  description,
  category = 'General',
  severity = 'Moderate',
  roomOutOfOrder = false,
  files = [],
}) {
  const task = await HousekeepingTask.findById(taskId);
  if (!task) throw new NotFoundError('Housekeeping task not found');
  resolveHkBranch(req, task.branch);
  assertStaffTaskAccess(req, task);

  const priority = SEVERITY_TO_PRIORITY[severity] || 'Medium';
  const slaHours = SLA_HOURS_BY_PRIORITY[priority] || 24;
  const slaDueAt = new Date(Date.now() + slaHours * 3_600_000);
  const ticketNumber = await nextSequence('MNT');

  const photos = (files || []).map((f) => ({
    url: `/uploads/${f.filename}`,
    originalName: f.originalname || f.filename,
    uploadedAt: new Date(),
  }));

  const ticket = await MaintenanceTicket.create({
    ticketNumber,
    branch: task.branch,
    room: task.room,
    sourceTask: task._id,
    reportedByRole: 'Housekeeping',
    title,
    description,
    category,
    severity,
    priority,
    status: 'New',
    responseSlaDueAt: new Date(Date.now() + Math.max(1, slaHours / 4) * 3_600_000),
    resolutionSlaDueAt: slaDueAt,
    slaDueAt,
    reportedBy: req.user.id,
    roomOutOfOrder: Boolean(roomOutOfOrder),
    roomImpact: roomOutOfOrder ? 'Maintenance' : 'None',
    photos,
    statusHistory: [
      {
        fromStatus: '',
        toStatus: 'New',
        changedBy: req.user.id,
        reason: 'Drafted from housekeeping task',
        changedAt: new Date(),
      },
    ],
  });

  task.maintenanceTickets.push(ticket._id);
  await task.save();

  if (roomOutOfOrder) {
    const room = await Room.findById(task.room);
    if (room && ['Dirty', 'Cleaning', 'Ready', 'Available'].includes(room.status)) {
      await transitionRoomStatus({
        req,
        roomId: room._id,
        toStatus: 'Maintenance',
        reason: `Housekeeping issue reported: ${title} (${ticketNumber})`,
        bypassRoleCheck: true,
      });
    }
  }

  await audit(
    req,
    'MAINTENANCE_TICKET_DRAFTED',
    'MaintenanceTicket',
    null,
    {
      ticketNumber,
      title,
      severity,
      priority,
      taskId: String(task._id),
    },
    String(ticket._id)
  );

  await emitDomainEvent(DOMAIN_EVENTS.MAINTENANCE_TICKET_DRAFTED, {
    branchId: String(task.branch),
    ticketId: String(ticket._id),
    ticketNumber,
    roomId: String(task.room),
    severity,
  });

  const popTask = await populateTask(task._id);
  await emitTaskRealtime(task.branch, 'task:issue-reported', popTask);

  return { ticket: ticket.toObject(), task: popTask };
}

export async function toggleRoomDnd({ req, roomId, doNotDisturb }) {
  const room = await Room.findOne({ _id: roomId, isArchived: false });
  if (!room) throw new NotFoundError('Room not found');
  resolveHkBranch(req, room.branch);

  const before = room.doNotDisturb;
  room.doNotDisturb = Boolean(doNotDisturb);
  room.dndUpdatedAt = new Date();
  await room.save();

  await audit(
    req,
    'ROOM_DND_UPDATED',
    'Room',
    { doNotDisturb: before },
    { doNotDisturb: room.doNotDisturb },
    String(room._id)
  );

  emitToBranch(String(room.branch), 'housekeeping:dnd', {
    branchId: String(room.branch),
    roomId: String(room._id),
    roomNumber: room.roomNumber,
    doNotDisturb: room.doNotDisturb,
  });

  return {
    _id: room._id,
    roomNumber: room.roomNumber,
    doNotDisturb: room.doNotDisturb,
    dndUpdatedAt: room.dndUpdatedAt,
  };
}

export async function createMakeUpRoomRequest({
  req,
  roomId = null,
  bookingId = null,
  notes = '',
}) {
  let targetRoomId = roomId;
  let targetBooking = null;

  if (req.user?.roleName === 'Guest') {
    if (!bookingId) throw new ValidationError('bookingId is required');
    targetBooking = await Booking.findById(bookingId).lean();
    if (!targetBooking) throw new NotFoundError('Booking not found');
    if (String(targetBooking.guest) !== String(req.user.guestProfile)) {
      throw new ForbiddenError('Cannot request housekeeping for another guest booking');
    }
    if (targetBooking.status !== 'Checked-in') {
      throw new ConflictError('Make Up Room is only available during an active stay');
    }
    const assigned = targetBooking.lines?.flatMap((l) => l.assignedRooms || []) || [];
    if (!assigned.length) throw new BadRequestError('No room assigned to this stay yet');
    targetRoomId = targetRoomId || assigned[0];
    if (!assigned.some((r) => String(r) === String(targetRoomId))) {
      throw new ForbiddenError('Requested room does not match your active stay');
    }
  } else if (bookingId) {
    targetBooking = await Booking.findById(bookingId).lean();
  }

  if (!targetRoomId) throw new ValidationError('roomId is required');
  const room = await Room.findOne({ _id: targetRoomId, isArchived: false }).lean();
  if (!room) throw new NotFoundError('Room not found');
  if (req.user?.roleName !== 'Guest') {
    resolveHkBranch(req, room.branch);
  }

  if (room.doNotDisturb) {
    await Room.findByIdAndUpdate(room._id, {
      $set: { doNotDisturb: false, dndUpdatedAt: new Date() },
    });
  }

  const existingOpen = await HousekeepingTask.findOne({
    branch: room.branch,
    room: room._id,
    taskType: 'SpecialRequest',
    status: { $in: ['Pending', 'Assigned', 'In Progress', 'Rejected'] },
  }).lean();
  if (existingOpen) {
    return { created: false, task: await populateTask(existingOpen._id) };
  }

  const result = await createTask({
    req,
    branchId: room.branch,
    roomId: room._id,
    bookingId: targetBooking?._id || bookingId || null,
    taskType: 'SpecialRequest',
    priority: 'High',
    priorityTag: 'MakeUpRoom',
    notes: notes || 'Guest requested Make Up Room',
    sourceType: 'MakeUpRoom',
  });

  return result;
}

export async function generateDailyStayoverTasks({ req = null, branchId = null } = {}) {
  const filter = { status: 'Occupied', isActive: true, isArchived: false };
  if (req) filter.branch = resolveHkBranch(req, branchId);
  else if (branchId) filter.branch = branchId;

  const occupiedRooms = await Room.find(filter).lean();
  const created = [];
  const skippedDnd = [];
  const alreadyExisted = [];

  for (const room of occupiedRooms) {
    const shiftDate = await getBranchShiftDate(room.branch);
    if (room.doNotDisturb) {
      skippedDnd.push({ roomId: String(room._id), roomNumber: room.roomNumber });
      continue;
    }

    const res = await createTask({
      req,
      branchId: room.branch,
      roomId: room._id,
      taskType: 'Stayover',
      priority: 'Medium',
      priorityTag: 'Standard',
      sourceType: 'StayoverCron',
      sourceRef: `stayover:${room._id}:${shiftDate}`,
      notes: 'Daily scheduled stay-over service',
    });

    if (res.created) created.push(res.task);
    else alreadyExisted.push(String(room._id));
  }

  return {
    createdCount: created.length,
    skippedDndCount: skippedDnd.length,
    alreadyExistedCount: alreadyExisted.length,
    created,
    skippedDnd,
  };
}

export async function listDeepCleanSchedules({ req, branchId = null }) {
  const resolved = resolveHkBranch(req, branchId);
  return DeepCleanSchedule.find({ branch: resolved })
    .populate('roomType', 'name code')
    .populate('room', 'roomNumber floor')
    .sort({ nextDueAt: 1 })
    .lean();
}

export async function createDeepCleanSchedule({ req, body }) {
  const branchId = resolveHkBranch(req, body.branchId);
  const schedule = await DeepCleanSchedule.create({
    branch: branchId,
    roomType: body.roomType || null,
    room: body.room || null,
    name: body.name,
    frequencyDays: body.frequencyDays,
    nextDueAt: body.nextDueAt ? new Date(body.nextDueAt) : new Date(),
    isActive: body.isActive !== false,
    createdBy: req.user.id,
  });
  await audit(
    req,
    'DEEP_CLEAN_SCHEDULE_CREATED',
    'DeepCleanSchedule',
    null,
    schedule.toObject(),
    String(schedule._id)
  );
  return schedule.toObject();
}

export async function runDueDeepCleanSchedules({ req = null, branchId = null } = {}) {
  const now = new Date();
  const filter = { isActive: true, nextDueAt: { $lte: now } };
  if (branchId) filter.branch = branchId;
  else if (req) filter.branch = resolveHkBranch(req);

  const schedules = await DeepCleanSchedule.find(filter);
  const generated = [];

  for (const sched of schedules) {
    const shiftDate = await getBranchShiftDate(sched.branch, now);
    const roomQuery = { branch: sched.branch, isActive: true, isArchived: false };
    if (sched.room) roomQuery._id = sched.room;
    else if (sched.roomType) roomQuery.roomType = sched.roomType;

    const rooms = await Room.find(roomQuery).lean();
    for (const room of rooms) {
      if (room.doNotDisturb) continue;
      const res = await createTask({
        req,
        branchId: sched.branch,
        roomId: room._id,
        taskType: 'DeepClean',
        priority: 'Medium',
        priorityTag: 'Standard',
        sourceType: 'DeepCleanCron',
        sourceRef: `deepclean:${sched._id}:${room._id}:${shiftDate}`,
        notes: `Recurring Deep Clean: ${sched.name}`,
      });
      if (res.created) generated.push(res.task);
    }

    sched.lastRunAt = now;
    sched.nextDueAt = new Date(now.getTime() + sched.frequencyDays * 86_400_000);
    await sched.save();
  }

  return { generatedCount: generated.length, tasks: generated };
}

export async function listChecklistTemplates({ req, branchId = null }) {
  const resolved = resolveHkBranch(req, branchId);
  return ChecklistTemplate.find({ branch: resolved })
    .populate('roomType', 'name code')
    .sort({ taskType: 1, name: 1 })
    .lean();
}

export async function upsertChecklistTemplate({ req, body }) {
  const branchId = resolveHkBranch(req, body.branchId);
  const filter = body._id
    ? { _id: body._id, branch: branchId }
    : { branch: branchId, taskType: body.taskType, roomType: body.roomType || null };

  const template = await ChecklistTemplate.findOneAndUpdate(
    filter,
    {
      $set: {
        branch: branchId,
        name: body.name,
        taskType: body.taskType,
        roomType: body.roomType || null,
        items: body.items,
        isActive: body.isActive !== false,
      },
    },
    { upsert: true, new: true }
  );
  return template.toObject();
}

export async function listSupplies({ req, branchId = null }) {
  const resolved = resolveHkBranch(req, branchId);
  const items = await SupplyItem.find({ branch: resolved, isActive: true })
    .sort({ category: 1, name: 1 })
    .lean();
  return items.map((i) => ({
    ...i,
    isLowStock: i.stockQty <= i.reorderLevel,
  }));
}

export async function upsertSupplyItem({ req, body }) {
  const branchId = resolveHkBranch(req, body.branchId);
  const filter = body._id
    ? { _id: body._id, branch: branchId }
    : { branch: branchId, name: body.name };
  const doc = await SupplyItem.findOneAndUpdate(
    filter,
    {
      $set: {
        branch: branchId,
        name: body.name,
        sku: body.sku || '',
        category: body.category || 'Cleaning',
        unit: body.unit || 'pcs',
        stockQty: Number(body.stockQty ?? 0),
        reorderLevel: Number(body.reorderLevel ?? 10),
        ...(body.defaultUsagePerTask ? { defaultUsagePerTask: body.defaultUsagePerTask } : {}),
        isActive: true,
      },
    },
    { upsert: true, new: true }
  );
  const obj = doc.toObject();
  return { ...obj, isLowStock: obj.stockQty <= obj.reorderLevel };
}

export async function adjustSupplyStock({ req, supplyId, delta, reason = '' }) {
  const item = await SupplyItem.findById(supplyId);
  if (!item) throw new NotFoundError('Supply item not found');
  resolveHkBranch(req, item.branch);

  const nextQty = item.stockQty + Number(delta);
  if (nextQty < 0) throw new ValidationError('Stock quantity cannot become negative');

  const beforeQty = item.stockQty;
  item.stockQty = nextQty;
  await item.save();

  await audit(
    req,
    'SUPPLY_STOCK_ADJUSTED',
    'SupplyItem',
    { stockQty: beforeQty },
    { stockQty: nextQty, delta, reason },
    String(item._id)
  );

  if (item.stockQty <= item.reorderLevel) {
    await emitDomainEvent(DOMAIN_EVENTS.SUPPLY_LOW_STOCK, {
      branchId: String(item.branch),
      supplyItemId: String(item._id),
      name: item.name,
      stockQty: item.stockQty,
      reorderLevel: item.reorderLevel,
    });
  }

  return { ...item.toObject(), isLowStock: item.stockQty <= item.reorderLevel };
}

export async function listLostFound({ req, query = {} }) {
  const branchId = resolveHkBranch(req, query.branchId);
  const filter = { branch: branchId };
  if (query.status) filter.status = query.status;

  const items = await LostFoundItem.find(filter)
    .populate('room', 'roomNumber floor')
    .populate('foundBy', 'firstName lastName')
    .populate('claimDetails.returnedBy', 'firstName lastName')
    .sort({ foundAt: -1 })
    .lean();
  return { items, total: items.length };
}

export async function createLostFound({ req, body, files = [] }) {
  const branchId = resolveHkBranch(req, body.branchId);
  const itemNumber = await nextSequence('LNF');

  const photos = (files || []).map((f) => ({
    url: `/uploads/${f.filename}`,
    originalName: f.originalname || f.filename,
    uploadedAt: new Date(),
  }));

  const doc = await LostFoundItem.create({
    itemNumber,
    branch: branchId,
    room: body.roomId || null,
    task: body.taskId || null,
    location: body.location || '',
    itemName: body.itemName,
    description: body.description || '',
    category: body.category || 'Personal',
    foundBy: req.user.id,
    foundAt: body.foundAt ? new Date(body.foundAt) : new Date(),
    status: 'Logged',
    photos,
  });

  await audit(
    req,
    'LOST_FOUND_LOGGED',
    'LostFoundItem',
    null,
    { itemNumber, itemName: body.itemName },
    String(doc._id)
  );
  return LostFoundItem.findById(doc._id)
    .populate('room', 'roomNumber floor')
    .populate('foundBy', 'firstName lastName')
    .lean();
}

export async function updateLostFoundStatus({ req, itemId, body }) {
  const item = await LostFoundItem.findById(itemId);
  if (!item) throw new NotFoundError('Lost and found item not found');
  resolveHkBranch(req, item.branch);

  if (body.status === 'Claimed') {
    if (!body.claimedByName?.trim()) {
      throw new ValidationError('Claimant name is required to record a claim');
    }
    item.status = 'Claimed';
    item.claimDetails = {
      claimedByName: body.claimedByName.trim(),
      contact: body.contact || '',
      idReference: body.idReference || '',
      notes: body.notes || '',
      returnedBy: req.user.id,
      claimedAt: new Date(),
    };
  } else if (body.status === 'Disposed') {
    item.status = 'Disposed';
    item.claimDetails = {
      ...(item.claimDetails || {}),
      notes: body.notes || 'Disposed after retention window',
      returnedBy: req.user.id,
      claimedAt: new Date(),
    };
  } else {
    throw new ValidationError('Status must be Claimed or Disposed');
  }

  await item.save();
  await audit(
    req,
    'LOST_FOUND_UPDATED',
    'LostFoundItem',
    null,
    { status: item.status, itemNumber: item.itemNumber },
    String(item._id)
  );
  return LostFoundItem.findById(item._id)
    .populate('room', 'roomNumber floor')
    .populate('foundBy', 'firstName lastName')
    .populate('claimDetails.returnedBy', 'firstName lastName')
    .lean();
}

export async function getMetrics({ req, query = {} }) {
  const branchId = resolveHkBranch(req, query.branchId);
  const startDate = query.startDate
    ? new Date(`${query.startDate}T00:00:00.000Z`)
    : new Date(Date.now() - 30 * 86_400_000);
  const endDate = query.endDate ? new Date(`${query.endDate}T23:59:59.999Z`) : new Date();

  const tasks = await HousekeepingTask.find({
    branch: branchId,
    createdAt: { $gte: startDate, $lte: endDate },
  })
    .populate('assignedTo', 'firstName lastName')
    .lean();

  let completedCount = 0;
  let inspectedCount = 0;
  let firstPassCount = 0;
  let totalRejections = 0;
  let totalMinutes = 0;
  let durationSamples = 0;
  let dndSkippedCount = 0;

  const byHousekeeperMap = new Map();

  for (const t of tasks) {
    if (t.status === 'Completed') completedCount += 1;
    if (t.status === 'Inspected') {
      inspectedCount += 1;
      if (!t.rejectionCount) firstPassCount += 1;
    }
    if (t.rejectionCount > 0) totalRejections += t.rejectionCount;
    if (t.dndSkipped) dndSkippedCount += 1;
    if (typeof t.actualMinutes === 'number' && t.actualMinutes > 0) {
      totalMinutes += t.actualMinutes;
      durationSamples += 1;
    }

    if (t.assignedTo) {
      const uid = String(t.assignedTo._id || t.assignedTo);
      const name = t.assignedTo.firstName
        ? `${t.assignedTo.firstName} ${t.assignedTo.lastName || ''}`.trim()
        : 'Staff';
      if (!byHousekeeperMap.has(uid)) {
        byHousekeeperMap.set(uid, {
          staffId: uid,
          name,
          shifts: new Set(),
          tasksCompleted: 0,
          inspectedCount: 0,
          rejections: 0,
          totalMinutes: 0,
          durationSamples: 0,
        });
      }
      const row = byHousekeeperMap.get(uid);
      if (t.shiftDate) row.shifts.add(t.shiftDate);
      if (['Completed', 'Inspected'].includes(t.status)) row.tasksCompleted += 1;
      if (t.status === 'Inspected') row.inspectedCount += 1;
      row.rejections += Number(t.rejectionCount || 0);
      if (typeof t.actualMinutes === 'number' && t.actualMinutes > 0) {
        row.totalMinutes += t.actualMinutes;
        row.durationSamples += 1;
      }
    }
  }

  const avgCleaningMinutes = durationSamples
    ? Math.round((totalMinutes / durationSamples) * 10) / 10
    : 0;
  const totalEvaluated = inspectedCount + totalRejections;
  const inspectionPassRate = totalEvaluated
    ? Math.round((inspectedCount / totalEvaluated) * 1000) / 10
    : 100;
  const firstPassRate = inspectedCount
    ? Math.round((firstPassCount / inspectedCount) * 1000) / 10
    : 100;

  const byHousekeeper = [...byHousekeeperMap.values()].map((row) => {
    const shiftCount = Math.max(1, row.shifts.size);
    const totalEval = row.inspectedCount + row.rejections;
    return {
      staffId: row.staffId,
      name: row.name,
      shiftsWorked: row.shifts.size,
      tasksCompleted: row.tasksCompleted,
      roomsPerShift: Math.round((row.tasksCompleted / shiftCount) * 10) / 10,
      avgCleaningMinutes: row.durationSamples
        ? Math.round((row.totalMinutes / row.durationSamples) * 10) / 10
        : 0,
      inspectionPassRate: totalEval
        ? Math.round((row.inspectedCount / totalEval) * 1000) / 10
        : 100,
      rejections: row.rejections,
    };
  });

  const avgRoomsPerHousekeeperPerShift = byHousekeeper.length
    ? Math.round(
        (byHousekeeper.reduce((sum, r) => sum + r.roomsPerShift, 0) / byHousekeeper.length) * 10
      ) / 10
    : 0;

  const lowStockCount = await SupplyItem.countDocuments({
    branch: branchId,
    isActive: true,
    $expr: { $lte: ['$stockQty', '$reorderLevel'] },
  });

  return {
    branchId,
    totalTasks: tasks.length,
    openCount: tasks.filter((t) =>
      ['Pending', 'Assigned', 'In Progress', 'Rejected'].includes(t.status)
    ).length,
    completedCount,
    inspectedCount,
    totalRejections,
    dndSkippedCount,
    avgCleaningMinutes,
    inspectionPassRate,
    firstPassRate,
    avgRoomsPerHousekeeperPerShift,
    lowStockCount,
    byHousekeeper,
  };
}
