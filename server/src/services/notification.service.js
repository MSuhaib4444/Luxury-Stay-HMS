import mongoose from 'mongoose';
import {
  Announcement,
  Branch,
  Notification,
  NotificationPreference,
  Role,
  User,
} from '../models/index.js';
import { NOTIFICATION_CATEGORIES } from '../models/Engagement.js';
import { DOMAIN_EVENTS } from '../events/domainEvents.js';
import { getIO } from '../sockets/index.js';
import { audit } from '../utils/audit.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { dispatchMessagingChannel } from './channels/smsWhatsappAdapter.js';
import { renderTemplatePayload } from './emailTemplate.service.js';
import { sendMail } from './mail.service.js';
import { resolveBranchForRequest } from './roomType.service.js';

const ROLE_LINKS = {
  Reservations: '/console/reservations',
  FrontDesk: '/console/front-desk',
  Housekeeping: '/console/housekeeping',
  Maintenance: '/console/maintenance',
  Finance: '/console/finance',
  GuestServices: '/console/services',
  Feedback: '/console/feedback',
  System: '/console/notifications',
};

export const NOTIFICATION_RULES = {
  [DOMAIN_EVENTS.BOOKING_CREATED]: {
    category: 'Reservations',
    priority: 'Normal',
    isCritical: false,
    dedupeWindowMinutes: 10,
    staffRoles: ['receptionist', 'branch-manager'],
    guestChannelEnabled: false,
    build(payload) {
      const ref = payload.reference || payload.bookingId;
      return {
        title: `New Reservation: ${ref}`,
        body: `${payload.guestName || 'Guest'} booked ${payload.nights || 1} night(s)${payload.status ? ` (${payload.status})` : ''}.`,
        link: '/console/reservations',
        dedupeKey: `booking:created:${payload.bookingId || ref}`,
      };
    },
  },
  [DOMAIN_EVENTS.BOOKING_CONFIRMED]: {
    category: 'Reservations',
    priority: 'Normal',
    isCritical: false,
    dedupeWindowMinutes: 10,
    staffRoles: ['receptionist', 'branch-manager'],
    guestChannelEnabled: true,
    templateKey: 'booking_confirmation',
    build(payload) {
      const ref = payload.reference || payload.bookingId;
      return {
        title: `Reservation Confirmed: ${ref}`,
        body: `${payload.guestName || 'Guest'} confirmed reservation ${ref}.`,
        guestTitle: `Reservation Confirmed: ${ref}`,
        guestBody: `Your stay (${ref}) is confirmed. We look forward to welcoming you.`,
        link: '/console/reservations',
        guestLink: '/portal/stays',
        dedupeKey: `booking:confirmed:${payload.bookingId || ref}`,
        templateVariables: {
          guestName: payload.guestName || 'Valued Guest',
          reference: ref,
          checkIn: payload.checkInLabel || '',
          checkOut: payload.checkOutLabel || '',
          totalFormatted: payload.totalFormatted || '',
          bookingUrl: '/portal/stays',
        },
      };
    },
  },
  [DOMAIN_EVENTS.BOOKING_MODIFIED]: {
    category: 'Reservations',
    priority: 'Normal',
    isCritical: false,
    dedupeWindowMinutes: 5,
    staffRoles: ['receptionist'],
    guestChannelEnabled: true,
    templateKey: 'booking_modification',
    build(payload) {
      const ref = payload.reference || payload.bookingId;
      return {
        title: `Reservation Modified: ${ref}`,
        body: `Booking ${ref} dates or room details were updated.`,
        guestTitle: `Reservation Updated: ${ref}`,
        guestBody: `Your reservation ${ref} has been updated with revised stay details.`,
        link: '/console/reservations',
        guestLink: '/portal/stays',
        dedupeKey: `booking:modified:${payload.bookingId || ref}:${payload.revisionKey || ''}`,
      };
    },
  },
  [DOMAIN_EVENTS.BOOKING_CANCELLED]: {
    category: 'Reservations',
    priority: 'High',
    isCritical: false,
    dedupeWindowMinutes: 15,
    staffRoles: ['receptionist', 'branch-manager'],
    guestChannelEnabled: true,
    templateKey: 'booking_cancellation',
    build(payload) {
      const ref = payload.reference || payload.bookingId;
      return {
        title: `Reservation Cancelled: ${ref}`,
        body: `${payload.guestName || 'Guest'} reservation ${ref} was cancelled.${payload.reason ? ` Reason: ${payload.reason}` : ''}`,
        guestTitle: `Cancellation Confirmed: ${ref}`,
        guestBody: `Reservation ${ref} has been cancelled as requested.`,
        link: '/console/reservations',
        guestLink: '/portal/stays',
        dedupeKey: `booking:cancelled:${payload.bookingId || ref}`,
      };
    },
  },
  [DOMAIN_EVENTS.ARRIVAL_DUE]: {
    category: 'FrontDesk',
    priority: 'High',
    isCritical: false,
    dedupeWindowMinutes: 180,
    staffRoles: ['receptionist'],
    build(payload) {
      const ref = payload.reference || payload.bookingId || 'Arrivals';
      return {
        title: `Arrival Due Today: ${ref}`,
        body: `${payload.guestName || 'Guest'} (${ref}) is expected for check-in today.`,
        link: '/console/front-desk',
        dedupeKey: `arrival:due:${payload.bookingId || ref}:${payload.dateKey || ''}`,
      };
    },
  },
  [DOMAIN_EVENTS.BOOKING_REMINDER_DUE]: {
    category: 'Reservations',
    priority: 'Normal',
    isCritical: false,
    dedupeWindowMinutes: 1440,
    staffRoles: [],
    guestChannelEnabled: true,
    templateKey: 'pre_arrival_reminder',
    build(payload) {
      const ref = payload.reference || payload.bookingId;
      return {
        title: `Pre-Arrival Reminder: ${ref}`,
        body: `Your stay (${ref}) begins in under 48 hours.`,
        link: '/portal/stays',
        guestLink: '/portal/stays',
        dedupeKey: `booking:reminder:${payload.bookingId || ref}`,
      };
    },
  },
  [DOMAIN_EVENTS.CHECKOUT_REMINDER_DUE]: {
    category: 'FrontDesk',
    priority: 'Normal',
    isCritical: false,
    dedupeWindowMinutes: 720,
    staffRoles: ['receptionist'],
    guestChannelEnabled: true,
    templateKey: 'checkout_reminder',
    build(payload) {
      const ref = payload.reference || payload.bookingId;
      return {
        title: `Departure Due Today: ${ref}`,
        body: `${payload.guestName || 'Guest'} (${ref}) is scheduled for check-out today.`,
        guestTitle: `Check-Out Reminder: ${ref}`,
        guestBody: `Standard departure time today is ${payload.checkOutTime || '12:00'}.`,
        link: '/console/front-desk',
        guestLink: '/portal/stays',
        dedupeKey: `checkout:reminder:${payload.bookingId || ref}:${payload.dateKey || ''}`,
      };
    },
  },
  [DOMAIN_EVENTS.LATE_CHECKOUT_REQUESTED]: {
    category: 'FrontDesk',
    priority: 'High',
    isCritical: false,
    dedupeWindowMinutes: 30,
    staffRoles: ['receptionist', 'branch-manager'],
    build(payload) {
      const ref = payload.reference || payload.bookingId;
      return {
        title: `Late Check-Out Request: ${ref}`,
        body: `${payload.guestName || 'Guest'} requested departure at ${payload.requestedTime || 'Extended'}.`,
        link: '/console/front-desk',
        dedupeKey: `lateco:req:${payload.bookingId}`,
      };
    },
  },
  [DOMAIN_EVENTS.LATE_CHECKOUT_DECIDED]: {
    category: 'FrontDesk',
    priority: 'Normal',
    isCritical: false,
    dedupeWindowMinutes: 30,
    staffRoles: [],
    guestChannelEnabled: true,
    build(payload) {
      return {
        title: `Late Check-Out ${payload.decision || 'Updated'}`,
        body: `Your late departure request for reservation ${payload.reference || ''} is ${payload.decision}.`,
        link: '/portal/stays',
        guestLink: '/portal/stays',
        dedupeKey: `lateco:dec:${payload.bookingId}:${payload.decision}`,
      };
    },
  },
  [DOMAIN_EVENTS.WAKEUP_CALL_DUE]: {
    category: 'FrontDesk',
    priority: 'Critical',
    isCritical: true,
    dedupeWindowMinutes: 15,
    staffRoles: ['receptionist', 'service-staff'],
    build(payload) {
      return {
        title: `Wake-Up Call Due: Room ${payload.roomNumber || ''}`,
        body: `${payload.guestName || 'Guest'} scheduled a wake-up call now.`,
        link: '/console/front-desk',
        dedupeKey: `wakeup:due:${payload.wakeUpId}`,
      };
    },
  },
  [DOMAIN_EVENTS.HOUSEKEEPING_TASK_REQUESTED]: {
    category: 'Housekeeping',
    priority: 'High',
    isCritical: false,
    dedupeWindowMinutes: 20,
    staffRoles: ['housekeeping-supervisor'],
    build(payload) {
      return {
        title: `Housekeeping Task (${payload.priority || 'Normal'}): Room ${payload.roomNumber || ''}`,
        body: `${payload.taskType || 'Cleaning'} requested${payload.reference ? ` (${payload.reference})` : ''}.`,
        link: '/console/housekeeping',
        dedupeKey: `hk:req:${payload.roomId || payload.roomNumber}:${payload.taskType || ''}:${payload.bookingId || ''}`,
      };
    },
  },
  [DOMAIN_EVENTS.HOUSEKEEPING_TASK_ASSIGNED]: {
    category: 'Housekeeping',
    priority: 'Normal',
    isCritical: false,
    dedupeWindowMinutes: 10,
    staffRoles: [],
    assignedUserField: 'assigneeId',
    build(payload) {
      return {
        title: `Assigned Cleaning Task: Room ${payload.roomNumber || ''}`,
        body: `${payload.taskType || 'Task'} assigned to your shift queue (${payload.priority || 'Normal'} priority).`,
        link: '/console/housekeeping',
        dedupeKey: `hk:assign:${payload.taskId}:${payload.assigneeId || ''}`,
      };
    },
  },
  [DOMAIN_EVENTS.MAINTENANCE_TICKET_CREATED]: {
    category: 'Maintenance',
    priority: 'High',
    isCritical: false,
    dedupeWindowMinutes: 15,
    staffRoles: ['maintenance-technician', 'branch-manager'],
    build(payload) {
      return {
        title: `New Maintenance Ticket: ${payload.ticketNumber || ''}`,
        body: `${payload.category || 'General'} (${payload.priority || 'Normal'}) reported.`,
        link: '/console/maintenance',
        dedupeKey: `mnt:created:${payload.ticketId}`,
      };
    },
  },
  [DOMAIN_EVENTS.MAINTENANCE_TICKET_DRAFTED]: {
    category: 'Maintenance',
    priority: 'High',
    isCritical: false,
    dedupeWindowMinutes: 15,
    staffRoles: ['maintenance-technician'],
    build(payload) {
      return {
        title: `Housekeeping Maintenance Draft: Room ${payload.roomNumber || ''}`,
        body: `${payload.title || 'Issue reported during housekeeping inspection'}.`,
        link: '/console/maintenance',
        dedupeKey: `mnt:draft:${payload.ticketId || payload.roomId}:${payload.title || ''}`,
      };
    },
  },
  [DOMAIN_EVENTS.MAINTENANCE_TICKET_ASSIGNED]: {
    category: 'Maintenance',
    priority: 'Normal',
    isCritical: false,
    dedupeWindowMinutes: 10,
    staffRoles: [],
    assignedUserField: 'technicianId',
    build(payload) {
      return {
        title: `Ticket Assigned: ${payload.ticketNumber || ''}`,
        body: `You have been assigned ticket ${payload.ticketNumber}.`,
        link: '/console/maintenance',
        dedupeKey: `mnt:assign:${payload.ticketId}:${payload.technicianId}`,
      };
    },
  },
  [DOMAIN_EVENTS.MAINTENANCE_SLA_ESCALATED]: {
    category: 'Maintenance',
    priority: 'Critical',
    isCritical: true,
    dedupeWindowMinutes: 60,
    staffRoles: ['branch-manager', 'maintenance-technician'],
    build(payload) {
      return {
        title: `SLA Breached & Escalated: ${payload.ticketNumber || ''}`,
        body: `Maintenance ticket ${payload.ticketNumber || ''} exceeded ${payload.priority || 'High'} SLA.`,
        link: '/console/maintenance',
        dedupeKey: `mnt:sla:${payload.ticketId}`,
      };
    },
  },
  [DOMAIN_EVENTS.FEEDBACK_LOW_RATING]: {
    category: 'Feedback',
    priority: 'Critical',
    isCritical: true,
    dedupeWindowMinutes: 120,
    staffRoles: ['branch-manager', 'super-admin'],
    templateKey: 'low_rating_alert',
    build(payload) {
      return {
        title: `Low Rating Alert (${payload.overallRating || 1}/5) — ${payload.taskNumber || ''}`,
        body: payload.comment
          ? `"${String(payload.comment).slice(0, 120)}"`
          : 'Follow-up required before SLA deadline.',
        link: '/console/feedback',
        dedupeKey: `fb:low:${payload.feedbackId}`,
      };
    },
  },
  [DOMAIN_EVENTS.FEEDBACK_REQUEST_SCHEDULED]: {
    category: 'Feedback',
    priority: 'Normal',
    isCritical: false,
    dedupeWindowMinutes: 1440,
    staffRoles: [],
    guestChannelEnabled: true,
    build(payload) {
      return {
        title: `Share Reflections on Stay ${payload.reference || ''}`,
        body: 'Thank you for staying with us. Your invitation link has been emailed.',
        link: '/portal/stays',
        guestLink: '/portal/stays',
        dedupeKey: `fb:req:${payload.bookingId}`,
      };
    },
  },
  [DOMAIN_EVENTS.REFUND_REQUESTED]: {
    category: 'Finance',
    priority: 'Critical',
    isCritical: true,
    dedupeWindowMinutes: 30,
    staffRoles: ['branch-manager', 'accountant'],
    templateKey: 'refund_request_alert',
    build(payload) {
      return {
        title: `Refund Approval Requested: ${payload.refundNumber || ''}`,
        body: `Folio ${payload.folioNumber || ''} refund (${payload.amountMinor || 0} minor) awaits review.${payload.reason ? ` Reason: ${payload.reason}` : ''}`,
        link: '/console/finance',
        dedupeKey: `refund:req:${payload.refundId || payload.refundNumber}`,
      };
    },
  },
  [DOMAIN_EVENTS.REFUND_APPROVED]: {
    category: 'Finance',
    priority: 'High',
    isCritical: false,
    dedupeWindowMinutes: 30,
    staffRoles: ['accountant', 'branch-manager'],
    build(payload) {
      return {
        title: `Refund Approved: ${payload.refundNumber || ''}`,
        body: `Approved refund posted (${payload.refundNumber || ''}).`,
        link: '/console/finance',
        dedupeKey: `refund:app:${payload.refundId || payload.refundNumber}`,
      };
    },
  },
  [DOMAIN_EVENTS.INVOICE_FINALISED]: {
    category: 'Finance',
    priority: 'Normal',
    isCritical: false,
    dedupeWindowMinutes: 60,
    staffRoles: ['accountant'],
    guestChannelEnabled: true,
    build(payload) {
      return {
        title: `Final Invoice Issued: ${payload.invoiceNumber || ''}`,
        body: `Invoice ${payload.invoiceNumber || ''} finalised.`,
        guestTitle: `Invoice Ready: ${payload.invoiceNumber || ''}`,
        guestBody: `Your final stay invoice ${payload.invoiceNumber || ''} is ready to view.`,
        link: '/console/finance',
        guestLink: '/portal/stays',
        dedupeKey: `inv:final:${payload.invoiceId || payload.invoiceNumber}`,
      };
    },
  },
  [DOMAIN_EVENTS.UNPAID_FOLIOS_FLAGGED]: {
    category: 'Finance',
    priority: 'High',
    isCritical: false,
    dedupeWindowMinutes: 360,
    staffRoles: ['accountant', 'branch-manager'],
    build(payload) {
      return {
        title: `Unpaid Folios Flagged (${payload.flaggedCount || 0})`,
        body: `Night Audit (${payload.businessDate || ''}) flagged ${payload.flaggedCount || 0} open folio(s) requiring collection.`,
        link: '/console/finance',
        dedupeKey: `audit:unpaid:${payload.branchId}:${payload.businessDate}`,
      };
    },
  },
  [DOMAIN_EVENTS.OCCUPANCY_THRESHOLD_REACHED]: {
    category: 'System',
    priority: 'High',
    isCritical: false,
    dedupeWindowMinutes: 360,
    staffRoles: ['branch-manager', 'super-admin'],
    build(payload) {
      return {
        title: `Occupancy Alert (${payload.occupancyPercent || 0}%)`,
        body: `${payload.roomTypeName || 'Residence'} reached ${payload.occupancyPercent || 0}% occupancy (${payload.startDate || ''}).`,
        link: '/console/rates',
        dedupeKey: `occ:${payload.branchId}:${payload.roomTypeId || 'all'}:${payload.startDate || ''}:${Math.round(payload.occupancyPercent || 0)}`,
      };
    },
  },
  [DOMAIN_EVENTS.SERVICE_REQUEST_CREATED]: {
    category: 'GuestServices',
    priority: 'Normal',
    isCritical: false,
    dedupeWindowMinutes: 10,
    staffRoles: ['service-staff', 'receptionist'],
    guestChannelEnabled: true,
    build(payload) {
      return {
        title: `New ${payload.department || 'Guest Service'} Order: ${payload.requestNumber || ''}`,
        body: `${payload.summary || 'Guest service request received'}.`,
        guestTitle: `Order Received: ${payload.requestNumber || ''}`,
        guestBody: `Our ${payload.department || 'concierge'} team has received your request.`,
        link: '/console/services',
        guestLink: '/portal/services',
        dedupeKey: `srv:created:${payload.requestId}`,
      };
    },
  },
  [DOMAIN_EVENTS.SERVICE_DELIVERED]: {
    category: 'GuestServices',
    priority: 'Normal',
    isCritical: false,
    dedupeWindowMinutes: 15,
    staffRoles: [],
    guestChannelEnabled: true,
    build(payload) {
      return {
        title: `Service Delivered: ${payload.requestNumber || ''}`,
        body: `Your request ${payload.requestNumber || ''} has been delivered.`,
        link: '/portal/services',
        guestLink: '/portal/services',
        dedupeKey: `srv:delivered:${payload.requestId}`,
      };
    },
  },
};

