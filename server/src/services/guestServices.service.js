import {
  Booking,
  Branch,
  Charge,
  Folio,
  ServiceCatalogItem,
  ServiceRequest,
  WakeUpCall,
} from '../models/index.js';
import { DOMAIN_EVENTS, emitDomainEvent } from '../events/domainEvents.js';
import { emitToBranch } from '../sockets/index.js';
import { audit } from '../utils/audit.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../utils/errors.js';
import { nextSequence } from './sequence.service.js';
import { resolveBranchForRequest } from './roomType.service.js';
import { postFolioCharge } from './billing.service.js';

const CATEGORY_DEFAULT_DEPARTMENT = {
  RoomService: 'Kitchen',
  InRoomDining: 'Kitchen',
  TableReservation: 'Kitchen',
  Laundry: 'Laundry',
  Spa: 'Spa',
  Transport: 'Transport',
  Amenities: 'FrontDesk',
  WakeUpCall: 'FrontDesk',
  Concierge: 'FrontDesk',
};

const CATEGORY_TO_BILLING = {
  RoomService: 'RoomService',
  InRoomDining: 'FoodBeverage',
  TableReservation: 'FoodBeverage',
  Laundry: 'Laundry',
  Spa: 'Spa',
  Transport: 'Transport',
  Amenities: 'Other',
  WakeUpCall: 'Other',
  Concierge: 'Other',
};

const ALLOWED_REQUEST_TRANSITIONS = {
  Requested: ['Accepted', 'In Progress', 'Delivered', 'Cancelled'],
  Pending: ['Accepted', 'In Progress', 'Delivered', 'Cancelled'],
  Accepted: ['In Progress', 'Preparing', 'Delivered', 'Cancelled'],
  Preparing: ['In Progress', 'Delivered', 'Cancelled'],
  'In Progress': ['Delivered', 'Cancelled'],
  Delivered: [],
  Cancelled: [],
};

function resolveServicesBranch(req, explicitBranch = null) {
  const id = resolveBranchForRequest(req, explicitBranch);
  if (!id) throw new BadRequestError('Branch is required');
  return id;
}

function getBranchLocalTimeParts(date, timeZone = 'UTC') {
  const d = new Date(date);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(d);

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const weekdayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const rawHour = map.hour === '24' ? '00' : String(map.hour).padStart(2, '0');
  const hhmm = `${rawHour}:${String(map.minute).padStart(2, '0')}`;
  return {
    dayOfWeek: weekdayMap[map.weekday] ?? d.getUTCDay(),
    hhmm,
  };
}

export function isCatalogItemAvailableAt(item, targetDate = new Date(), timeZone = 'UTC') {
  if (!item?.isAvailable || item?.isActive === false) return false;
  const avail = item.availability || {};
  if (avail.alwaysAvailable !== false) return true;

  const { dayOfWeek, hhmm } = getBranchLocalTimeParts(targetDate, timeZone);
  if (Array.isArray(avail.daysOfWeek) && avail.daysOfWeek.length > 0) {
    if (!avail.daysOfWeek.includes(dayOfWeek)) return false;
  }

  const start = avail.startTime || '00:00';
  const end = avail.endTime || '23:59';
  if (start <= end) {
    return hhmm >= start && hhmm <= end;
  }
  return hhmm >= start || hhmm <= end;
}

async function populateRequest(idOrDoc) {
  const id = idOrDoc?._id || idOrDoc;
  return ServiceRequest.findById(id)
    .populate('booking', 'reference status checkIn checkOut')
    .populate('room', 'roomNumber floor')
    .populate('guest', 'firstName lastName email vipTier')
    .populate('assignedTo', 'firstName lastName email')
    .populate('acceptedBy', 'firstName lastName')
    .populate('deliveredBy', 'firstName lastName')
    .populate('folio', 'folioNumber chargesTotalMinor balanceMinor status')
    .lean();
}

function emitRequestRealtime(branchId, event, doc) {
  const bId = String(branchId);
  emitToBranch(bId, 'services:request', {
    event,
    branchId: bId,
    requestId: String(doc._id),
    requestNumber: doc.requestNumber,
    department: doc.department,
    category: doc.category,
    status: doc.status,
    roomNumber: doc.room?.roomNumber || '',
    totalMinor: doc.totalMinor,
    timestamp: new Date().toISOString(),
  });
}

