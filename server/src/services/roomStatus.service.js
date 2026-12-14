import { DOMAIN_EVENTS, emitDomainEvent } from '../events/domainEvents.js';
import { Room } from '../models/index.js';
import { USER_ROLES } from '../models/constants.js';
import { emitToBranch } from '../sockets/index.js';
import { audit } from '../utils/audit.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors.js';

export const ROOM_STATUS_TRANSITIONS = {
  Available: {
    Reserved: ['Super Admin', 'Branch Manager', 'Receptionist'],
    Occupied: ['Super Admin', 'Branch Manager', 'Receptionist'],
    Dirty: [
      'Super Admin',
      'Branch Manager',
      'Receptionist',
      'Housekeeping Supervisor',
      'Housekeeping Staff',
    ],
    Maintenance: [
      'Super Admin',
      'Branch Manager',
      'Housekeeping Supervisor',
      'Maintenance Technician',
    ],
    'Out of Order': ['Super Admin', 'Branch Manager', 'Maintenance Technician'],
  },
  Reserved: {
    Available: ['Super Admin', 'Branch Manager', 'Receptionist'],
    Occupied: ['Super Admin', 'Branch Manager', 'Receptionist'],
    Maintenance: ['Super Admin', 'Branch Manager', 'Maintenance Technician'],
    'Out of Order': ['Super Admin', 'Branch Manager'],
  },
  Occupied: {
    Dirty: ['Super Admin', 'Branch Manager', 'Receptionist'],
  },
  Dirty: {
    Cleaning: ['Super Admin', 'Branch Manager', 'Housekeeping Supervisor', 'Housekeeping Staff'],
    Maintenance: [
      'Super Admin',
      'Branch Manager',
      'Housekeeping Supervisor',
      'Maintenance Technician',
    ],
    'Out of Order': ['Super Admin', 'Branch Manager', 'Maintenance Technician'],
  },
  Cleaning: {
    Ready: ['Super Admin', 'Branch Manager', 'Housekeeping Supervisor'],
    Dirty: ['Super Admin', 'Branch Manager', 'Housekeeping Supervisor', 'Housekeeping Staff'],
    Maintenance: [
      'Super Admin',
      'Branch Manager',
      'Housekeeping Supervisor',
      'Maintenance Technician',
    ],
    'Out of Order': ['Super Admin', 'Branch Manager', 'Maintenance Technician'],
  },
  Ready: {
    Available: ['Super Admin', 'Branch Manager', 'Receptionist', 'Housekeeping Supervisor'],
    Reserved: ['Super Admin', 'Branch Manager', 'Receptionist'],
    Occupied: ['Super Admin', 'Branch Manager', 'Receptionist'],
    Dirty: ['Super Admin', 'Branch Manager', 'Receptionist', 'Housekeeping Supervisor'],
    Maintenance: [
      'Super Admin',
      'Branch Manager',
      'Housekeeping Supervisor',
      'Maintenance Technician',
    ],
    'Out of Order': ['Super Admin', 'Branch Manager', 'Maintenance Technician'],
  },
  Maintenance: {
    Dirty: ['Super Admin', 'Branch Manager', 'Maintenance Technician', 'Housekeeping Supervisor'],
    Ready: ['Super Admin', 'Branch Manager', 'Maintenance Technician', 'Housekeeping Supervisor'],
    'Out of Order': ['Super Admin', 'Branch Manager', 'Maintenance Technician'],
  },
  'Out of Order': {
    Dirty: ['Super Admin', 'Branch Manager', 'Maintenance Technician'],
    Maintenance: ['Super Admin', 'Branch Manager', 'Maintenance Technician'],
    Available: ['Super Admin', 'Branch Manager'],
  },
};

function canRoleTriggerTransition(allowedRoles, roleName, permissions = []) {
  if (!roleName) return false;
  if (USER_ROLES.includes(roleName)) {
    return allowedRoles.includes(roleName);
  }
  return permissions.includes('rooms.status');
}

export function getAllowedTransitions(fromStatus, roleName = null, permissions = []) {
  const edges = ROOM_STATUS_TRANSITIONS[fromStatus] || {};
  const nextStatuses = Object.keys(edges);
  if (!roleName) return nextStatuses;
  return nextStatuses.filter((toStatus) =>
    canRoleTriggerTransition(edges[toStatus], roleName, permissions)
  );
}

export async function transitionRoomStatus({
  req = null,
  roomId,
  toStatus,
  reason = '',
  bypassRoleCheck = false,
}) {
  const room = await Room.findById(roomId);
  if (!room || room.isArchived) {
    throw new NotFoundError('Room not found');
  }

  if (req?.user && req.user.roleName !== 'Super Admin') {
    const allowedBranches = (req.user.branches || []).map(String);
    if (!allowedBranches.includes(String(room.branch))) {
      throw new ForbiddenError('Access denied for the requested branch');
    }
  }

  const fromStatus = room.status;
  if (fromStatus === toStatus) {
    throw new BadRequestError(`Room ${room.roomNumber} is already in status "${toStatus}"`);
  }

  const transitions = ROOM_STATUS_TRANSITIONS[fromStatus];
  const allowedRoles = transitions?.[toStatus];
  if (!allowedRoles) {
    throw new BadRequestError(
      `Illegal room status transition from "${fromStatus}" to "${toStatus}"`
    );
  }

  if (!bypassRoleCheck && req?.user) {
    if (!canRoleTriggerTransition(allowedRoles, req.user.roleName, req.user.permissions)) {
      throw new ForbiddenError(
        `Role "${req.user.roleName}" is not permitted to move a room from "${fromStatus}" to "${toStatus}"`
      );
    }
  }

  const changedAt = new Date();
  const cleanReason = typeof reason === 'string' ? reason.trim() : '';

  room.status = toStatus;
  room.statusHistory.push({
    fromStatus,
    toStatus,
    changedBy: req?.user?.id || null,
    reason: cleanReason,
    changedAt,
  });

  await room.save();

  const eventPayload = {
    branchId: String(room.branch),
    roomId: String(room._id),
    roomNumber: room.roomNumber,
    roomTypeId: String(room.roomType),
    fromStatus,
    toStatus,
    changedBy: req?.user?.id || null,
    reason: cleanReason,
    changedAt: changedAt.toISOString(),
  };

  await audit(
    req,
    'room.status_change',
    'Room',
    { status: fromStatus },
    { status: toStatus, reason: cleanReason },
    String(room._id)
  );

  await emitDomainEvent(DOMAIN_EVENTS.ROOM_STATUS_CHANGED, eventPayload);
  emitToBranch(room.branch, 'room:status', eventPayload);

  return { room, transition: eventPayload };
}