export function emitSocketToUser(userId, eventName, payload) {
  const io = getIO();
  if (!io || !userId) return;
  const room = `user:${String(userId)}`;
  io.of('/staff').to(room).emit(eventName, payload);
  io.of('/guest').to(room).emit(eventName, payload);
  io.of('/').to(room).emit(eventName, payload);
}

export function emitSocketToBranchAndRoles(branchId, eventName, payload) {
  const io = getIO();
  if (!io) return;
  if (branchId) {
    const bRoom = `branch:${String(branchId)}`;
    io.of('/staff').to(bRoom).emit(eventName, payload);
    io.of('/guest').to(bRoom).emit(eventName, payload);
    io.of('/').to(bRoom).emit(eventName, payload);
  } else {
    io.of('/staff').emit(eventName, payload);
    io.of('/guest').emit(eventName, payload);
    io.of('/').emit(eventName, payload);
  }
}

export async function resolveAudienceUsers({
  branchId = null,
  staffRoles = [],
  assignedUserIds = [],
  guestId = null,
  includeStaff = true,
  includeGuest = false,
}) {
  const userDocsMap = new Map();

  if (includeStaff && staffRoles.length > 0) {
    const roleDocs = await Role.find({ slug: { $in: staffRoles } })
      .select('_id slug')
      .lean();
    if (roleDocs.length > 0) {
      const superRoleIds = roleDocs.filter((r) => r.slug === 'super-admin').map((r) => r._id);
      const branchRoleIds = roleDocs.filter((r) => r.slug !== 'super-admin').map((r) => r._id);

      const orQueries = [];
      if (superRoleIds.length > 0) {
        orQueries.push({ role: { $in: superRoleIds } });
      }
      if (branchRoleIds.length > 0) {
        orQueries.push({
          role: { $in: branchRoleIds },
          ...(branchId ? { branches: branchId } : {}),
        });
      }

      if (orQueries.length > 0) {
        const staffUsers = await User.find({
          status: 'Active',
          isDeleted: { $ne: true },
          $or: orQueries,
        })
          .select('_id email phone firstName lastName role branches guestProfile')
          .lean();
        for (const u of staffUsers) userDocsMap.set(String(u._id), { ...u, audienceKind: 'staff' });
      }
    }
  }

  const validAssigned = assignedUserIds.filter((id) => id && mongoose.isValidObjectId(id));
  if (validAssigned.length > 0) {
    const specificUsers = await User.find({
      _id: { $in: validAssigned },
      status: 'Active',
      isDeleted: { $ne: true },
    })
      .select('_id email phone firstName lastName role branches guestProfile')
      .lean();
    for (const u of specificUsers) userDocsMap.set(String(u._id), { ...u, audienceKind: 'staff' });
  }

  if (includeGuest && guestId && mongoose.isValidObjectId(guestId)) {
    const guestUser = await User.findOne({
      guestProfile: guestId,
      status: 'Active',
      isDeleted: { $ne: true },
    })
      .select('_id email phone firstName lastName role branches guestProfile')
      .lean();
    if (guestUser) userDocsMap.set(String(guestUser._id), { ...guestUser, audienceKind: 'guest' });
  }

  return Array.from(userDocsMap.values());
}