export async function listCatalogItems({
  req = null,
  branchId = null,
  query = {},
  publicOnly = false,
}) {
  const resolvedBranchId =
    branchId ||
    (req?.user?.branches?.length ? resolveServicesBranch(req, query.branchId) : query.branchId);
  if (!resolvedBranchId) throw new BadRequestError('Branch is required');

  const filter = { branch: resolvedBranchId };
  if (publicOnly || req?.user?.roleName === 'Guest') {
    filter.isActive = true;
    filter.isAvailable = true;
  } else if (query.activeOnly === 'true') {
    filter.isActive = true;
  }

  if (query.category) filter.category = query.category;
  if (query.department) filter.department = query.department;
  if (query.dietary) filter.dietaryTags = query.dietary;
  if (query.search) {
    const rx = new RegExp(String(query.search).trim(), 'i');
    filter.$or = [{ name: rx }, { description: rx }];
  }

  const branch = await Branch.findById(resolvedBranchId).select('timezone').lean();
  const tz = branch?.timezone || 'UTC';
  const now = new Date();

  const items = await ServiceCatalogItem.find(filter)
    .sort({ sortOrder: 1, category: 1, name: 1 })
    .lean();

  return items.map((item) => ({
    ...item,
    availableNow: isCatalogItemAvailableAt(item, now, tz),
  }));
}

export async function createCatalogItem({ req, body, file = null }) {
  const branchId = resolveServicesBranch(req, body.branchId);
  const count = await ServiceCatalogItem.countDocuments({ branch: branchId });
  const taxTreatment = body.taxTreatment || (body.taxable === false ? 'TaxExempt' : 'Taxable');
  const department = body.department || CATEGORY_DEFAULT_DEPARTMENT[body.category] || 'FrontDesk';

  const doc = await ServiceCatalogItem.create({
    branch: branchId,
    name: body.name,
    category: body.category,
    department,
    description: body.description || '',
    priceMinor: Number(body.priceMinor || 0),
    taxable: taxTreatment !== 'TaxExempt',
    taxTreatment,
    prepMinutes: Number(body.prepMinutes ?? 25),
    imageUrl: file ? `/uploads/${file.filename}` : body.imageUrl || '',
    dietaryTags: body.dietaryTags || [],
    availability: {
      alwaysAvailable: body.availability?.alwaysAvailable ?? true,
      startTime: body.availability?.startTime || '00:00',
      endTime: body.availability?.endTime || '23:59',
      daysOfWeek: body.availability?.daysOfWeek || [],
    },
    sortOrder: body.sortOrder ?? count,
    isAvailable: body.isAvailable !== false,
    isActive: body.isActive !== false,
  });

  await audit(
    req,
    'SERVICE_CATALOG_CREATED',
    'ServiceCatalogItem',
    null,
    { name: doc.name, category: doc.category, priceMinor: doc.priceMinor },
    String(doc._id)
  );
  return doc.toObject();
}

export async function updateCatalogItem({ req, itemId, body, file = null }) {
  const item = await ServiceCatalogItem.findById(itemId);
  if (!item) throw new NotFoundError('Catalog item not found');
  resolveServicesBranch(req, item.branch);

  const before = { name: item.name, priceMinor: item.priceMinor, isAvailable: item.isAvailable };
  if (body.name !== undefined) item.name = body.name;
  if (body.category !== undefined) {
    item.category = body.category;
    if (!body.department) {
      item.department = CATEGORY_DEFAULT_DEPARTMENT[body.category] || item.department;
    }
  }
  if (body.department !== undefined) item.department = body.department;
  if (body.description !== undefined) item.description = body.description;
  if (body.priceMinor !== undefined) item.priceMinor = Number(body.priceMinor);
  if (body.taxTreatment !== undefined) {
    item.taxTreatment = body.taxTreatment;
    item.taxable = body.taxTreatment !== 'TaxExempt';
  }
  if (body.prepMinutes !== undefined) item.prepMinutes = Number(body.prepMinutes);
  if (file) item.imageUrl = `/uploads/${file.filename}`;
  else if (body.imageUrl !== undefined) item.imageUrl = body.imageUrl;
  if (body.dietaryTags !== undefined) item.dietaryTags = body.dietaryTags;
  if (body.availability !== undefined)
    item.availability = { ...item.availability, ...body.availability };
  if (body.sortOrder !== undefined) item.sortOrder = Number(body.sortOrder);
  if (body.isAvailable !== undefined) item.isAvailable = Boolean(body.isAvailable);
  if (body.isActive !== undefined) {
    item.isActive = Boolean(body.isActive);
    item.isAvailable = Boolean(body.isActive);
  }

  await item.save();
  await audit(
    req,
    'SERVICE_CATALOG_UPDATED',
    'ServiceCatalogItem',
    before,
    { name: item.name, priceMinor: item.priceMinor, isAvailable: item.isAvailable },
    String(item._id)
  );
  return item.toObject();
}

