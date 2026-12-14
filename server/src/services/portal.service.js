import PDFDocument from 'pdfkit';
import {
  Booking,
  Charge,
  Feedback,
  Folio,
  GuestProfile,
  Invoice,
  MaintenanceTicket,
  Notification,
  Payment,
  PaymentIntent,
  PromoCode,
  RoomType,
  ServiceRequest,
  User,
} from '../models/index.js';
import { emitToBranch } from '../sockets/index.js';
import { audit } from '../utils/audit.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../utils/errors.js';
import { formatMoney } from '../utils/money.js';
import { buildInvoicePdfBuffer, getInvoiceWithDetails } from './invoice.service.js';
import { getGuestLoyaltySummary } from './loyalty.service.js';
import { getPaymentProvider } from './payments/paymentProvider.js';
import { nextSequence } from './sequence.service.js';

const MS_PER_DAY = 86_400_000;

function maskIdNumber(raw = '') {
  const cleaned = String(raw).replace(/\s+/g, '');
  if (!cleaned) return { masked: '', last4: '' };
  const last4 = cleaned.slice(-4);
  const masked = `${'*'.repeat(Math.max(4, cleaned.length - 4))}${last4}`;
  return { masked, last4 };
}

function formatDateDisplay(d) {
  if (!d) return '—';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export async function resolvePortalGuestProfile(req) {
  if (!req?.user) throw new ForbiddenError('Guest authentication required');

  let guest = null;
  if (req.user.guestProfile) {
    guest = await GuestProfile.findById(req.user.guestProfile);
  }
  if (!guest) {
    guest = await GuestProfile.findOne({
      $or: [{ user: req.user.id }, { email: String(req.user.email || '').toLowerCase() }],
    });
  }
  if (!guest) {
    guest = await GuestProfile.create({
      user: req.user.id,
      firstName: req.user.firstName || 'Guest',
      lastName: req.user.lastName || 'Member',
      email: String(req.user.email || '').toLowerCase(),
      phone: '',
    });
  } else if (!guest.user) {
    guest.user = req.user.id;
    await guest.save();
  }

  if (String(req.user.guestProfile || '') !== String(guest._id)) {
    await User.updateOne({ _id: req.user.id }, { $set: { guestProfile: guest._id } });
    req.user.guestProfile = String(guest._id);
  }

  return guest;
}

export async function getPortalDashboard(req) {
  const guest = await resolvePortalGuestProfile(req);
  const now = new Date();

  const [
    loyalty,
    activeStays,
    recentPastStays,
    openFolios,
    unreadCount,
    serviceCount,
    ticketCount,
    promos,
  ] = await Promise.all([
    getGuestLoyaltySummary(guest._id),
    Booking.find({
      guest: guest._id,
      isDeleted: false,
      status: { $in: ['Pending', 'Confirmed', 'Checked-in'] },
    })
      .populate(
        'branch',
        'name code city country currency timezone checkInTime checkOutTime address'
      )
      .populate('lines.roomType', 'name code images maxAdults maxChildren bedConfig')
      .populate('lines.assignedRooms', 'roomNumber floor')
      .sort({ checkIn: 1 })
      .lean(),
    Booking.find({
      guest: guest._id,
      isDeleted: false,
      status: { $in: ['Checked-out', 'Cancelled'] },
    })
      .populate('branch', 'name code city currency')
      .populate('lines.roomType', 'name code')
      .sort({ checkOut: -1 })
      .limit(3)
      .lean(),
    Folio.find({ guest: guest._id, status: { $in: ['Open', 'Settled'] }, balanceMinor: { $gt: 0 } })
      .populate('booking', 'reference')
      .lean(),
    Notification.countDocuments({ user: req.user.id, isRead: false }),
    ServiceRequest.countDocuments({
      guest: guest._id,
      status: { $in: ['Requested', 'Accepted', 'In Progress'] },
    }),
    MaintenanceTicket.countDocuments({
      reportedBy: req.user.id,
      status: { $nin: ['Closed', 'Verified'] },
    }),
    PromoCode.find({
      isActive: true,
      validFrom: { $lte: now },
      validTo: { $gte: now },
    })
      .populate('branch', 'name code city')
      .limit(8)
      .lean(),
  ]);

  const currentStay = activeStays.find((b) => b.status === 'Checked-in') || null;
  const upcomingStays = activeStays.filter((b) => b.status !== 'Checked-in');
  const nextStay = currentStay || upcomingStays[0] || null;

  let nextStayCountdown = null;
  if (nextStay) {
    const checkInMs = new Date(nextStay.checkIn).getTime();
    const daysUntil = Math.max(0, Math.ceil((checkInMs - now.getTime()) / MS_PER_DAY));
    nextStayCountdown = {
      isCheckedIn: nextStay.status === 'Checked-in',
      daysUntilCheckIn: daysUntil,
      preCheckInReady: nextStay.preCheckIn?.status === 'Ready',
    };
  }

  const branchContextId = nextStay?.branch?._id ? String(nextStay.branch._id) : null;
  const personalisedOffers = promos
    .filter((p) => {
      if (p.usageLimit && (p.usedCount || 0) >= p.usageLimit) return false;
      if (branchContextId && p.branch && String(p.branch._id || p.branch) !== branchContextId) {
        return true; // keep multi-branch offers but prioritise matching branch first
      }
      return true;
    })
    .slice(0, 4)
    .map((p) => ({
      _id: String(p._id),
      code: p.code,
      description:
        p.description ||
        `Exclusive ${loyalty.currentTier?.name || 'Member'} offer across ${p.branch?.name || 'participating properties'}`,
      discountLabel:
        p.discountType === 'Percent'
          ? `${p.discountValue}% Savings`
          : `${formatMoney(p.discountValue, nextStay?.branch?.currency || 'USD')} Credit`,
      minNights: p.minNights || 1,
      validTo: p.validTo,
      branchName: p.branch?.name || 'All LuxuryStay Properties',
    }));

  const outstandingBalanceMinor = openFolios.reduce(
    (s, f) => s + Math.max(0, f.balanceMinor || 0),
    0
  );

  return {
    guest: {
      _id: String(guest._id),
      firstName: guest.firstName,
      lastName: guest.lastName,
      email: guest.email,
      vipTier: guest.vipTier,
      isVip: guest.isVip,
      preferences: guest.preferences || {},
    },
    nextStay,
    nextStayCountdown,
    upcomingCount: upcomingStays.length,
    recentPastStays,
    loyalty,
    personalisedOffers,
    counters: {
      activeStays: activeStays.length,
      openServiceRequests: serviceCount,
      openMaintenanceTickets: ticketCount,
      unreadNotifications: unreadCount,
      outstandingFolios: openFolios.length,
      outstandingBalanceMinor,
      outstandingCurrency: openFolios[0]?.currency || nextStay?.branch?.currency || 'USD',
    },
  };
}

export async function listGuestStays(req, query = {}) {
  const guest = await resolvePortalGuestProfile(req);
  const { filter = 'all', page = 1, limit = 20 } = query;

  const mongoFilter = { guest: guest._id, isDeleted: false };
  if (filter === 'upcoming') {
    mongoFilter.status = { $in: ['Pending', 'Confirmed'] };
  } else if (filter === 'current') {
    mongoFilter.status = 'Checked-in';
  } else if (filter === 'past') {
    mongoFilter.status = { $in: ['Checked-out', 'Cancelled', 'No-show'] };
  }

  const skip = (page - 1) * limit;
  const sortOrder = filter === 'past' ? { checkOut: -1 } : { checkIn: 1 };

  const [bookings, total] = await Promise.all([
    Booking.find(mongoFilter)
      .populate(
        'branch',
        'name code address city country currency timezone checkInTime checkOutTime phone email'
      )
      .populate('lines.roomType', 'name code bedConfig maxAdults maxChildren images')
      .populate('lines.assignedRooms', 'roomNumber floor status')
      .sort(sortOrder)
      .skip(skip)
      .limit(limit)
      .lean(),
    Booking.countDocuments(mongoFilter),
  ]);

  const bookingIds = bookings.map((b) => b._id);
  const branchIds = [...new Set(bookings.map((b) => String(b.branch?._id || b.branch)))];
  const [folios, invoices, feedbackRows, branchRoomTypes] = await Promise.all([
    bookingIds.length
      ? Folio.find({ booking: { $in: bookingIds } })
          .select(
            'booking folioNumber currency chargesTotalMinor paymentsTotalMinor balanceMinor status'
          )
          .lean()
      : [],
    bookingIds.length
      ? Invoice.find({ booking: { $in: bookingIds }, status: { $ne: 'Voided' } })
          .select('booking invoiceNumber type status totalMinor balanceMinor issuedAt')
          .lean()
      : [],
    bookingIds.length
      ? Feedback.find({ booking: { $in: bookingIds }, guest: guest._id })
          .select('booking overallRating createdAt')
          .lean()
      : [],
    branchIds.length
      ? RoomType.find({ branch: { $in: branchIds }, isArchived: { $ne: true } })
          .select('branch name code baseRateMinor')
          .lean()
      : [],
  ]);

  const folioMap = new Map(folios.map((f) => [String(f.booking), f]));
  const invoiceMap = new Map();
  for (const inv of invoices) {
    const key = String(inv.booking);
    if (!invoiceMap.has(key)) invoiceMap.set(key, []);
    invoiceMap.get(key).push(inv);
  }
  const feedbackSet = new Set(feedbackRows.map((fb) => String(fb.booking)));
  const rtByBranch = new Map();
  for (const rt of branchRoomTypes) {
    const bKey = String(rt.branch);
    if (!rtByBranch.has(bKey)) rtByBranch.set(bKey, []);
    rtByBranch.get(bKey).push(rt);
  }

  const items = bookings.map((b) => {
    const bId = String(b._id);
    const brId = String(b.branch?._id || b.branch);
    return {
      ...b,
      folio: folioMap.get(bId) || null,
      invoices: invoiceMap.get(bId) || [],
      hasSubmittedFeedback: feedbackSet.has(bId),
      branchRoomTypes: rtByBranch.get(brId) || [],
    };
  });

  return {
    items,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function getGuestStayDetail(req, bookingId) {
  const guest = await resolvePortalGuestProfile(req);
  const booking = await Booking.findOne({ _id: bookingId, isDeleted: false })
    .populate(
      'branch',
      'name code city country currency timezone checkInTime checkOutTime address phone email'
    )
    .populate('lines.roomType', 'name code baseRateMinor bedConfig maxAdults maxChildren images')
    .populate('lines.assignedRooms', 'roomNumber floor status')
    .populate('promoCode', 'code description')
    .lean();

  if (!booking) throw new NotFoundError('Reservation not found');
  if (String(booking.guest) !== String(guest._id)) {
    throw new ForbiddenError('Guests can only access their own reservations');
  }

  const folio = await Folio.findOne({ booking: booking._id }).lean();
  const [charges, payments, invoices, roomTypes] = await Promise.all([
    folio
      ? Charge.find({ folio: folio._id, voided: { $ne: true } })
          .sort({ createdAt: 1 })
          .lean()
      : [],
    folio ? Payment.find({ folio: folio._id }).sort({ createdAt: -1 }).lean() : [],
    Invoice.find({ booking: booking._id, status: { $ne: 'Voided' } })
      .sort({ issuedAt: -1 })
      .lean(),
    RoomType.find({ branch: booking.branch?._id || booking.branch, isArchived: { $ne: true } })
      .select('name code baseRateMinor')
      .sort({ baseRateMinor: 1 })
      .lean(),
  ]);

  return {
    booking,
    folio,
    charges,
    payments,
    invoices,
    availableRoomTypes: roomTypes,
  };
}

export async function submitDigitalPreCheckIn(req, bookingId, payload) {
  const guest = await resolvePortalGuestProfile(req);
  const booking = await Booking.findOne({ _id: bookingId, isDeleted: false });
  if (!booking) throw new NotFoundError('Reservation not found');
  if (String(booking.guest) !== String(guest._id)) {
    throw new ForbiddenError('Guests can only pre-check-in for their own reservations');
  }

  if (!['Pending', 'Confirmed'].includes(booking.status)) {
    throw new ConflictError(`Pre-check-in is unavailable when booking status is ${booking.status}`);
  }

  const { masked, last4 } = maskIdNumber(payload.idNumber);
  const expiryDate = payload.idExpiryDate ? new Date(payload.idExpiryDate) : null;
  const now = new Date();

  const idDocumentData = {
    type: payload.idType,
    maskedNumber: masked,
    last4,
    country: payload.idCountry || '',
    expiryDate: expiryDate && !Number.isNaN(expiryDate.getTime()) ? expiryDate : null,
    documentUrl: payload.documentUrl || '',
  };

  booking.preCheckIn = {
    status: 'Ready',
    completedAt: now,
    estimatedArrivalTime: payload.estimatedArrivalTime,
    preferences: {
      bedType: payload.preferences?.bedType || '',
      floorPreference: payload.preferences?.floorPreference || '',
      pillowType: payload.preferences?.pillowType || '',
      quietRoom: Boolean(payload.preferences?.quietRoom),
      dietary: payload.preferences?.dietary || '',
      notes: payload.preferences?.notes || '',
    },
    idDocument: idDocumentData,
    registrationAcknowledged: true,
    signedName: payload.signedName,
    signedAt: now,
  };

  if (payload.preferences?.notes && !booking.specialRequests) {
    booking.specialRequests = payload.preferences.notes;
  }

  booking.statusHistory.push({
    fromStatus: booking.status,
    toStatus: booking.status,
    changedBy: req.user.id,
    changedAt: now,
    reason: `Guest completed digital pre-check-in (ETA ${payload.estimatedArrivalTime})`,
  });

  await booking.save();

  guest.idDocument = {
    type: payload.idType,
    maskedNumber: masked,
    fullNumber: payload.idNumber.trim(),
    last4,
    country: payload.idCountry || '',
    expiryDate: idDocumentData.expiryDate,
  };
  if (payload.preferences) {
    guest.preferences = {
      ...(guest.preferences?.toObject?.() || guest.preferences || {}),
      bedType: payload.preferences.bedType || guest.preferences?.bedType || '',
      floorPreference:
        payload.preferences.floorPreference || guest.preferences?.floorPreference || '',
      pillowType: payload.preferences.pillowType || guest.preferences?.pillowType || '',
      quietRoom:
        payload.preferences.quietRoom !== undefined
          ? Boolean(payload.preferences.quietRoom)
          : Boolean(guest.preferences?.quietRoom),
      dietary: payload.preferences.dietary || guest.preferences?.dietary || '',
    };
  }
  await guest.save();

  emitToBranch(booking.branch, 'reservation:updated', {
    bookingId: String(booking._id),
    action: 'pre_check_in_ready',
    reference: booking.reference,
  });

  await audit(
    req,
    'booking.pre_checkin',
    'Booking',
    null,
    {
      reference: booking.reference,
      estimatedArrivalTime: payload.estimatedArrivalTime,
      idType: payload.idType,
      idLast4: last4,
    },
    String(booking._id)
  );

  return {
    preCheckIn: booking.preCheckIn,
    bookingReference: booking.reference,
  };
}

export async function getGuestConfirmationPdf(req, bookingId) {
  const { booking } = await getGuestStayDetail(req, bookingId);
  const branch = booking.branch || {};
  const currency = booking.priceSnapshot?.currency || branch.currency || 'USD';
  const roomLineSummary = (booking.lines || [])
    .map(
      (l) =>
        `${l.quantity}x ${l.roomType?.name || 'Signature Room'} (${l.ratePlanName || 'Best Available'})`
    )
    .join(', ');

  const buffer = await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.rect(0, 0, doc.page.width, 108).fill('#16263D');
    doc
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor('#D8BC84')
      .text('LUXURYSTAY HOSPITALITY', 48, 26, { characterSpacing: 2.2 });
    doc
      .font('Times-Bold')
      .fontSize(24)
      .fillColor('#FAF6EF')
      .text('Reservation Confirmation', 48, 44);
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#EFE7DA')
      .text(`${branch.name || 'LuxuryStay Hotel'} · ${branch.city || ''}`, 48, 76);

    doc
      .font('Helvetica-Bold')
      .fontSize(12)
      .fillColor('#D8BC84')
      .text(booking.reference, 360, 44, { width: 187, align: 'right' });
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#FAF6EF')
      .text(`Status: ${booking.status}`, 360, 62, { width: 187, align: 'right' });

    let y = 132;
    doc.font('Times-Bold').fontSize(13).fillColor('#0E1A2B').text('Your Upcoming Stay', 48, y);
    y += 20;
    doc.strokeColor('#E4DCCD').lineWidth(1).moveTo(48, y).lineTo(547, y).stroke();
    y += 14;

    const addRow = (label, value) => {
      doc
        .font('Helvetica-Bold')
        .fontSize(9)
        .fillColor('#7B8594')
        .text(label, 48, y, { width: 140 });
      doc.font('Helvetica').fontSize(10).fillColor('#0E1A2B').text(value, 200, y, { width: 345 });
      y += 20;
    };

    addRow(
      'Guest Name',
      `${booking.contact?.firstName || ''} ${booking.contact?.lastName || ''}`.trim() ||
        'Valued Guest'
    );
    addRow(
      'Check-In',
      `${formatDateDisplay(booking.checkIn)} (from ${branch.checkInTime || '14:00'})`
    );
    addRow(
      'Check-Out',
      `${formatDateDisplay(booking.checkOut)} (until ${branch.checkOutTime || '12:00'})`
    );
    addRow(
      'Duration & Guests',
      `${booking.nights} night(s) · ${booking.adults} adult(s)${booking.children ? `, ${booking.children} child(ren)` : ''}`
    );
    addRow('Accommodations', roomLineSummary || 'Deluxe Room');
    addRow('Room Total', formatMoney(booking.priceSnapshot?.roomSubtotalMinor || 0, currency));
    addRow(
      'Taxes & Service',
      formatMoney(
        (booking.priceSnapshot?.taxTotalMinor || 0) +
          (booking.priceSnapshot?.serviceChargeMinor || 0),
        currency
      )
    );
    if ((booking.priceSnapshot?.discountTotalMinor || 0) > 0) {
      addRow(
        'Savings Applied',
        `-${formatMoney(booking.priceSnapshot.discountTotalMinor, currency)}`
      );
    }
    addRow('Total Stay Value', formatMoney(booking.priceSnapshot?.grandTotalMinor || 0, currency));
    addRow(
      'Pre-Check-In Status',
      booking.preCheckIn?.status === 'Ready'
        ? `Completed (ETA ${booking.preCheckIn.estimatedArrivalTime})`
        : 'Available in Guest Portal'
    );

    y += 12;
    doc.rect(48, y, 499, 72).fill('#EFE7DA');
    doc
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor('#0E1A2B')
      .text('Arrival Note & Policies', 62, y + 12);
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#3B4656')
      .text(
        booking.priceSnapshot?.snapshot?.cancellationPolicy?.summary ||
          'Please present a valid photo ID at arrival or complete Digital Pre-Check-In inside your Guest Portal for express key collection.',
        62,
        y + 28,
        { width: 470 }
      );

    doc.end();
  });

  return { booking, buffer };
}

export async function listGuestBilling(req) {
  const guest = await resolvePortalGuestProfile(req);

  const [folios, invoices] = await Promise.all([
    Folio.find({ guest: guest._id })
      .populate('branch', 'name code currency')
      .populate('booking', 'reference checkIn checkOut status nights')
      .sort({ createdAt: -1 })
      .lean(),
    Invoice.find({ guest: guest._id, status: { $ne: 'Voided' } })
      .populate('branch', 'name code currency')
      .populate('booking', 'reference checkIn checkOut')
      .sort({ issuedAt: -1 })
      .lean(),
  ]);

  const folioIds = folios.map((f) => f._id);
  const [charges, payments] = await Promise.all([
    folioIds.length
      ? Charge.find({ folio: { $in: folioIds }, voided: { $ne: true } })
          .select('folio category description serviceDate quantity totalMinor')
          .sort({ serviceDate: 1 })
          .lean()
      : [],
    folioIds.length
      ? Payment.find({ folio: { $in: folioIds } })
          .select('folio amountMinor method status receiptNumber last4 paidAt createdAt')
          .sort({ createdAt: -1 })
          .lean()
      : [],
  ]);

  const chargesByFolio = new Map();
  for (const ch of charges) {
    const key = String(ch.folio);
    if (!chargesByFolio.has(key)) chargesByFolio.set(key, []);
    chargesByFolio.get(key).push(ch);
  }
  const paymentsByFolio = new Map();
  for (const p of payments) {
    const key = String(p.folio);
    if (!paymentsByFolio.has(key)) paymentsByFolio.set(key, []);
    paymentsByFolio.get(key).push(p);
  }

  return {
    folios: folios.map((f) => ({
      ...f,
      charges: chargesByFolio.get(String(f._id)) || [],
      payments: paymentsByFolio.get(String(f._id)) || [],
    })),
    invoices,
  };
}

export async function createGuestFolioPaymentIntent(req, folioId, { idempotencyKey } = {}) {
  const guest = await resolvePortalGuestProfile(req);
  const folio = await Folio.findById(folioId);
  if (!folio) throw new NotFoundError('Folio not found');
  if (String(folio.guest) !== String(guest._id)) {
    throw new ForbiddenError('Guests can only settle their own folios');
  }
  if (folio.status === 'Closed' && folio.balanceMinor <= 0) {
    throw new ConflictError('This folio is already settled and closed');
  }
  if ((folio.balanceMinor || 0) < 1) {
    throw new BadRequestError('No balance due on this folio');
  }

  const effectiveKey = idempotencyKey || req.headers['idempotency-key'] || undefined;
  if (effectiveKey) {
    const existing = await PaymentIntent.findOne({ idempotencyKey: String(effectiveKey) }).lean();
    if (existing) {
      if (String(existing.guest || '') !== String(guest._id)) {
        throw new ForbiddenError('Guests can only access their own payment intents');
      }
      return { intent: existing, idempotentReplay: true };
    }
  }

  const provider = getPaymentProvider();
  await provider.createIntent({
    amountMinor: folio.balanceMinor,
    currency: folio.currency || 'USD',
  });

  const yr = String(new Date().getUTCFullYear()).slice(-2);
  const intentNumber = await nextSequence('PI', { padLength: 6, year: yr });

  const intent = await PaymentIntent.create({
    intentNumber,
    branch: folio.branch,
    booking: folio.booking,
    folio: folio._id,
    guest: guest._id,
    purpose: 'folio',
    amountMinor: folio.balanceMinor,
    currency: folio.currency || 'USD',
    provider: provider.name,
    method: 'Card',
    status: 'RequiresPaymentMethod',
    ...(effectiveKey ? { idempotencyKey: String(effectiveKey) } : {}),
    createdBy: req.user.id,
  });

  await audit(
    req,
    'portal.folio_payment_intent',
    'PaymentIntent',
    null,
    { intentNumber, folioNumber: folio.folioNumber, amountMinor: folio.balanceMinor },
    String(intent._id)
  );

  return { intent: intent.toObject(), idempotentReplay: false };
}

export async function downloadGuestInvoicePdf(req, invoiceId) {
  await resolvePortalGuestProfile(req);
  const details = await getInvoiceWithDetails(req, invoiceId);
  const buffer = await buildInvoicePdfBuffer(details);
  return {
    invoiceNumber: details.invoice.invoiceNumber,
    buffer,
  };
}

export async function listGuestFeedback(req) {
  const guest = await resolvePortalGuestProfile(req);

  const [submitted, eligibleBookings] = await Promise.all([
    Feedback.find({ guest: guest._id })
      .populate('branch', 'name code city')
      .populate('booking', 'reference checkIn checkOut')
      .sort({ createdAt: -1 })
      .lean(),
    Booking.find({
      guest: guest._id,
      isDeleted: false,
      status: 'Checked-in',
    })
      .populate('branch', 'name code')
      .populate('lines.roomType', 'name')
      .sort({ checkIn: -1 })
      .limit(15)
      .lean(),
  ]);

  return {
    submitted,
    eligibleBookings,
  };
}

export async function getGuestProfileDetail(req) {
  const guest = await resolvePortalGuestProfile(req);
  const loyalty = await getGuestLoyaltySummary(guest._id);
  const user = await User.findById(req.user.id)
    .select('twoFactorEnabled email firstName lastName phone')
    .lean();

  return {
    profile: {
      _id: String(guest._id),
      firstName: guest.firstName,
      lastName: guest.lastName,
      email: guest.email,
      phone: guest.phone || user?.phone || '',
      nationality: guest.nationality || '',
      dateOfBirth: guest.dateOfBirth || null,
      vipTier: guest.vipTier || 'None',
      isVip: Boolean(guest.isVip),
      idDocument: guest.idDocument
        ? {
            type: guest.idDocument.type || '',
            maskedNumber: guest.idDocument.maskedNumber || '',
            last4: guest.idDocument.last4 || '',
            country: guest.idDocument.country || '',
            expiryDate: guest.idDocument.expiryDate || null,
          }
        : {},
      preferences: guest.preferences || {},
      consents: guest.consents || { marketingEmail: false, smsUpdates: false },
      twoFactorEnabled: Boolean(user?.twoFactorEnabled),
    },
    loyalty,
  };
}

export async function updateGuestProfileDetail(req, payload) {
  const guest = await resolvePortalGuestProfile(req);
  const before = {
    firstName: guest.firstName,
    lastName: guest.lastName,
    phone: guest.phone,
    preferences: guest.preferences,
    consents: guest.consents,
  };

  if (payload.firstName !== undefined) guest.firstName = payload.firstName;
  if (payload.lastName !== undefined) guest.lastName = payload.lastName;
  if (payload.phone !== undefined) guest.phone = payload.phone;
  if (payload.nationality !== undefined) guest.nationality = payload.nationality;
  if (payload.dateOfBirth !== undefined) {
    guest.dateOfBirth = payload.dateOfBirth ? new Date(payload.dateOfBirth) : null;
  }
  if (payload.preferences) {
    guest.preferences = {
      ...(guest.preferences?.toObject?.() || guest.preferences || {}),
      ...payload.preferences,
    };
  }
  if (payload.consents) {
    guest.consents = {
      ...(guest.consents?.toObject?.() || guest.consents || {}),
      ...payload.consents,
      consentUpdatedAt: new Date(),
    };
  }

  await guest.save();

  if (
    payload.firstName !== undefined ||
    payload.lastName !== undefined ||
    payload.phone !== undefined
  ) {
    await User.updateOne(
      { _id: req.user.id },
      {
        $set: {
          firstName: guest.firstName,
          lastName: guest.lastName,
          phone: guest.phone || '',
        },
      }
    );
  }

  await audit(req, 'portal.profile_update', 'GuestProfile', before, payload, String(guest._id));
  return getGuestProfileDetail(req);
}