export async function getDefaultPreferencesObject() {
  return {
    categories: Object.fromEntries(
      NOTIFICATION_CATEGORIES.map((cat) => [cat, { inApp: true, email: true, sms: false }])
    ),
    quietHours: { enabled: false, start: '22:00', end: '07:00' },
  };
}

export async function getUserNotificationPreferences(userId) {
  const defaults = await getDefaultPreferencesObject();
  const doc = await NotificationPreference.findOne({ user: userId }).lean();
  if (!doc) return { user: String(userId), ...defaults };

  const mergedCategories = { ...defaults.categories };
  for (const cat of NOTIFICATION_CATEGORIES) {
    if (doc.categories?.[cat]) {
      mergedCategories[cat] = {
        inApp: doc.categories[cat].inApp !== false,
        email: doc.categories[cat].email !== false,
        sms: Boolean(doc.categories[cat].sms),
      };
    }
  }
  return {
    user: String(userId),
    categories: mergedCategories,
    quietHours: doc.quietHours || defaults.quietHours,
    updatedAt: doc.updatedAt || null,
  };
}

export async function updateUserNotificationPreferences(req, body = {}) {
  const current = await getUserNotificationPreferences(req.user.id);
  const nextCategories = { ...current.categories };
  if (body.categories && typeof body.categories === 'object') {
    for (const cat of NOTIFICATION_CATEGORIES) {
      if (body.categories[cat]) {
        nextCategories[cat] = {
          inApp: body.categories[cat].inApp ?? nextCategories[cat].inApp,
          email: body.categories[cat].email ?? nextCategories[cat].email,
          sms: body.categories[cat].sms ?? nextCategories[cat].sms,
        };
      }
    }
  }

  const nextQuiet = body.quietHours
    ? { ...current.quietHours, ...body.quietHours }
    : current.quietHours;
  const saved = await NotificationPreference.findOneAndUpdate(
    { user: req.user.id },
    { $set: { categories: nextCategories, quietHours: nextQuiet } },
    { upsert: true, new: true }
  ).lean();

  await audit(
    req,
    'NOTIFICATION_PREFERENCES_UPDATED',
    'NotificationPreference',
    null,
    { categories: Object.keys(nextCategories) },
    String(saved._id)
  );
  return getUserNotificationPreferences(req.user.id);
}