export async function reorderCatalogItems({ req, branchId = null, orderedIds = [] }) {
  const resolved = resolveServicesBranch(req, branchId);
  await Promise.all(
    orderedIds.map((id, idx) =>
      ServiceCatalogItem.updateOne({ _id: id, branch: resolved }, { $set: { sortOrder: idx } })
    )
  );
  return listCatalogItems({ req, branchId: resolved });
}

export async function postDeliveredServiceToFolio(requestId, actorId = null) {
  const reqDoc = await ServiceRequest.findById(requestId);
  if (!reqDoc) throw new NotFoundError('Service request not found');
  if (!reqDoc.isChargeable || reqDoc.totalMinor <= 0) {
    return { posted: false, charges: [] };
  }

  let folio = reqDoc.folio
    ? await Folio.findById(reqDoc.folio)
    : await Folio.findOne({ booking: reqDoc.booking });

  if (!folio) {
    const booking = await Booking.findById(reqDoc.booking).lean();
    if (!booking) throw new NotFoundError('Booking not found for folio');
    const folioNumber = await nextSequence('FOL');
    folio = await Folio.create({
      folioNumber,
      branch: booking.branch,
      booking: booking._id,
      guest: booking.guest,
      currency: booking.priceSnapshot?.currency || 'USD',
      chargesTotalMinor: 0,
      paymentsTotalMinor: 0,
      balanceMinor: 0,
    });
  }

  const groups = new Map();
  for (const item of reqDoc.items || []) {
    if (Number(item.lineTotalMinor || 0) <= 0) continue;
    const billingCat = item.billingCategory || CATEGORY_TO_BILLING[reqDoc.category] || 'Other';
    const taxTreat = item.taxTreatment || 'Taxable';
    const key = `${billingCat}:${taxTreat}`;
    if (!groups.has(key)) {
      groups.set(key, {
        billingCategory: billingCat,
        taxTreatment: taxTreat,
        items: [],
        amountMinor: 0,
      });
    }
    const g = groups.get(key);
    g.items.push(`${item.name} x${item.quantity}`);
    g.amountMinor += Number(item.lineTotalMinor || 0);
  }

  if (groups.size === 0) return { posted: false, charges: [] };

  const actorReq = {
    user: {
      id: actorId ? String(actorId) : reqDoc.deliveredBy ? String(reqDoc.deliveredBy) : null,
      roleName: 'Super Admin',
      branches: [String(reqDoc.branch)],
      permissions: ['billing.write', 'billing.override'],
    },
    branchId: String(reqDoc.branch),
    headers: {},
    ip: '',
  };

  const postedCharges = [];
  for (const group of groups.values()) {
    const sourceRef = `${reqDoc._id}:${group.billingCategory}:${group.taxTreatment}`;
    const existing = await Charge.findOne({
      sourceType: 'service_request',
      sourceRef,
    }).lean();
    if (existing) {
      postedCharges.push(existing);
      continue;
    }

    try {
      const res = await postFolioCharge(actorReq, folio._id, {
        category: group.billingCategory,
        description: `${reqDoc.requestNumber}: ${group.items.join(', ')}`,
        quantity: 1,
        unitPriceMinor: group.amountMinor,
        applyBranchTaxes: group.taxTreatment !== 'TaxExempt',
        sourceType: 'service_request',
        sourceRef,
        overrideClosedDay: false,
      });
      postedCharges.push(res.charge);
    } catch (err) {
      if (err?.code === 11000) {
        const dupe = await Charge.findOne({ sourceType: 'service_request', sourceRef }).lean();
        if (dupe) postedCharges.push(dupe);
      } else {
        throw err;
      }
    }
  }

  const chargeIds = [...new Set(postedCharges.map((c) => c._id))];
  await ServiceRequest.findByIdAndUpdate(reqDoc._id, {
    $set: {
      folio: folio._id,
      chargePosted: postedCharges.length > 0,
    },
    $addToSet: { folioChargeIds: { $each: chargeIds } },
  });

  return { posted: true, folioId: String(folio._id), charges: postedCharges };
}

