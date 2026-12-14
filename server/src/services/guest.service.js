import {
  Booking,
  ConsentRecord,
  Feedback,
  Folio,
  GuestProfile,
  Invoice,
  LoyaltyAccount,
  PromoRedemption,
  ServiceRequest,
  User,
  WakeUpCall,
} from '../models/index.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../utils/errors.js';
import { audit } from '../utils/audit.js';

export function sanitizeGuestForResponse(doc) {
  if (!doc) return null;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  if (obj.idDocument) {
    const idDoc = { ...obj.idDocument };
    delete idDoc.fullNumber;
    obj.idDocument = idDoc;
  }
  return obj;
}

function normalizeEmail(email) {
  if (email === undefined || email === null) return undefined;
  const trimmed = String(email).trim().toLowerCase();
  return trimmed || undefined;
}

function buildIdDocumentPayload(input = {}, existing = {}) {
  const next = {
    type: input.type !== undefined ? input.type : existing.type || '',
    country: input.country !== undefined ? input.country : existing.country || '',
    expiryDate:
      input.expiryDate !== undefined ? input.expiryDate || null : existing.expiryDate || null,
    maskedNumber: existing.maskedNumber || '',
    last4: existing.last4 || '',
    fullNumber: existing.fullNumber || '',
  };

  if (input.number !== undefined) {
    const raw = String(input.number).trim();
    if (raw) {
      const { maskedNumber, last4 } = GuestProfile.maskIdNumber(raw);
      next.maskedNumber = maskedNumber;
      next.last4 = last4;
      next.fullNumber = raw;
    } else {
      next.maskedNumber = '';
      next.last4 = '';
      next.fullNumber = '';
    }
  }

  return next;
}