export async function resolveDeliveryChannelsForUser(userId, category, isCritical = false) {
  if (isCritical) {
    return { inApp: true, email: true, sms: true, overriddenByCritical: true };
  }
  const prefs = await getUserNotificationPreferences(userId);
  const catPref = prefs.categories?.[category] || { inApp: true, email: true, sms: false };
  return {
    inApp: catPref.inApp !== false,
    email: catPref.email !== false,
    sms: Boolean(catPref.sms),
    overriddenByCritical: false,
  };
}

async function isDeduplicatedOrRateLimited({
  userId,
  dedupeKey = '',
  dedupeWindowMinutes = 30,
  eventType = '',
  rateLimitMaxPer15Min = 15,
  isCritical = false,
}) {
  const now = new Date();
  if (dedupeKey && dedupeWindowMinutes > 0) {
    const windowStart = new Date(now.getTime() - dedupeWindowMinutes * 60_000);
    const dupe = await Notification.exists({
      user: userId,
      dedupeKey,
      createdAt: { $gte: windowStart },
    });
    if (dupe) return { skip: true, reason: 'deduplicated' };
  }

  if (!isCritical && eventType && rateLimitMaxPer15Min > 0) {
    const burstStart = new Date(now.getTime() - 15 * 60_000);
    const burstCount = await Notification.countDocuments({
      user: userId,
      eventType,
      createdAt: { $gte: burstStart },
    });
    if (burstCount >= rateLimitMaxPer15Min) {
      return { skip: true, reason: 'rate_limited' };
    }
  }

  return { skip: false };
}