export async function createServiceRequest({ req, body }) {
  const isGuest = req.user?.roleName === 'Guest';
  let booking = null;

  if (body.bookingId) {
    booking = await Booking.findById(body.bookingId).populate('guest').lean();
  } else if (body.roomId && !isGuest) {
    booking = await Booking.findOne({
      status: 'Checked-in',
      'lines.assignedRooms': body.roomId,
    })
      .populate('guest')
      .lean();
  } else if (isGuest) {
    booking = await Booking.findOne({
      guest: req.user.guestProfile,
      status: { $in: ['Checked-in', 'Confirmed'] },
    })
      .sort({ status: 1, checkIn: 1 })
      .populate('guest')
      .lean();
  }

  if (!booking) {
    throw new NotFoundError(
      'No eligible reservation or active room stay found for this service request'
    );
  }

  if (isGuest) {
    if (String(booking.guest?._id || booking.guest) !== String(req.user.guestProfile)) {
      throw new ForbiddenError('Guests may only submit service requests for their own stay');
    }
  } else {
    resolveServicesBranch(req, booking.branch);
  }

  const branch = await Branch.findById(booking.branch).select('timezone').lean();
  const tz = branch?.timezone || 'UTC';
  const targetTime = body.preferredTime ? new Date(body.preferredTime) : new Date();

  const resolvedItems = [];
  let totalMinor = 0;
  let primaryCategory = body.category || 'RoomService';
  let primaryDept = body.department || CATEGORY_DEFAULT_DEPARTMENT[primaryCategory] || 'FrontDesk';
  let maxPrepMinutes = 30;

  if (Array.isArray(body.items) && body.items.length > 0) {
    const catalogIds = body.items.map((i) => i.catalogItemId).filter(Boolean);
    const catalogDocs = await ServiceCatalogItem.find({
      _id: { $in: catalogIds },
      branch: booking.branch,
    }).lean();
    const catMap = new Map(catalogDocs.map((c) => [String(c._id), c]));

    for (const reqItem of body.items) {
      const catDoc = reqItem.catalogItemId ? catMap.get(String(reqItem.catalogItemId)) : null;
      if (reqItem.catalogItemId && !catDoc) {
        throw new NotFoundError('Catalog item not found in branch');
      }
      if (catDoc && !isCatalogItemAvailableAt(catDoc, targetTime, tz)) {
        const start = catDoc.availability?.startTime || '00:00';
        const end = catDoc.availability?.endTime || '23:59';
        throw new ConflictError(
          `"${catDoc.name}" is outside its service availability hours (${start}–${end})`
        );
      }

      const qty = Math.max(1, Number(reqItem.quantity || 1));
      const unitPriceMinor = catDoc
        ? Number(catDoc.priceMinor)
        : Number(reqItem.unitPriceMinor || 0);
      const lineTotalMinor = unitPriceMinor * qty;
      const itemCat = catDoc?.category || primaryCategory;

      resolvedItems.push({
        catalogItem: catDoc?._id || null,
        name: catDoc?.name || reqItem.name || 'Custom Service Request',
        quantity: qty,
        unitPriceMinor,
        lineTotalMinor,
        taxTreatment: catDoc?.taxTreatment || 'Taxable',
        billingCategory: CATEGORY_TO_BILLING[itemCat] || 'Other',
      });

      totalMinor += lineTotalMinor;
      if (catDoc) {
        primaryCategory = catDoc.category;
        primaryDept =
          catDoc.department || CATEGORY_DEFAULT_DEPARTMENT[catDoc.category] || 'FrontDesk';
        maxPrepMinutes = Math.max(maxPrepMinutes, Number(catDoc.prepMinutes || 25));
      }
    }
  } else {
    resolvedItems.push({
      catalogItem: null,
      name: body.summary || `${primaryCategory} Request`,
      quantity: 1,
      unitPriceMinor: 0,
      lineTotalMinor: 0,
      taxTreatment: 'TaxExempt',
      billingCategory: CATEGORY_TO_BILLING[primaryCategory] || 'Other',
    });
  }

  const isChargeable = totalMinor > 0;
  if (isChargeable && booking.status !== 'Checked-in') {
    throw new ConflictError(
      'Chargeable guest services and room service require the guest to be Checked-in (in-house)'
    );
  }

  if (body.transportDetails && primaryCategory === 'Transport') {
    primaryDept = 'Transport';
  }

  const assignedRooms = booking.lines?.flatMap((l) => l.assignedRooms || []) || [];
  const roomId = body.roomId || assignedRooms[0] || null;

  const folio = await Folio.findOne({ booking: booking._id }).select('_id').lean();
  const requestNumber = await nextSequence('SRV');
  const now = new Date();
  const slaDueAt = new Date(
    (body.preferredTime ? new Date(body.preferredTime).getTime() : now.getTime()) +
      maxPrepMinutes * 60_000
  );

  const doc = await ServiceRequest.create({
    requestNumber,
    branch: booking.branch,
    booking: booking._id,
    folio: folio?._id || null,
    room: roomId,
    guest: booking.guest?._id || booking.guest,
    category: primaryCategory,
    department: body.department || primaryDept,
    isChargeable,
    items: resolvedItems,
    totalMinor,
    preferredTime: body.preferredTime ? new Date(body.preferredTime) : null,
    slaDueAt,
    status: 'Requested',
    notes: body.notes || '',
    occasionTag: body.occasionTag || '',
    transportDetails:
      primaryCategory === 'Transport' || body.transportDetails
        ? {
            pickupTime: body.transportDetails?.pickupTime
              ? new Date(body.transportDetails.pickupTime)
              : body.preferredTime
                ? new Date(body.preferredTime)
                : null,
            flightNumber: body.transportDetails?.flightNumber || '',
            vehicleType: body.transportDetails?.vehicleType || '',
            pickupLocation: body.transportDetails?.pickupLocation || '',
            dropoffLocation: body.transportDetails?.dropoffLocation || '',
            driverName: body.transportDetails?.driverName || '',
            driverPhone: body.transportDetails?.driverPhone || '',
            transportStatus: body.transportDetails?.driverName ? 'DriverAssigned' : 'Requested',
          }
        : undefined,
    statusHistory: [
      {
        fromStatus: '',
        toStatus: 'Requested',
        changedBy: req.user.id,
        reason: isGuest ? 'Ordered by guest' : 'Created by staff',
        changedAt: now,
      },
    ],
    createdBy: req.user.id,
  });

  const pop = await populateRequest(doc._id);
  await audit(
    req,
    'SERVICE_REQUEST_CREATED',
    'ServiceRequest',
    null,
    { requestNumber, department: doc.department, totalMinor: doc.totalMinor },
    String(doc._id)
  );
  emitRequestRealtime(booking.branch, 'request:created', pop);
  await emitDomainEvent(DOMAIN_EVENTS.SERVICE_REQUEST_CREATED, {
    branchId: String(booking.branch),
    requestId: String(doc._id),
    requestNumber,
    guestId: String(doc.guest),
    department: doc.department,
    summary: resolvedItems.map((i) => `${i.name} x${i.quantity}`).join(', '),
  });

  return pop;
}