export async function listGuests(query = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const filter = { isDeleted: false, mergedInto: null };

  if (query.filter === 'vip' || query.vip === 'true') {
    filter.$or = [{ isVip: true }, { vipTier: { $ne: 'None' } }, { tags: { $regex: /^vip$/i } }];
  } else if (query.filter === 'corporate') {
    filter.tags = { $regex: /^corporate$/i };
  } else if (query.filter === 'repeat') {
    filter.tags = { $regex: /^repeat$/i };
  } else if (query.filter === 'flagged' || query.doNotRent === 'true') {
    filter.doNotRent = true;
  }

  if (query.tag) {
    filter.tags = query.tag;
  }

  if (query.search) {
    const regex = new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const searchClauses = [
      { firstName: regex },
      { lastName: regex },
      { email: regex },
      { phone: regex },
      { 'idDocument.last4': regex },
    ];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchClauses }];
      delete filter.$or;
    } else {
      filter.$or = searchClauses;
    }
  }

  const sortField = query.sort || '-createdAt';

  const [items, total] = await Promise.all([
    GuestProfile.find(filter).sort(sortField).skip(skip).limit(limit).lean(),
    GuestProfile.countDocuments(filter),
  ]);

  return {
    items: items.map(sanitizeGuestForResponse),
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function createGuest(req, payload) {
  const email = normalizeEmail(payload.email);
  if (email) {
    const existing = await GuestProfile.findOne({ email, isDeleted: false }).lean();
    if (existing) {
      throw new ConflictError('A guest profile with this email already exists');
    }
  }

  const idDocument = buildIdDocumentPayload(payload.idDocument);

  const guest = await GuestProfile.create({
    firstName: payload.firstName,
    lastName: payload.lastName,
    ...(email ? { email } : {}),
    phone: payload.phone || '',
    nationality: payload.nationality || '',
    dateOfBirth: payload.dateOfBirth || null,
    idDocument,
    preferences: payload.preferences || {},
    tags: Array.from(new Set(payload.tags || [])),
    isVip: Boolean(payload.isVip || (payload.vipTier && payload.vipTier !== 'None')),
    vipTier: payload.vipTier || 'None',
  });

  const safe = sanitizeGuestForResponse(guest);
  await audit(req, 'guest.create', 'GuestProfile', null, safe, String(guest._id));
  return { guest: safe };
}

export async function getGuestDetail(id) {
  const guest = await GuestProfile.findOne({ _id: id, isDeleted: false, mergedInto: null })
    .populate('staffNotes.author', 'firstName lastName email')
    .lean();

  if (!guest) {
    throw new NotFoundError('Guest profile not found');
  }

  const stays = await Booking.find({ guest: id, isDeleted: false })
    .populate('branch', 'name code')
    .sort({ checkIn: -1 })
    .limit(20)
    .lean();

  return {
    guest: sanitizeGuestForResponse(guest),
    stays,
  };
}

export async function updateGuest(req, id, payload) {
  const guest = await GuestProfile.findOne({ _id: id, isDeleted: false, mergedInto: null }).select(
    '+idDocument.fullNumber'
  );

  if (!guest) {
    throw new NotFoundError('Guest profile not found');
  }

  if (payload.doNotRent !== undefined || payload.doNotRentReason !== undefined) {
    const canManageDnr =
      req.user.roleName === 'Super Admin' ||
      (req.user.permissions || []).includes('guests.manage_dnr');

    if (!canManageDnr) {
      throw new ForbiddenError('Only managers can update the do-not-rent status');
    }

    const nextDnr = payload.doNotRent !== undefined ? payload.doNotRent : guest.doNotRent;
    const nextReason =
      payload.doNotRentReason !== undefined ? payload.doNotRentReason : guest.doNotRentReason;

    if (nextDnr && !String(nextReason || '').trim()) {
      throw new ValidationError('A reason is required when flagging a guest as do-not-rent', [
        { field: 'doNotRentReason', message: 'Reason is required' },
      ]);
    }

    guest.doNotRent = nextDnr;
    guest.doNotRentReason = nextDnr ? String(nextReason).trim() : '';
  }

  const before = sanitizeGuestForResponse(guest);

  if (payload.firstName !== undefined) guest.firstName = payload.firstName;
  if (payload.lastName !== undefined) guest.lastName = payload.lastName;
  if (payload.phone !== undefined) guest.phone = payload.phone;
  if (payload.nationality !== undefined) guest.nationality = payload.nationality;
  if (payload.dateOfBirth !== undefined) guest.dateOfBirth = payload.dateOfBirth || null;

  if (payload.email !== undefined) {
    const nextEmail = normalizeEmail(payload.email);
    if (nextEmail && nextEmail !== guest.email) {
      const clash = await GuestProfile.findOne({
        _id: { $ne: guest._id },
        email: nextEmail,
        isDeleted: false,
      }).lean();
      if (clash) {
        throw new ConflictError('Another guest profile already uses this email');
      }
      guest.email = nextEmail;
    } else if (!nextEmail) {
      guest.email = undefined;
    }
  }

  if (payload.idDocument) {
    guest.idDocument = buildIdDocumentPayload(payload.idDocument, guest.idDocument || {});
  }

  if (payload.preferences) {
    guest.preferences = {
      ...(guest.preferences?.toObject?.() || guest.preferences || {}),
      ...payload.preferences,
    };
  }

  if (payload.tags !== undefined) {
    guest.tags = Array.from(new Set(payload.tags));
  }

  if (payload.vipTier !== undefined) {
    guest.vipTier = payload.vipTier;
    if (payload.vipTier !== 'None' && payload.isVip === undefined) {
      guest.isVip = true;
    }
  }
  if (payload.isVip !== undefined) {
    guest.isVip = payload.isVip;
  }

  await guest.save();
  const safe = sanitizeGuestForResponse(guest);
  await audit(req, 'guest.update', 'GuestProfile', before, safe, String(guest._id));

  return { guest: safe };
}

export async function addGuestNote(req, id, { note }) {
  const guest = await GuestProfile.findOne({ _id: id, isDeleted: false, mergedInto: null });
  if (!guest) {
    throw new NotFoundError('Guest profile not found');
  }

  guest.staffNotes.push({
    author: req.user.id,
    note,
    createdAt: new Date(),
  });
  await guest.save();

  const populated = await GuestProfile.findById(guest._id)
    .populate('staffNotes.author', 'firstName lastName email')
    .lean();

  const safe = sanitizeGuestForResponse(populated);
  await audit(req, 'guest.note_add', 'GuestProfile', null, { note }, String(guest._id));
  return { guest: safe };
}

export async function revealGuestId(req, id, { reason }) {
  const guest = await GuestProfile.findOne({ _id: id, isDeleted: false, mergedInto: null }).select(
    '+idDocument.fullNumber'
  );

  if (!guest) {
    throw new NotFoundError('Guest profile not found');
  }

  await audit(req, 'guest.reveal_id', 'GuestProfile', null, { reason }, String(guest._id));

  return {
    idDocument: {
      type: guest.idDocument?.type || '',
      fullNumber: guest.idDocument?.fullNumber || guest.idDocument?.maskedNumber || '',
      country: guest.idDocument?.country || '',
      expiryDate: guest.idDocument?.expiryDate || null,
    },
  };
}

export async function findDuplicateGuests(guestId) {
  const guests = await GuestProfile.find({ isDeleted: false, mergedInto: null })
    .sort({ createdAt: 1 })
    .lean();

  const groups = [];
  const seenPairs = new Set();

  const addGroup = (reason, list) => {
    if (list.length < 2) return;
    if (guestId && !list.some((g) => String(g._id) === String(guestId))) return;
    const key = `${reason}:${list
      .map((g) => String(g._id))
      .sort()
      .join(',')}`;
    if (seenPairs.has(key)) return;
    seenPairs.add(key);
    groups.push({
      reason,
      guests: list.map(sanitizeGuestForResponse),
    });
  };

  const byPhone = new Map();
  const byName = new Map();
  const byIdLast4 = new Map();

  for (const g of guests) {
    const digits = String(g.phone || '').replace(/\D/g, '');
    if (digits.length >= 7) {
      const list = byPhone.get(digits) || [];
      list.push(g);
      byPhone.set(digits, list);
    }

    const nameKey = `${String(g.firstName || '')
      .trim()
      .toLowerCase()}|${String(g.lastName || '')
      .trim()
      .toLowerCase()}`;
    if (nameKey !== '|') {
      const list = byName.get(nameKey) || [];
      list.push(g);
      byName.set(nameKey, list);
    }

    if (g.idDocument?.last4) {
      const idKey = `${g.idDocument.last4}|${String(g.lastName || '')
        .trim()
        .toLowerCase()}`;
      const list = byIdLast4.get(idKey) || [];
      list.push(g);
      byIdLast4.set(idKey, list);
    }
  }

  for (const list of byPhone.values()) addGroup('Matching phone number', list);
  for (const list of byIdLast4.values()) addGroup('Matching ID last digits & surname', list);
  for (const list of byName.values()) addGroup('Matching full name', list);

  return { groups };
}

export async function mergeGuests(req, { targetId, sourceId, previewOnly = false, reason = '' }) {
  if (targetId === sourceId) {
    throw new BadRequestError('Cannot merge a guest profile with itself');
  }

  const [target, source] = await Promise.all([
    GuestProfile.findOne({ _id: targetId, isDeleted: false, mergedInto: null }).select(
      '+idDocument.fullNumber'
    ),
    GuestProfile.findOne({ _id: sourceId, isDeleted: false, mergedInto: null }).select(
      '+idDocument.fullNumber'
    ),
  ]);

  if (!target || !source) {
    throw new NotFoundError('One or both guest profiles were not found');
  }

  const [bookingsCount, foliosCount, invoicesCount, serviceRequestsCount, feedbackCount] =
    await Promise.all([
      Booking.countDocuments({ guest: source._id }),
      Folio.countDocuments({ guest: source._id }),
      Invoice.countDocuments({ guest: source._id }),
      ServiceRequest.countDocuments({ guest: source._id }),
      Feedback.countDocuments({ guest: source._id }),
    ]);

  const affectedCounts = {
    bookings: bookingsCount,
    folios: foliosCount,
    invoices: invoicesCount,
    serviceRequests: serviceRequestsCount,
    feedback: feedbackCount,
  };

  const mergedTags = Array.from(new Set([...(target.tags || []), ...(source.tags || [])]));
  const mergedDietary = Array.from(
    new Set([...(target.preferences?.dietary || []), ...(source.preferences?.dietary || [])])
  );
  const mergedOccasions = Array.from(
    new Set([...(target.preferences?.occasions || []), ...(source.preferences?.occasions || [])])
  );

  const safeTarget = sanitizeGuestForResponse(target);
  const safeSource = sanitizeGuestForResponse(source);

  const mergedPreview = {
    ...safeTarget,
    email: target.email || source.email || '',
    phone: target.phone || source.phone || '',
    nationality: target.nationality || source.nationality || '',
    tags: mergedTags,
    isVip: Boolean(target.isVip || source.isVip),
    doNotRent: Boolean(target.doNotRent || source.doNotRent),
    staffNotesCount: (target.staffNotes?.length || 0) + (source.staffNotes?.length || 0),
  };

  if (previewOnly) {
    return {
      preview: true,
      target: safeTarget,
      source: safeSource,
      mergedPreview,
      affectedCounts,
    };
  }

  const sourceEmail = source.email;
  const sourceUser = source.user;

  source.email = undefined;
  source.user = null;
  source.mergedInto = target._id;
  source.isDeleted = true;
  source.deletedAt = new Date();
  await source.save();

  if (!target.email && sourceEmail) target.email = sourceEmail;
  if (!target.phone && source.phone) target.phone = source.phone;
  if (!target.nationality && source.nationality) target.nationality = source.nationality;
  if (!target.dateOfBirth && source.dateOfBirth) target.dateOfBirth = source.dateOfBirth;
  if (!target.idDocument?.maskedNumber && source.idDocument?.maskedNumber) {
    target.idDocument = source.idDocument;
  }

  target.tags = mergedTags;
  target.isVip = Boolean(target.isVip || source.isVip);
  if (target.vipTier === 'None' && source.vipTier !== 'None') {
    target.vipTier = source.vipTier;
  }
  if (source.doNotRent && !target.doNotRent) {
    target.doNotRent = true;
    target.doNotRentReason = source.doNotRentReason || 'Inherited from merged duplicate';
  }

  target.preferences = {
    ...(target.preferences?.toObject?.() || target.preferences || {}),
    dietary: mergedDietary,
    occasions: mergedOccasions,
  };

  if (source.staffNotes?.length) {
    target.staffNotes.push(...source.staffNotes);
  }

  if (!target.user && sourceUser) {
    target.user = sourceUser;
    await User.findByIdAndUpdate(sourceUser, { guestProfile: target._id });
  }

  target.mergeHistory.push({
    mergedProfileId: source._id,
    mergedBy: req.user.id,
    mergedAt: new Date(),
    reason,
  });

  await target.save();

  await Promise.all([
    Booking.updateMany({ guest: source._id }, { $set: { guest: target._id } }),
    Folio.updateMany({ guest: source._id }, { $set: { guest: target._id } }),
    Invoice.updateMany({ guest: source._id }, { $set: { guest: target._id } }),
    ServiceRequest.updateMany({ guest: source._id }, { $set: { guest: target._id } }),
    WakeUpCall.updateMany({ guest: source._id }, { $set: { guest: target._id } }),
    Feedback.updateMany({ guest: source._id }, { $set: { guest: target._id } }),
    PromoRedemption.updateMany({ guest: source._id }, { $set: { guest: target._id } }),
    ConsentRecord.updateMany({ guest: source._id }, { $set: { guest: target._id } }),
  ]);

  const updatedSafe = sanitizeGuestForResponse(target);
  await audit(
    req,
    'guest.merge',
    'GuestProfile',
    { sourceId: String(source._id), targetId: String(target._id) },
    { mergedProfileId: String(source._id), affectedCounts, reason },
    String(target._id)
  );

  return {
    preview: false,
    guest: updatedSafe,
    affectedCounts,
  };
}

export async function exportGuestData(req, id) {
  const guest = await GuestProfile.findOne({ _id: id, isDeleted: false, mergedInto: null }).lean();
  if (!guest) {
    throw new NotFoundError('Guest profile not found');
  }

  const [bookings, folios, invoices, feedback, consents, loyalty] = await Promise.all([
    Booking.find({ guest: id }).lean(),
    Folio.find({ guest: id }).lean(),
    Invoice.find({ guest: id }).lean(),
    Feedback.find({ guest: id }).lean(),
    ConsentRecord.find({ guest: id }).lean(),
    LoyaltyAccount.findOne({ guest: id }).lean(),
  ]);

  await audit(req, 'guest.export', 'GuestProfile', null, { exportedBy: req.user.id }, String(id));

  return {
    exportedAt: new Date().toISOString(),
    guest: sanitizeGuestForResponse(guest),
    bookings,
    folios,
    invoices,
    feedback,
    consents,
    loyalty,
  };
}