export async function dispatchNotification({
  userIds = [],
  branchId = null,
  category = 'System',
  eventType = '',
  priority = 'Normal',
  isCritical = false,
  title,
  body,
  link = '',
  dedupeKey = '',
  dedupeWindowMinutes = 30,
  rateLimitMaxPer15Min = 15,
  templateKey = null,
  templateVariables = {},
  enableEmailChannel = false,
  meta = {},
  announcementId = null,
}) {
  const uniqueIds = [...new Set(userIds.filter(Boolean).map(String))];
  if (uniqueIds.length === 0) return { createdCount: 0, skippedCount: 0 };

  const users = await User.find({
    _id: { $in: uniqueIds },
    status: 'Active',
    isDeleted: { $ne: true },
  })
    .select('_id email phone firstName lastName')
    .lean();

  let createdCount = 0;
  let skippedCount = 0;
  const createdDocs = [];

  for (const user of users) {
    const guard = await isDeduplicatedOrRateLimited({
      userId: user._id,
      dedupeKey,
      dedupeWindowMinutes,
      eventType,
      rateLimitMaxPer15Min,
      isCritical,
    });
    if (guard.skip) {
      skippedCount += 1;
      continue;
    }

    const channels = await resolveDeliveryChannelsForUser(user._id, category, isCritical);

    if (channels.inApp) {
      const doc = await Notification.create({
        user: user._id,
        branch: branchId || null,
        channel: 'InApp',
        category,
        eventType,
        priority: isCritical ? 'Critical' : priority,
        isCritical: Boolean(isCritical),
        dedupeKey,
        title,
        body,
        type: category,
        link: link || ROLE_LINKS[category] || '',
        meta,
        announcementId,
      });
      const plain = doc.toObject();
      createdDocs.push(plain);
      createdCount += 1;

      emitSocketToUser(user._id, 'notification:new', {
        notification: plain,
      });
    } else {
      skippedCount += 1;
    }

    if (enableEmailChannel && channels.email && user.email) {
      try {
        if (templateKey) {
          const rendered = await renderTemplatePayload({
            key: templateKey,
            branchId,
            variables: {
              ...templateVariables,
              guestName: `${user.firstName} ${user.lastName}`.trim(),
            },
          });
          await sendMail({
            to: user.email,
            subject: rendered.subject,
            html: rendered.html,
            text: rendered.text,
          });
        } else {
          await sendMail({
            to: user.email,
            subject: title,
            text: body,
            html: `<p>${body}</p>`,
          });
        }
      } catch (err) {
        logger.warn('Notification email delivery failed', {
          userId: String(user._id),
          eventType,
          error: err?.message,
        });
      }
    }

    if (channels.sms && user.phone) {
      await dispatchMessagingChannel('SMS', {
        to: user.phone,
        body: `${title}: ${body}`,
        meta: { eventType, userId: String(user._id) },
      }).catch(() => {});
    }
  }

  return { createdCount, skippedCount, notifications: createdDocs };
}