export async function listServiceRequests({ req, query = {} }) {
  const isGuest = req.user?.roleName === 'Guest';
  const filter = {};

  if (isGuest) {
    filter.guest = req.user.guestProfile;
  } else {
    const branchId = resolveServicesBranch(req, query.branchId);
    filter.branch = branchId;
  }

  if (query.department) filter.department = query.department;
  if (query.category) filter.category = query.category;
  if (query.bookingId) filter.booking = query.bookingId;
  if (query.roomId) filter.room = query.roomId;
  if (query.status) {
    const statuses = String(query.status)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    filter.status = statuses.length > 1 ? { $in: statuses } : statuses[0];
  }
  if (query.search) {
    const rx = new RegExp(String(query.search).trim(), 'i');
    filter.$or = [{ requestNumber: rx }, { notes: rx }, { 'items.name': rx }];
  }

  const page = Math.max(1, Number(query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(query.limit || 50)));

  const [items, total] = await Promise.all([
    ServiceRequest.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('booking', 'reference status')
      .populate('room', 'roomNumber floor')
      .populate('guest', 'firstName lastName vipTier')
      .populate('assignedTo', 'firstName lastName')
      .lean(),
    ServiceRequest.countDocuments(filter),
  ]);

  return {
    items,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function transitionServiceRequest({ req, requestId, toStatus, reason = '' }) {
  const reqDoc = await ServiceRequest.findById(requestId);
  if (!reqDoc) throw new NotFoundError('Service request not found');

  const isGuest = req.user?.roleName === 'Guest';
  if (isGuest) {
    if (String(reqDoc.guest) !== String(req.user.guestProfile)) {
      throw new ForbiddenError('Cannot modify another guest request');
    }
    if (toStatus !== 'Cancelled' || !['Requested', 'Pending'].includes(reqDoc.status)) {
      throw new ForbiddenError('Guests can only cancel requests before acceptance');
    }
  } else {
    resolveServicesBranch(req, reqDoc.branch);
  }

  const allowedNext = ALLOWED_REQUEST_TRANSITIONS[reqDoc.status] || [];
  if (!allowedNext.includes(toStatus)) {
    throw new ConflictError(
      `Illegal service status transition from "${reqDoc.status}" to "${toStatus}"`
    );
  }

  const fromStatus = reqDoc.status;
  const now = new Date();
  reqDoc.status = toStatus;

  if (toStatus === 'Accepted') {
    reqDoc.acceptedBy = req.user.id;
    reqDoc.acceptedAt = now;
    reqDoc.assignedTo = reqDoc.assignedTo || req.user.id;
  } else if (toStatus === 'In Progress' || toStatus === 'Preparing') {
    reqDoc.inProgressBy = req.user.id;
    reqDoc.inProgressAt = now;
    reqDoc.assignedTo = reqDoc.assignedTo || req.user.id;
  } else if (toStatus === 'Delivered') {
    reqDoc.deliveredBy = req.user.id;
    reqDoc.deliveredAt = now;
    if (reqDoc.category === 'Transport' && reqDoc.transportDetails) {
      reqDoc.transportDetails.transportStatus = 'Completed';
    }
  } else if (toStatus === 'Cancelled') {
    reqDoc.cancelledBy = req.user.id;
    reqDoc.cancelledAt = now;
    reqDoc.cancelReason = reason;
    if (reqDoc.category === 'Transport' && reqDoc.transportDetails) {
      reqDoc.transportDetails.transportStatus = 'Cancelled';
    }
  }

  reqDoc.statusHistory.push({
    fromStatus,
    toStatus,
    changedBy: req.user.id,
    reason,
    changedAt: now,
  });

  await reqDoc.save();

  if (toStatus === 'Delivered') {
    await emitDomainEvent(DOMAIN_EVENTS.SERVICE_DELIVERED, {
      branchId: String(reqDoc.branch),
      requestId: String(reqDoc._id),
      requestNumber: reqDoc.requestNumber,
      bookingId: String(reqDoc.booking),
      actorId: String(req.user.id),
    });
  }

  const pop = await populateRequest(reqDoc._id);
  await audit(
    req,
    'SERVICE_REQUEST_TRANSITION',
    'ServiceRequest',
    { status: fromStatus },
    { status: toStatus, reason },
    String(reqDoc._id)
  );
  emitRequestRealtime(reqDoc.branch, `request:${toStatus.toLowerCase().replace(/\s+/g, '_')}`, pop);
  return pop;
}

export async function updateTransportDispatch({ req, requestId, body }) {
  const reqDoc = await ServiceRequest.findById(requestId);
  if (!reqDoc) throw new NotFoundError('Service request not found');
  resolveServicesBranch(req, reqDoc.branch);

  reqDoc.transportDetails = {
    ...(reqDoc.transportDetails?.toObject?.() || reqDoc.transportDetails || {}),
    ...(body.driverName !== undefined ? { driverName: body.driverName } : {}),
    ...(body.driverPhone !== undefined ? { driverPhone: body.driverPhone } : {}),
    ...(body.vehicleType !== undefined ? { vehicleType: body.vehicleType } : {}),
    ...(body.flightNumber !== undefined ? { flightNumber: body.flightNumber } : {}),
    ...(body.pickupTime !== undefined ? { pickupTime: new Date(body.pickupTime) } : {}),
    ...(body.pickupLocation !== undefined ? { pickupLocation: body.pickupLocation } : {}),
    ...(body.dropoffLocation !== undefined ? { dropoffLocation: body.dropoffLocation } : {}),
    ...(body.transportStatus !== undefined
      ? { transportStatus: body.transportStatus }
      : body.driverName
        ? { transportStatus: 'DriverAssigned' }
        : {}),
  };

  if (body.transportStatus === 'EnRoute' && ['Requested', 'Accepted'].includes(reqDoc.status)) {
    reqDoc.status = 'In Progress';
    reqDoc.inProgressBy = req.user.id;
    reqDoc.inProgressAt = new Date();
  }

  await reqDoc.save();

  if (body.transportStatus === 'Completed' && reqDoc.status !== 'Delivered') {
    return transitionServiceRequest({
      req,
      requestId: reqDoc._id,
      toStatus: 'Delivered',
      reason: 'Transport ride completed',
    });
  }

  const pop = await populateRequest(reqDoc._id);
  emitRequestRealtime(reqDoc.branch, 'request:transport', pop);
  return pop;
}

export async function rateServiceRequest({ req, requestId, rating, comment = '' }) {
  const reqDoc = await ServiceRequest.findById(requestId);
  if (!reqDoc) throw new NotFoundError('Service request not found');

  if (req.user?.roleName === 'Guest') {
    if (String(reqDoc.guest) !== String(req.user.guestProfile)) {
      throw new ForbiddenError('Cannot rate another guest service request');
    }
  } else {
    resolveServicesBranch(req, reqDoc.branch);
  }

  if (reqDoc.status !== 'Delivered') {
    throw new ConflictError('Only delivered services can be rated');
  }

  reqDoc.serviceRating = {
    rating: Number(rating),
    comment,
    ratedBy: req.user.id,
    ratedAt: new Date(),
  };
  await reqDoc.save();

  await emitDomainEvent(DOMAIN_EVENTS.SERVICE_RATED, {
    branchId: String(reqDoc.branch),
    requestId: String(reqDoc._id),
    rating: Number(rating),
    category: reqDoc.category,
  });

  return populateRequest(reqDoc._id);
}

export async function scheduleWakeUpCall({ req, body }) {
  const isGuest = req.user?.roleName === 'Guest';
  let booking = body.bookingId
    ? await Booking.findById(body.bookingId).lean()
    : await Booking.findOne({
        status: 'Checked-in',
        'lines.assignedRooms': body.roomId,
      }).lean();

  if (!booking) throw new NotFoundError('Active booking not found for wake-up call');
  if (isGuest) {
    if (String(booking.guest) !== String(req.user.guestProfile)) {
      throw new ForbiddenError('Guests can only schedule wake-up calls for their own stay');
    }
  } else {
    resolveServicesBranch(req, booking.branch);
  }

  const assignedRooms = booking.lines?.flatMap((l) => l.assignedRooms || []) || [];
  const roomId = body.roomId || assignedRooms[0];
  if (!roomId) throw new ValidationError('roomId is required to schedule a wake-up call');

  const doc = await WakeUpCall.create({
    branch: booking.branch,
    booking: booking._id,
    room: roomId,
    guest: booking.guest,
    scheduledAt: new Date(body.scheduledAt),
    recurrence: body.recurrence || 'Once',
    recurrenceUntil: body.recurrenceUntil ? new Date(body.recurrenceUntil) : booking.checkOut,
    status: 'Scheduled',
    notes: body.notes || '',
    createdBy: req.user.id,
  });

  const pop = await WakeUpCall.findById(doc._id)
    .populate('room', 'roomNumber floor')
    .populate('guest', 'firstName lastName')
    .populate('booking', 'reference')
    .lean();

  emitToBranch(String(booking.branch), 'services:wakeup', { event: 'created', wakeUpCall: pop });
  return pop;
}

export async function listWakeUpCalls({ req, query = {} }) {
  const filter = {};
  if (req.user?.roleName === 'Guest') {
    filter.guest = req.user.guestProfile;
  } else {
    filter.branch = resolveServicesBranch(req, query.branchId);
  }
  if (query.status) filter.status = query.status;

  return WakeUpCall.find(filter)
    .populate('room', 'roomNumber floor')
    .populate('guest', 'firstName lastName')
    .populate('booking', 'reference checkOut')
    .populate('completedBy', 'firstName lastName')
    .sort({ scheduledAt: 1 })
    .lean();
}

export async function processDueWakeUpCalls({
  req = null,
  branchId = null,
  now = new Date(),
} = {}) {
  const filter = {
    status: 'Scheduled',
    scheduledAt: { $lte: now },
  };
  if (branchId) filter.branch = branchId;
  else if (req) filter.branch = resolveServicesBranch(req);

  const dueList = await WakeUpCall.find(filter)
    .populate('room', 'roomNumber')
    .populate('guest', 'firstName lastName');

  const surfacedIds = [];
  for (const call of dueList) {
    call.status = 'Due';
    call.dueNotifiedAt = now;
    await call.save();
    surfacedIds.push(String(call._id));

    emitToBranch(String(call.branch), 'services:wakeup-due', {
      branchId: String(call.branch),
      wakeUpId: String(call._id),
      roomNumber: call.room?.roomNumber || '',
      scheduledAt: call.scheduledAt,
    });

    await emitDomainEvent(DOMAIN_EVENTS.WAKEUP_CALL_DUE, {
      branchId: String(call.branch),
      wakeUpId: String(call._id),
      roomNumber: call.room?.roomNumber || '',
      guestName: call.guest ? `${call.guest.firstName} ${call.guest.lastName}`.trim() : 'Guest',
    });
  }

  return { surfacedCount: surfacedIds.length, surfacedIds };
}

export async function updateWakeUpCallStatus({ req, wakeUpId, status, notes = '' }) {
  const call = await WakeUpCall.findById(wakeUpId);
  if (!call) throw new NotFoundError('Wake-up call not found');
  resolveServicesBranch(req, call.branch);

  call.status = status;
  if (['Completed', 'Missed'].includes(status)) {
    call.completedAt = new Date();
    call.completedBy = req.user.id;
  }
  if (notes) call.notes = notes;
  await call.save();

  let nextScheduled = null;
  if (['Completed', 'Missed'].includes(status) && call.recurrence !== 'Once') {
    const nextDate = new Date(call.scheduledAt.getTime() + 86_400_000);
    if (call.recurrence === 'Weekdays') {
      while ([0, 6].includes(nextDate.getUTCDay())) {
        nextDate.setUTCDate(nextDate.getUTCDate() + 1);
      }
    }
    if (!call.recurrenceUntil || nextDate <= call.recurrenceUntil) {
      nextScheduled = await WakeUpCall.create({
        branch: call.branch,
        booking: call.booking,
        room: call.room,
        guest: call.guest,
        scheduledAt: nextDate,
        recurrence: call.recurrence,
        recurrenceUntil: call.recurrenceUntil,
        status: 'Scheduled',
        notes: call.notes,
        createdBy: call.createdBy,
      });
    }
  }

  emitToBranch(String(call.branch), 'services:wakeup', {
    event: 'updated',
    wakeUpId: String(call._id),
    status: call.status,
  });

  return {
    wakeUpCall: call.toObject(),
    nextRecurringCall: nextScheduled ? nextScheduled.toObject() : null,
  };
}

export async function generatePreArrivalOccasionRequests({
  req = null,
  branchId = null,
  now = new Date(),
} = {}) {
  const windowEnd = new Date(now.getTime() + 48 * 3_600_000);
  const filter = {
    status: 'Confirmed',
    isDeleted: false,
    checkIn: { $lte: windowEnd },
  };
  if (req) filter.branch = resolveServicesBranch(req, branchId);
  else if (branchId) filter.branch = branchId;

  const arrivals = await Booking.find(filter)
    .populate('guest', 'firstName lastName preferences')
    .lean();

  const created = [];
  for (const booking of arrivals) {
    const occasions = booking.guest?.preferences?.occasions || [];
    const reqText = String(booking.specialRequests || '').toLowerCase();
    const matched =
      occasions.find((o) => /birthday|anniversary/i.test(o)) ||
      (/birthday/i.test(reqText) ? 'Birthday' : /anniversary/i.test(reqText) ? 'Anniversary' : '');

    if (!matched) continue;

    const sourceRef = `occasion:${booking._id}`;
    const exists = await ServiceRequest.exists({
      branch: booking.branch,
      sourceType: 'OccasionWelcome',
      sourceRef,
    });
    if (exists) continue;

    const requestNumber = await nextSequence('SRV');
    const assignedRooms = booking.lines?.flatMap((l) => l.assignedRooms || []) || [];

    try {
      const doc = await ServiceRequest.create({
        requestNumber,
        branch: booking.branch,
        booking: booking._id,
        room: assignedRooms[0] || null,
        guest: booking.guest._id,
        category: 'Amenities',
        department: 'FrontDesk',
        isChargeable: false,
        items: [
          {
            catalogItem: null,
            name: `Complimentary ${matched} Welcome Amenity`,
            quantity: 1,
            unitPriceMinor: 0,
            lineTotalMinor: 0,
            taxTreatment: 'TaxExempt',
            billingCategory: 'Other',
          },
        ],
        totalMinor: 0,
        preferredTime: booking.checkIn,
        status: 'Requested',
        sourceType: 'OccasionWelcome',
        sourceRef,
        occasionTag: matched,
        notes: `Pre-arrival ${matched} welcome setup for ${booking.guest.firstName} ${booking.guest.lastName}`,
        statusHistory: [
          {
            fromStatus: '',
            toStatus: 'Requested',
            reason: `Auto-created for pre-arrival ${matched} celebration`,
            changedAt: now,
          },
        ],
      });
      created.push(await populateRequest(doc._id));
    } catch (err) {
      if (err?.code !== 11000) throw err;
    }
  }

  return { createdCount: created.length, requests: created };
}