export async function dispatchEventNotifications(eventName, payload = {}) {
  const rule = NOTIFICATION_RULES[eventName];
  if (!rule) return { createdCount: 0, skippedCount: 0 };

  const branchId = payload.branchId || null;
  const built = rule.build(payload || {});
  const assignedUserIds =
    rule.assignedUserField && payload[rule.assignedUserField]
      ? [payload[rule.assignedUserField]]
      : [];

  const staffUsers = await resolveAudienceUsers({
    branchId,
    staffRoles: rule.staffRoles || [],
    assignedUserIds,
    includeStaff: true,
    includeGuest: false,
  });

  const staffResult = await dispatchNotification({
    userIds: staffUsers.map((u) => u._id),
    branchId,
    category: rule.category,
    eventType: eventName,
    priority: rule.priority || 'Normal',
    isCritical: Boolean(rule.isCritical),
    title: built.title,
    body: built.body,
    link: built.link || ROLE_LINKS[rule.category] || '',
    dedupeKey: built.dedupeKey || '',
    dedupeWindowMinutes: rule.dedupeWindowMinutes ?? 30,
    enableEmailChannel: Boolean(rule.isCritical && rule.templateKey),
    templateKey: rule.templateKey || null,
    templateVariables: { ...(payload || {}), ...(built.templateVariables || {}) },
    meta: {
      eventName,
      bookingId: payload.bookingId,
      ticketId: payload.ticketId,
      requestId: payload.requestId,
    },
  });

  let guestResult = { createdCount: 0, skippedCount: 0 };
  if (rule.guestChannelEnabled && payload.guestId) {
    const guestUsers = await resolveAudienceUsers({
      branchId,
      guestId: payload.guestId,
      includeStaff: false,
      includeGuest: true,
    });
    if (guestUsers.length > 0) {
      guestResult = await dispatchNotification({
        userIds: guestUsers.map((u) => u._id),
        branchId,
        category: rule.category,
        eventType: eventName,
        priority: rule.priority || 'Normal',
        isCritical: Boolean(rule.isCritical),
        title: built.guestTitle || built.title,
        body: built.guestBody || built.body,
        link: built.guestLink || '/portal/stays',
        dedupeKey: `guest:${built.dedupeKey || eventName}`,
        dedupeWindowMinutes: rule.dedupeWindowMinutes ?? 30,
        enableEmailChannel: false,
        meta: { eventName, bookingId: payload.bookingId },
      });
    }
  }

  return {
    createdCount: staffResult.createdCount + guestResult.createdCount,
    skippedCount: staffResult.skippedCount + guestResult.skippedCount,
  };
}

export async function listNotifications(req, query = {}) {
  const filter = { user: req.user.id };
  if (query.category) filter.category = query.category;
  if (query.priority) filter.priority = query.priority;
  if (query.channel) filter.channel = query.channel;
  if (query.isRead === 'true') filter.isRead = true;
  if (query.isRead === 'false') filter.isRead = false;
  if (query.search) {
    const rx = new RegExp(String(query.search).trim(), 'i');
    filter.$or = [{ title: rx }, { body: rx }];
  }

  const page = Math.max(1, Number(query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));

  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter)
      .sort({ isRead: 1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('branch', 'name code')
      .lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ user: req.user.id, isRead: false }),
  ]);

  return {
    items,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    unreadCount,
  };
}

export async function getUnreadCount(req) {
  const unreadCount = await Notification.countDocuments({
    user: req.user.id,
    isRead: false,
  });
  return { unreadCount };
}

export async function markNotificationRead(req, id) {
  const doc = await Notification.findById(id);
  if (!doc) throw new NotFoundError('Notification not found');
  if (String(doc.user) !== String(req.user.id)) {
    throw new ForbiddenError('Cannot modify another user notification');
  }
  if (!doc.isRead) {
    doc.isRead = true;
    doc.readAt = new Date();
    await doc.save();
  }
  const { unreadCount } = await getUnreadCount(req);
  emitSocketToUser(req.user.id, 'notification:unread_count', { unreadCount });
  return { notification: doc.toObject(), unreadCount };
}

export async function markAllNotificationsRead(req, query = {}) {
  const filter = { user: req.user.id, isRead: false };
  if (query.category) filter.category = query.category;
  const now = new Date();
  const res = await Notification.updateMany(filter, { $set: { isRead: true, readAt: now } });
  const { unreadCount } = await getUnreadCount(req);
  emitSocketToUser(req.user.id, 'notification:unread_count', { unreadCount });
  return { modifiedCount: res.modifiedCount || 0, unreadCount };
}

export async function deleteNotification(req, id) {
  const doc = await Notification.findById(id);
  if (!doc) throw new NotFoundError('Notification not found');
  if (String(doc.user) !== String(req.user.id)) {
    throw new ForbiddenError('Cannot delete another user notification');
  }
  await Notification.findByIdAndDelete(id);
  await audit(req, 'notification.delete', 'Notification', { title: doc.title }, null, String(id));
  const { unreadCount } = await getUnreadCount(req);
  emitSocketToUser(req.user.id, 'notification:unread_count', { unreadCount });
  return { deletedId: String(id), unreadCount };
}

export async function listActiveAnnouncementsForUser(req, query = {}) {
  const now = new Date();
  const isGuest = req.user.roleName === 'Guest';
  const branchId = isGuest
    ? query.branchId || null
    : req.user.roleName === 'Super Admin'
      ? query.branchId || req.branchId || null
      : resolveBranchForRequest(req, query.branchId);

  const audienceFilter = isGuest
    ? { audience: { $in: ['Guests', 'All'] } }
    : { audience: { $in: ['AllStaff', 'BranchStaff', 'All'] } };

  const filter = {
    isActive: true,
    startsAt: { $lte: now },
    $or: [{ endsAt: null }, { endsAt: { $gt: now } }],
    ...audienceFilter,
  };

  const docs = await Announcement.find(filter)
    .populate('branch', 'name code')
    .populate('createdBy', 'firstName lastName')
    .sort({ isPinned: -1, createdAt: -1 })
    .lean();

  const roleSlug = req.user.roleSlug || '';
  const visible = docs.filter((a) => {
    if (a.branch && branchId && String(a.branch._id || a.branch) !== String(branchId)) {
      return false;
    }
    if (
      a.branch &&
      !branchId &&
      req.user.roleName !== 'Super Admin' &&
      !(req.user.branches || []).includes(String(a.branch._id || a.branch))
    ) {
      return false;
    }
    if (
      Array.isArray(a.targetRoles) &&
      a.targetRoles.length > 0 &&
      !a.targetRoles.includes(roleSlug)
    ) {
      return false;
    }
    return true;
  });

  return { items: visible };
}

export async function listAllAnnouncements(req, query = {}) {
  const branchId =
    req.user.roleName === 'Super Admin'
      ? query.branchId || req.branchId || null
      : resolveBranchForRequest(req, query.branchId);

  const filter = branchId ? { $or: [{ branch: branchId }, { branch: null }] } : {};
  const items = await Announcement.find(filter)
    .populate('branch', 'name code')
    .populate('createdBy', 'firstName lastName')
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  return { items };
}

export async function createAnnouncement(req, body = {}) {
  let targetBranch = null;
  if (body.branchId) {
    targetBranch = resolveBranchForRequest(req, body.branchId);
    const exists = await Branch.exists({ _id: targetBranch, isDeleted: false });
    if (!exists) throw new NotFoundError('Branch not found');
  } else if (req.user.roleName !== 'Super Admin') {
    targetBranch = resolveBranchForRequest(req, null);
    if (!targetBranch) throw new BadRequestError('Branch is required for announcement');
  }

  const startsAt = body.startsAt ? new Date(body.startsAt) : new Date();
  const endsAt = body.endsAt ? new Date(body.endsAt) : null;
  if (endsAt && endsAt <= startsAt) {
    throw new BadRequestError('Announcement expiry must be after start time');
  }

  const doc = await Announcement.create({
    branch: targetBranch,
    title: body.title,
    message: body.message,
    audience: body.audience || 'AllStaff',
    targetRoles: Array.isArray(body.targetRoles) ? body.targetRoles : [],
    severity: body.severity || 'Info',
    showBanner: body.showBanner !== false,
    isPinned: Boolean(body.isPinned),
    isActive: body.isActive !== false,
    startsAt,
    endsAt,
    createdBy: req.user.id,
  });

  const recipientQuery = { status: 'Active', isDeleted: { $ne: true } };
  if (Array.isArray(doc.targetRoles) && doc.targetRoles.length > 0) {
    const roles = await Role.find({ slug: { $in: doc.targetRoles } })
      .select('_id')
      .lean();
    recipientQuery.role = { $in: roles.map((r) => r._id) };
  } else if (doc.audience === 'Guests') {
    const guestRole = await Role.findOne({ slug: 'guest' }).select('_id').lean();
    if (guestRole) recipientQuery.role = guestRole._id;
  } else if (doc.audience !== 'All') {
    const guestRole = await Role.findOne({ slug: 'guest' }).select('_id').lean();
    if (guestRole) recipientQuery.role = { $ne: guestRole._id };
  }
  if (targetBranch && doc.audience !== 'Guests') {
    recipientQuery.$or = [{ branches: targetBranch }, { branches: { $size: 0 } }];
  }

  const recipients = await User.find(recipientQuery).select('_id').lean();
  const link = doc.audience === 'Guests' ? '/portal' : '/console/dashboard';

  await dispatchNotification({
    userIds: recipients.map((r) => r._id),
    branchId: targetBranch,
    category: 'System',
    eventType: 'announcement.published',
    priority:
      doc.severity === 'Critical' ? 'Critical' : doc.severity === 'Warning' ? 'High' : 'Normal',
    isCritical: doc.severity === 'Critical',
    title: doc.title,
    body: doc.message,
    link,
    dedupeKey: `announcement:${doc._id}`,
    announcementId: doc._id,
    meta: { announcementId: String(doc._id), severity: doc.severity },
  });

  const populated = await Announcement.findById(doc._id)
    .populate('branch', 'name code')
    .populate('createdBy', 'firstName lastName')
    .lean();

  emitSocketToBranchAndRoles(targetBranch, 'announcement:created', populated);

  await audit(
    req,
    'ANNOUNCEMENT_CREATED',
    'Announcement',
    null,
    { title: doc.title, audience: doc.audience, severity: doc.severity },
    String(doc._id)
  );

  return populated;
}

export async function updateAnnouncement(req, id, body = {}) {
  const doc = await Announcement.findById(id);
  if (!doc) throw new NotFoundError('Announcement not found');
  if (doc.branch) resolveBranchForRequest(req, doc.branch);
  else if (req.user.roleName !== 'Super Admin') {
    throw new ForbiddenError('Only Super Admin can update global announcements');
  }

  for (const field of [
    'title',
    'message',
    'audience',
    'targetRoles',
    'severity',
    'showBanner',
    'isPinned',
    'isActive',
  ]) {
    if (body[field] !== undefined) doc[field] = body[field];
  }
  if (body.startsAt) doc.startsAt = new Date(body.startsAt);
  if (body.endsAt !== undefined) doc.endsAt = body.endsAt ? new Date(body.endsAt) : null;

  await doc.save();
  emitSocketToBranchAndRoles(doc.branch, 'announcement:updated', { id: String(doc._id) });
  return Announcement.findById(doc._id)
    .populate('branch', 'name code')
    .populate('createdBy', 'firstName lastName')
    .lean();
}

export async function deleteAnnouncement(req, id) {
  const doc = await Announcement.findById(id);
  if (!doc) throw new NotFoundError('Announcement not found');
  if (doc.branch) resolveBranchForRequest(req, doc.branch);
  else if (req.user.roleName !== 'Super Admin') {
    throw new ForbiddenError('Only Super Admin can delete global announcements');
  }
  await Announcement.findByIdAndDelete(id);
  await audit(req, 'announcement.delete', 'Announcement', { title: doc.title }, null, String(id));
  emitSocketToBranchAndRoles(doc.branch, 'announcement:deleted', { id: String(id) });
  return { deletedId: String(id) };
}
