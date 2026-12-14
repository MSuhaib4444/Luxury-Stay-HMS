import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  Booking,
  Branch,
  ConsentRecord,
  ContactEnquiry,
  Feedback,
  GuestProfile,
  InventoryHold,
  PolicyTemplate,
  PromoCode,
  RatePlan,
  RateRule,
  Room,
  RoomAllocation,
  RoomType,
  ServiceCatalogItem,
} from '../models/index.js';
import { searchRoomTypeAvailability } from './availability.service.js';
import { inviteGuestAccountIfNeeded } from './auth.service.js';
import { sendMail } from './mail.service.js';
import * as paymentService from './payments/payment.service.js';
import * as pricingService from './pricing.service.js';
import {
  confirmBookingFromPayment,
  ensureAllocationsForNights,
  getBookingPopulated,
  reserveLinesInventory,
  shortYear,
  validateStayAndQuoteLines,
} from './reservation.service.js';
import { nextSequence } from './sequence.service.js';
import { getEffectiveSettings } from './settings.service.js';
import { audit } from '../utils/audit.js';
import { countNights, getNightDates, toBranchCalendarDay } from '../utils/dates.js';
import { renderContactEnquiryEmail } from '../utils/emailTemplates.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../utils/errors.js';
import { buildReservationIcs } from '../utils/ics.js';
import { hashToken } from '../utils/password.js';

const APPROVED_FEEDBACK_FILTER = {
  isPublished: true,
  moderationStatus: 'Approved',
  consentToPublish: true,
};

function sanitizeTestimonial(fb) {
  const first = fb.guest?.firstName || 'Guest';
  const lastInitial = fb.guest?.lastName ? `${fb.guest.lastName[0]}.` : '';
  const hasPublicReply = fb.managerResponse?.body && fb.managerResponse?.visibility !== 'Private';
  return {
    _id: String(fb._id),
    overallRating: fb.overallRating,
    recommendScore: fb.recommendScore ?? null,
    isFeatured: Boolean(fb.isFeatured),
    categoryRatings: fb.categoryRatings || null,
    comment: fb.comment || '',
    themes: fb.positiveThemes?.length ? fb.positiveThemes : fb.themes || [],
    branch: fb.branch
      ? { _id: String(fb.branch._id), name: fb.branch.name, slug: fb.branch.slug }
      : null,
    roomType: fb.roomType
      ? { _id: String(fb.roomType._id || fb.roomType), name: fb.roomType.name || '' }
      : null,
    guestDisplayName: `${first} ${lastInitial}`.trim(),
    managerResponse: hasPublicReply
      ? { body: fb.managerResponse.body, respondedAt: fb.managerResponse.respondedAt }
      : null,
    createdAt: fb.createdAt,
  };
}

function timingSafeHexEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

function extractBookingToken(req, explicitToken = null) {
  return (
    explicitToken ||
    req.headers['x-booking-token'] ||
    req.query?.token ||
    req.body?.bookingToken ||
    ''
  );
}

async function authorizePublicBooking(req, bookingId, explicitToken = null) {
  const booking = await Booking.findById(bookingId).select('+publicAccessTokenHash').lean();
  if (!booking || booking.isDeleted) {
    throw new NotFoundError('Reservation not found');
  }

  if (req.user) {
    if (req.user.roleName === 'Guest') {
      const guestId = req.user.guestProfile ? String(req.user.guestProfile) : '';
      if (!guestId || String(booking.guest) !== guestId) {
        throw new ForbiddenError('You can only access your own reservations');
      }
      return booking;
    }
    if (req.user.roleName !== 'Super Admin') {
      const allowed = (req.user.branches || []).map(String);
      if (!allowed.includes(String(booking.branch))) {
        throw new ForbiddenError('Access denied for this branch reservation');
      }
    }
    return booking;
  }

  const rawToken = extractBookingToken(req, explicitToken);
  if (!rawToken) {
    throw new UnauthorizedError('Reservation access token or authentication is required');
  }
  const incomingHash = hashToken(String(rawToken));
  if (!timingSafeHexEqual(incomingHash, booking.publicAccessTokenHash)) {
    throw new ForbiddenError('Invalid reservation access token');
  }
  return booking;
}

export async function getPublicHighlights() {
  const activeBranches = await Branch.find({
    isDeleted: false,
    isActive: true,
    status: { $in: ['Active', 'OpeningSoon'] },
  })
    .select(
      'name slug code timezone currency address starRating description gallery facilities checkInTime checkOutTime status'
    )
    .sort({ starRating: -1, name: 1 })
    .lean();

  const branchIds = activeBranches.map((b) => b._id);
  const distinctCities = new Set(
    activeBranches
      .map((b) =>
        String(b.address?.city || '')
          .trim()
          .toLowerCase()
      )
      .filter(Boolean)
  );

  const [roomsCount, signatureRoomTypes, publishedReviews, ratingAgg] = await Promise.all([
    Room.countDocuments({
      branch: { $in: branchIds },
      isActive: true,
      isArchived: { $ne: true },
    }),
    RoomType.find({
      branch: { $in: branchIds },
      isActive: true,
      isArchived: { $ne: true },
    })
      .populate('branch', 'name slug code currency address')
      .populate('amenities', 'name slug icon category')
      .sort({ sortOrder: 1, baseRateMinor: -1 })
      .limit(6)
      .lean(),
    Feedback.find(APPROVED_FEEDBACK_FILTER)
      .populate('branch', 'name slug')
      .populate('roomType', 'name slug')
      .populate('guest', 'firstName lastName')
      .sort({ isFeatured: -1, overallRating: -1, createdAt: -1 })
      .limit(10)
      .lean(),
    Feedback.aggregate([
      { $match: APPROVED_FEEDBACK_FILTER },
      {
        $group: {
          _id: null,
          avgRating: { $avg: '$overallRating' },
          totalCount: { $sum: 1 },
        },
      },
    ]),
  ]);

  const statsRow = ratingAgg[0];
  const averageRating = statsRow ? Number(statsRow.avgRating.toFixed(2)) : 0;
  const reviewCount = statsRow ? statsRow.totalCount : 0;

  return {
    metrics: {
      roomsCount,
      citiesCount: distinctCities.size,
      branchesCount: activeBranches.length,
      averageRating,
      reviewCount,
    },
    branches: activeBranches,
    signatureRoomTypes,
    testimonials: publishedReviews.map(sanitizeTestimonial),
  };
}

export async function listFilteredPublicRoomTypes(query = {}) {
  const activeBranches = await Branch.find({
    isDeleted: false,
    isActive: true,
    status: { $in: ['Active', 'OpeningSoon'] },
  })
    .select('_id')
    .lean();
  const activeBranchIds = activeBranches.map((b) => b._id);

  const filter = {
    isActive: true,
    isArchived: { $ne: true },
    branch: query.branchId ? query.branchId : { $in: activeBranchIds },
  };
  if (query.minOccupancy) {
    filter.maxOccupancy = { $gte: Number(query.minOccupancy) };
  }
  if (query.maxRateMinor !== undefined) {
    filter.baseRateMinor = { $lte: Number(query.maxRateMinor) };
  }
  if (query.search) {
    const regex = new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: regex }, { description: regex }, { bedConfig: regex }, { view: regex }];
  }

  const sortMap = {
    featured: { sortOrder: 1, baseRateMinor: 1 },
    'price-asc': { baseRateMinor: 1 },
    'price-desc': { baseRateMinor: -1 },
    'size-desc': { sizeSqm: -1 },
  };

  let items = await RoomType.find(filter)
    .populate('branch', 'name slug code currency timezone address checkInTime checkOutTime')
    .populate('amenities', 'name slug icon category')
    .sort(sortMap[query.sort] || sortMap.featured)
    .lean();

  if (query.amenity) {
    const target = String(query.amenity).toLowerCase();
    items = items.filter((rt) =>
      (rt.amenities || []).some((a) => a.slug === target || a.name?.toLowerCase().includes(target))
    );
  }

  return { items };
}

export async function getPublicRoomTypeDetail(idOrSlug, query = {}) {
  const isObjId = /^[0-9a-fA-F]{24}$/.test(String(idOrSlug));
  const filter = {
    ...(isObjId ? { _id: idOrSlug } : { slug: String(idOrSlug).toLowerCase() }),
    ...(query.branchId ? { branch: query.branchId } : {}),
    isActive: true,
    isArchived: { $ne: true },
  };

  const roomType = await RoomType.findOne(filter)
    .populate(
      'branch',
      'name slug code timezone currency address starRating checkInTime checkOutTime facilities email phone'
    )
    .populate('amenities', 'name slug icon category')
    .lean();

  if (!roomType || !roomType.branch) {
    throw new NotFoundError('Suite or room category not found');
  }

  const branchId = roomType.branch._id;

  const [ratePlans, policyTemplates, branchBookings] = await Promise.all([
    RatePlan.find({ branch: branchId, isActive: true })
      .populate('policyTemplate', 'name type freeCancelHours penaltyType penaltyValue description')
      .populate('depositPolicyTemplate', 'name type depositPercent feeMinor description')
      .sort({ isDefault: -1, name: 1 })
      .lean(),
    PolicyTemplate.find({ branch: branchId }).lean(),
    Booking.find({
      branch: branchId,
      'lines.roomType': roomType._id,
      isDeleted: false,
    })
      .select('_id')
      .limit(200)
      .lean(),
  ]);

  const bookingIds = branchBookings.map((b) => b._id);
  let reviews = await Feedback.find({
    ...APPROVED_FEEDBACK_FILTER,
    $or: [
      { roomType: roomType._id },
      ...(bookingIds.length > 0 ? [{ booking: { $in: bookingIds } }] : []),
    ],
  })
    .populate('branch', 'name slug')
    .populate('roomType', 'name slug')
    .populate('guest', 'firstName lastName')
    .sort({ isFeatured: -1, createdAt: -1 })
    .limit(8)
    .lean();

  if (reviews.length === 0) {
    reviews = await Feedback.find({ ...APPROVED_FEEDBACK_FILTER, branch: branchId })
      .populate('branch', 'name slug')
      .populate('roomType', 'name slug')
      .populate('guest', 'firstName lastName')
      .sort({ isFeatured: -1, createdAt: -1 })
      .limit(6)
      .lean();
  }

  return {
    roomType,
    ratePlans,
    policies: policyTemplates,
    reviews: reviews.map(sanitizeTestimonial),
  };
}

export async function getPublicTestimonials(query = {}) {
  const filter = { ...APPROVED_FEEDBACK_FILTER };
  if (query.branchId && mongoose.isValidObjectId(query.branchId)) {
    filter.branch = query.branchId;
  }
  if (query.roomTypeId && mongoose.isValidObjectId(query.roomTypeId)) {
    filter.roomType = query.roomTypeId;
  }
  const limit = Math.min(25, Math.max(1, Number(query.limit || 12)));
  const items = await Feedback.find(filter)
    .populate('branch', 'name slug')
    .populate('roomType', 'name slug')
    .populate('guest', 'firstName lastName')
    .sort({ isFeatured: -1, overallRating: -1, createdAt: -1 })
    .limit(limit)
    .lean();
  return { items: items.map(sanitizeTestimonial) };
}

export async function getPublicOffers() {
  const now = new Date();
  const [promoCodes, rateRules, ratePlans] = await Promise.all([
    PromoCode.find({
      isPublic: true,
      isActive: true,
      validFrom: { $lte: now },
      validTo: { $gte: now },
    })
      .populate('branch', 'name slug code currency')
      .sort({ validTo: 1 })
      .lean(),
    RateRule.find({
      isActive: true,
      adjustmentValue: { $lt: 0 },
      $or: [{ 'conditions.endDate': null }, { 'conditions.endDate': { $gte: now } }],
    })
      .populate('branch', 'name slug code currency')
      .sort({ priority: 1, adjustmentValue: 1 })
      .lean(),
    RatePlan.find({
      isActive: true,
      planCategory: { $in: ['BedAndBreakfast', 'HalfBoard', 'NonRefundableSaver'] },
    })
      .populate('branch', 'name slug code currency')
      .sort({ name: 1 })
      .lean(),
  ]);

  return { promoCodes, rateRules, ratePlans };
}

export async function getPublicServices(query = {}) {
  const branchFilter = {
    isDeleted: false,
    isActive: true,
    status: { $in: ['Active', 'OpeningSoon'] },
    ...(query.branchId ? { _id: query.branchId } : {}),
  };

  const branches = await Branch.find(branchFilter)
    .select('name slug code currency facilities address checkInTime checkOutTime')
    .sort({ name: 1 })
    .lean();

  const branchIds = branches.map((b) => b._id);
  const serviceFilter = {
    branch: query.branchId ? query.branchId : { $in: branchIds },
    isAvailable: true,
    ...(query.category ? { category: query.category } : {}),
  };

  const items = await ServiceCatalogItem.find(serviceFilter)
    .populate('branch', 'name slug code currency')
    .sort({ category: 1, name: 1 })
    .lean();

  return { items, branches };
}

export async function submitContactEnquiry(req, payload) {
  let branch = null;
  if (payload.branchId) {
    branch = await Branch.findOne({ _id: payload.branchId, isDeleted: false, isActive: true })
      .select('name email slug')
      .lean();
    if (!branch) throw new NotFoundError('Selected branch not found');
  }

  const enquiry = await ContactEnquiry.create({
    branch: branch?._id || null,
    name: payload.name.trim(),
    email: payload.email.trim().toLowerCase(),
    phone: payload.phone?.trim() || '',
    subject: payload.subject.trim(),
    message: payload.message.trim(),
    ip: req.ip || '',
  });

  const globalSettings = await getEffectiveSettings(branch?._id || null);
  const supportEmail =
    branch?.email ||
    globalSettings.resolved?.['general.supportEmail'] ||
    'concierge@luxurystay.example';

  await sendMail({
    to: supportEmail,
    subject: `[Website Enquiry] ${enquiry.subject} — ${branch?.name || 'LuxuryStay'}`,
    html: renderContactEnquiryEmail({
      name: enquiry.name,
      email: enquiry.email,
      phone: enquiry.phone,
      branchName: branch?.name || 'General Concierge',
      subject: enquiry.subject,
      message: enquiry.message,
    }),
  }).catch(() => null);

  await audit(req, 'public.contact_enquiry', 'ContactEnquiry', null, {
    branch: branch ? String(branch._id) : null,
    subject: enquiry.subject,
  });

  return { enquiry: enquiry.toObject() };
}

export async function searchPublicAvailability(query) {
  const {
    branchId,
    checkIn,
    checkOut,
    adults = 2,
    children = 0,
    promoCode,
    sort = 'featured',
  } = query;

  const branch = await Branch.findOne({ _id: branchId, isDeleted: false, isActive: true })
    .select('name slug code timezone currency checkInTime checkOutTime')
    .lean();
  if (!branch) throw new NotFoundError('Active branch not found');

  const tz = branch.timezone || 'UTC';
  let nights = 0;
  let nightDates = [];
  try {
    nights = countNights(checkIn, checkOut, tz);
    nightDates = getNightDates(checkIn, checkOut, tz);
  } catch {
    throw new ValidationError('Invalid check-in or check-out date', [
      { field: 'checkIn', message: 'Enter valid check-in and check-out dates' },
    ]);
  }

  if (nights < 1) {
    throw new ValidationError('Check-out date must be at least 1 night after check-in date', [
      { field: 'checkOut', message: 'Check-out must be after check-in' },
    ]);
  }

  const checkInDay = nightDates[0];
  const todayDay = toBranchCalendarDay(new Date(), tz);
  if (checkInDay.getTime() < todayDay.getTime()) {
    throw new ValidationError('Check-in date cannot be in the past', [
      { field: 'checkIn', message: 'Check-in date cannot be in the past' },
    ]);
  }

  const settingsRes = await getEffectiveSettings(branchId);
  const settings = settingsRes.resolved || {};
  const minStay = settings['booking.minStayNights'] ?? 1;
  const maxStay = settings['booking.maxStayNights'] ?? 30;
  const maxAdvance = settings['booking.advanceBookingDays'] ?? 365;

  if (nights < minStay) {
    throw new ValidationError(`Minimum stay is ${minStay} night(s)`, [
      { field: 'checkOut', message: `Minimum ${minStay} night(s) required` },
    ]);
  }
  if (nights > maxStay) {
    throw new ValidationError(`Maximum stay is ${maxStay} night(s)`, [
      { field: 'checkOut', message: `Maximum ${maxStay} night(s) allowed` },
    ]);
  }
  const advanceDays = countNights(todayDay, checkInDay, tz);
  if (advanceDays > maxAdvance) {
    throw new ValidationError(`Reservations can be booked up to ${maxAdvance} days in advance`, [
      { field: 'checkIn', message: `Exceeds ${maxAdvance}-day booking window` },
    ]);
  }

  const [availability, ratePlans] = await Promise.all([
    searchRoomTypeAvailability({ branchId, checkIn, checkOut, adults, children }),
    RatePlan.find({ branch: branchId, isActive: true })
      .populate('policyTemplate', 'name type freeCancelHours penaltyType penaltyValue description')
      .populate('depositPolicyTemplate', 'name type depositPercent feeMinor description')
      .sort({ isDefault: -1, name: 1 })
      .lean(),
  ]);

  let promoStatus = null;
  let activePromoCode = null;
  if (promoCode && promoCode.trim()) {
    const check = await pricingService.validatePromo({
      branchId,
      code: promoCode,
      nights,
      subtotalMinor: 1_000_000,
    });
    promoStatus = {
      code: promoCode.trim().toUpperCase(),
      valid: check.valid,
      reason: check.reason || (check.valid ? 'Promo code applied' : 'Promo code not eligible'),
      reasonCode: check.reasonCode || null,
    };
    if (check.valid) activePromoCode = check.promo.code;
  }

  const candidatePlans = ratePlans.length > 0 ? ratePlans : [null];
  const enrichedRoomTypes = [];

  for (const entry of availability.roomTypes) {
    const rt = entry.roomType;
    let isBlackout = false;

    const settledPlans = await Promise.all(
      candidatePlans.map(async (plan) => {
        if (plan?.eligibility?.requireCorporateCode) return null;
        if (plan?.eligibility?.loyaltyTiers?.length > 0) return null;

        try {
          const quote = await pricingService.quote({
            branchId,
            roomTypeId: rt._id,
            ratePlanId: plan ? plan._id : null,
            checkIn,
            checkOut,
            adults,
            children,
            quantity: 1,
            promoCode: activePromoCode,
          });
          return {
            ratePlan: plan
              ? {
                  _id: String(plan._id),
                  name: plan.name,
                  code: plan.code,
                  planCategory: plan.planCategory,
                  mealPlan: plan.mealPlan,
                  refundable: plan.refundable,
                  description: plan.description,
                  isDefault: plan.isDefault,
                }
              : {
                  _id: null,
                  name: 'Standard Flexible Rate',
                  code: 'STD',
                  planCategory: 'Flexible',
                  mealPlan: 'RoomOnly',
                  refundable: true,
                  description: 'Standard nightly suite rate.',
                  isDefault: true,
                },
            eligible: true,
            nightlyAverageMinor: Math.round(quote.totals.netSubtotalMinor / nights),
            grandTotalMinor: quote.totals.grandTotalMinor,
            depositDueMinor: quote.depositDueMinor,
            totals: quote.totals,
            discounts: quote.discounts,
            taxes: quote.taxes,
            serviceCharges: quote.serviceCharges,
            nightlyBreakdown: quote.nightlyBreakdown,
            cancellationPolicy: quote.cancellationPolicy,
            depositPolicy: quote.depositPolicy,
          };
        } catch (err) {
          const msg = err?.message || 'Rate unavailable for selected dates';
          if (/blackout/i.test(msg)) {
            isBlackout = true;
            return null;
          }
          if (plan && err instanceof ValidationError) {
            return {
              ratePlan: {
                _id: String(plan._id),
                name: plan.name,
                code: plan.code,
                mealPlan: plan.mealPlan,
                refundable: plan.refundable,
              },
              eligible: false,
              ineligibleReason: msg,
            };
          }
          return null;
        }
      })
    );

    const planOptions = settledPlans.filter(Boolean);
    const eligiblePrices = planOptions.filter((p) => p.eligible).map((p) => p.grandTotalMinor);
    const startingTotalMinor =
      eligiblePrices.length > 0 ? Math.min(...eligiblePrices) : rt.baseRateMinor * nights;
    const startingNightlyMinor = Math.round(startingTotalMinor / nights);

    enrichedRoomTypes.push({
      roomType: rt,
      totalRooms: entry.totalRooms,
      availableCount: isBlackout ? 0 : entry.availableCount,
      isBlackout,
      startingTotalMinor,
      startingNightlyMinor,
      ratePlanOptions: planOptions,
    });
  }

  const sorters = {
    featured: (a, b) => (a.roomType.sortOrder || 0) - (b.roomType.sortOrder || 0),
    'price-asc': (a, b) => a.startingTotalMinor - b.startingTotalMinor,
    'price-desc': (a, b) => b.startingTotalMinor - a.startingTotalMinor,
    'remaining-desc': (a, b) => b.availableCount - a.availableCount,
    'size-desc': (a, b) => (b.roomType.sizeSqm || 0) - (a.roomType.sizeSqm || 0),
  };
  enrichedRoomTypes.sort(sorters[sort] || sorters.featured);

  const hasAvailable = enrichedRoomTypes.some((r) => r.availableCount > 0);
  const alternativeDates = [];

  if (!hasAvailable) {
    const baseInMs = checkInDay.getTime();
    for (let shift = 1; shift <= 14 && alternativeDates.length < 3; shift += 1) {
      const altIn = new Date(baseInMs + shift * 86_400_000).toISOString().slice(0, 10);
      const altOut = new Date(baseInMs + (shift + nights) * 86_400_000).toISOString().slice(0, 10);
      const altAvail = await searchRoomTypeAvailability({
        branchId,
        checkIn: altIn,
        checkOut: altOut,
        adults,
        children,
      });
      const openTypes = altAvail.roomTypes.filter((r) => r.availableCount > 0);
      if (openTypes.length > 0) {
        alternativeDates.push({
          checkIn: altIn,
          checkOut: altOut,
          nights,
          availableRoomTypesCount: openTypes.length,
          totalRoomsRemaining: openTypes.reduce((sum, r) => sum + r.availableCount, 0),
          minNightlyMinor: Math.min(...openTypes.map((r) => r.roomType.baseRateMinor)),
        });
      }
    }
  }

  return {
    branch,
    checkIn: checkInDay.toISOString().slice(0, 10),
    checkOut: toBranchCalendarDay(checkOut, tz).toISOString().slice(0, 10),
    nights,
    adults,
    children,
    promoStatus,
    roomTypes: enrichedRoomTypes,
    hasAvailable,
    alternativeDates,
  };
}

export async function createPublicHold(payload) {
  const branch = await Branch.findOne({
    _id: payload.branchId,
    isDeleted: false,
    isActive: true,
  }).lean();
  if (!branch) throw new NotFoundError('Active branch not found');

  const settingsRes = await getEffectiveSettings(branch._id);
  const settings = settingsRes.resolved || {};
  const quantity = Number(payload.quantity || 1);

  const quoted = await validateStayAndQuoteLines({
    branch,
    settings,
    checkIn: payload.checkIn,
    checkOut: payload.checkOut,
    linesInput: [
      {
        roomTypeId: payload.roomTypeId,
        quantity,
        ratePlanId: payload.ratePlanId || null,
        adults: Number(payload.adults || 2),
        children: Number(payload.children || 0),
      },
    ],
  });

  await ensureAllocationsForNights({
    branchId: branch._id,
    roomTypeIds: quoted.roomTypeIds,
    nightDates: quoted.nightDates,
    overbookingBuffer: settings['booking.overbookingBuffer'] ?? 0,
  });

  const holdMinutes = settings['booking.holdMinutes'] ?? 15;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + holdMinutes * 60_000);
  const rawHoldToken = crypto.randomBytes(24).toString('hex');
  const tokenHash = hashToken(rawHoldToken);

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await reserveLinesInventory({
        branchId: branch._id,
        lines: quoted.linesForModel,
        nightDates: quoted.nightDates,
        field: 'held',
        session,
      });

      await InventoryHold.create(
        [
          {
            branch: branch._id,
            roomType: payload.roomTypeId,
            dates: quoted.nightDates,
            quantity,
            sessionToken: tokenHash,
            booking: null,
            status: 'Active',
            expiresAt,
          },
        ],
        { session }
      );
    });
  } finally {
    await session.endSession();
  }

  return {
    hold: {
      holdToken: rawHoldToken,
      expiresAt,
      holdMinutes,
      branchId: String(branch._id),
      roomTypeId: String(payload.roomTypeId),
      checkIn: quoted.checkInDay.toISOString().slice(0, 10),
      checkOut: quoted.checkOutDay.toISOString().slice(0, 10),
      nights: quoted.nights,
      quantity,
      status: 'Active',
    },
  };
}

export async function getPublicHold(holdToken) {
  const tokenHash = hashToken(String(holdToken));
  const hold = await InventoryHold.findOne({ sessionToken: tokenHash }).lean();
  if (!hold) throw new NotFoundError('Reservation hold not found');

  const now = new Date();
  const isExpired =
    hold.status === 'Expired' || new Date(hold.expiresAt).getTime() <= now.getTime();
  if (isExpired && hold.status === 'Active') {
    return {
      hold: {
        ...hold,
        status: 'Expired',
        expired: true,
      },
    };
  }
  return {
    hold: {
      ...hold,
      expired: hold.status === 'Expired',
    },
  };
}

export async function releasePublicHold(holdToken) {
  const tokenHash = hashToken(String(holdToken));
  const hold = await InventoryHold.findOne({ sessionToken: tokenHash, booking: null });
  if (!hold || hold.status !== 'Active') {
    return { released: false };
  }

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const h = await InventoryHold.findOneAndUpdate(
        { _id: hold._id, status: 'Active', booking: null },
        { $set: { status: 'Released' } },
        { session, new: true }
      );
      if (!h) return;

      await RoomAllocation.updateMany(
        {
          branch: h.branch,
          roomType: h.roomType,
          date: { $in: h.dates || [] },
          held: { $gte: h.quantity },
        },
        { $inc: { held: -h.quantity } },
        { session }
      );
    });
  } finally {
    await session.endSession();
  }

  return { released: true };
}

async function recordBookingConsents(req, guestId, consents, now = new Date()) {
  if (!guestId || !consents) return;
  const rows = [];
  if (consents.termsAccepted !== undefined) {
    rows.push({
      guest: guestId,
      user: req.user?.id || null,
      purpose: 'TermsOfStay',
      granted: Boolean(consents.termsAccepted),
      source: 'Booking',
      ip: req?.ip || '',
      userAgent: String(req?.headers?.['user-agent'] || '').slice(0, 300),
      recordedAt: now,
    });
    rows.push({
      guest: guestId,
      user: req.user?.id || null,
      purpose: 'PrivacyPolicy',
      granted: Boolean(consents.termsAccepted),
      source: 'Booking',
      ip: req?.ip || '',
      userAgent: String(req?.headers?.['user-agent'] || '').slice(0, 300),
      recordedAt: now,
    });
  }
  if (consents.marketingEmail !== undefined) {
    rows.push({
      guest: guestId,
      user: req.user?.id || null,
      purpose: 'MarketingEmail',
      granted: Boolean(consents.marketingEmail),
      source: 'Booking',
      ip: req?.ip || '',
      userAgent: String(req?.headers?.['user-agent'] || '').slice(0, 300),
      recordedAt: now,
    });
  }
  if (rows.length > 0) {
    await ConsentRecord.create(rows);
  }
}

async function resolvePublicGuest(req, contact) {
  if (req.user?.roleName === 'Guest' && req.user.guestProfile) {
    const guest = await GuestProfile.findById(req.user.guestProfile);
    if (!guest || guest.isDeleted) throw new NotFoundError('Guest profile not found');
    return guest;
  }

  const email = contact.email.trim().toLowerCase();
  let guest = await GuestProfile.findOne({ email, isDeleted: false });
  if (guest) {
    return guest;
  }

  guest = await GuestProfile.create({
    firstName: contact.firstName.trim(),
    lastName: contact.lastName.trim(),
    email,
    phone: contact.phone.trim(),
  });
  return guest;
}

export async function createOrUpdatePublicBooking(req, payload) {
  const branch = await Branch.findOne({
    _id: payload.branchId,
    isDeleted: false,
    isActive: true,
  }).lean();
  if (!branch) throw new NotFoundError('Active branch not found');

  const guest = await resolvePublicGuest(req, payload.contact);
  if (guest.doNotRent) {
    throw new ForbiddenError('Reservation blocked: guest profile is restricted from booking');
  }

  const settingsRes = await getEffectiveSettings(branch._id);
  const settings = settingsRes.resolved || {};
  const now = new Date();
  const quantity = Number(payload.quantity || 1);

  const quoted = await validateStayAndQuoteLines({
    branch,
    settings,
    checkIn: payload.checkIn,
    checkOut: payload.checkOut,
    linesInput: [
      {
        roomTypeId: payload.roomTypeId,
        quantity,
        ratePlanId: payload.ratePlanId || null,
        adults: Number(payload.adults || 2),
        children: Number(payload.children || 0),
      },
    ],
    promoCode: payload.promoCode || null,
    loyaltyTier: guest.vipTier !== 'None' ? guest.vipTier : null,
    guestId: guest._id,
    extras: payload.extras || [],
    now,
  });

  if (payload.holdToken) {
    const tokenHash = hashToken(String(payload.holdToken));
    const existingHold = await InventoryHold.findOne({ sessionToken: tokenHash });
    if (!existingHold) {
      throw new NotFoundError('Your reservation hold was not found; please select a suite again');
    }
    if (
      existingHold.status === 'Expired' ||
      new Date(existingHold.expiresAt).getTime() <= now.getTime()
    ) {
      throw new ConflictError('Your reservation hold has expired; please restart your search');
    }
    if (existingHold.status === 'Converted') {
      throw new ConflictError('This reservation has already been confirmed');
    }

    if (existingHold.booking) {
      const bookingDoc = await Booking.findById(existingHold.booking).select(
        '+publicAccessTokenHash'
      );
      if (!bookingDoc || bookingDoc.isDeleted) {
        throw new NotFoundError('Held reservation not found');
      }
      if (bookingDoc.status !== 'Pending') {
        throw new ConflictError(`Reservation is already ${bookingDoc.status}`);
      }
      if (
        bookingDoc.holdExpiresAt &&
        new Date(bookingDoc.holdExpiresAt).getTime() <= now.getTime()
      ) {
        throw new ConflictError('Your reservation hold has expired; please restart your search');
      }

      bookingDoc.lines = quoted.linesForModel;
      bookingDoc.promoCode = quoted.resolvedPromoId || null;
      bookingDoc.priceSnapshot = quoted.priceSnapshot;
      bookingDoc.extras = quoted.extras || [];
      bookingDoc.specialRequests = payload.specialRequests || '';
      bookingDoc.contact = {
        firstName: payload.contact.firstName.trim(),
        lastName: payload.contact.lastName.trim(),
        email: payload.contact.email.trim().toLowerCase(),
        phone: payload.contact.phone.trim(),
      };
      if (payload.consents) {
        bookingDoc.consents = {
          termsAcceptedAt: payload.consents.termsAccepted
            ? now
            : bookingDoc.consents?.termsAcceptedAt || null,
          marketingEmail: Boolean(payload.consents.marketingEmail),
        };
      }
      bookingDoc.paymentMethod = payload.paymentMethod || bookingDoc.paymentMethod;
      const rawBookingToken = crypto.randomBytes(24).toString('hex');
      bookingDoc.publicAccessTokenHash = hashToken(rawBookingToken);
      await bookingDoc.save();
      await recordBookingConsents(req, guest._id, payload.consents, now);

      const populated = await getBookingPopulated(bookingDoc._id);
      return { booking: populated, publicAccessToken: rawBookingToken };
    }

    const holdMatches =
      String(existingHold.branch) === String(branch._id) &&
      String(existingHold.roomType) === String(payload.roomTypeId) &&
      existingHold.quantity === quantity &&
      existingHold.dates.length === quoted.nightDates.length &&
      existingHold.dates.every((d, idx) => d.getTime() === quoted.nightDates[idx].getTime());

    if (!holdMatches) {
      throw new ConflictError(
        'Selected dates or room no longer match your active hold; please restart your search'
      );
    }

    const rawBookingToken = crypto.randomBytes(24).toString('hex');
    const yr = shortYear(now);
    const session = await mongoose.startSession();
    let createdBooking = null;

    try {
      await session.withTransaction(async () => {
        const [reference, masterFolioRef] = await Promise.all([
          nextSequence('LS', { padLength: 6, year: yr }),
          nextSequence('FOL', { padLength: 6, year: yr }),
        ]);

        const [bookingDoc] = await Booking.create(
          [
            {
              reference,
              masterFolioRef,
              branch: branch._id,
              guest: guest._id,
              lines: quoted.linesForModel,
              checkIn: quoted.checkInDay,
              checkOut: quoted.checkOutDay,
              nights: quoted.nights,
              adults: quoted.totalAdults,
              children: quoted.totalChildren,
              promoCode: quoted.resolvedPromoId || null,
              priceSnapshot: quoted.priceSnapshot,
              extras: quoted.extras || [],
              consents: {
                termsAcceptedAt: payload.consents?.termsAccepted ? now : null,
                marketingEmail: Boolean(payload.consents?.marketingEmail),
              },
              publicAccessTokenHash: hashToken(rawBookingToken),
              status: 'Pending',
              statusHistory: [
                {
                  toStatus: 'Pending',
                  changedBy: req.user?.id || null,
                  reason: 'Online reservation hold placed',
                  changedAt: now,
                },
              ],
              specialRequests: payload.specialRequests || '',
              contact: {
                firstName: payload.contact.firstName.trim(),
                lastName: payload.contact.lastName.trim(),
                email: payload.contact.email.trim().toLowerCase(),
                phone: payload.contact.phone.trim(),
              },
              paymentMethod: payload.paymentMethod || 'Card',
              guaranteeType: 'None',
              holdExpiresAt: existingHold.expiresAt,
              source: 'Web',
              createdBy: req.user?.id || null,
            },
          ],
          { session }
        );

        await InventoryHold.updateOne(
          { _id: existingHold._id },
          { $set: { booking: bookingDoc._id } },
          { session }
        );

        createdBooking = bookingDoc;
      });
    } finally {
      await session.endSession();
    }

    await recordBookingConsents(req, guest._id, payload.consents, now);

    await audit(
      req,
      'public.booking_create',
      'Booking',
      null,
      {
        reference: createdBooking.reference,
        branch: String(branch._id),
        grandTotalMinor: createdBooking.priceSnapshot.grandTotalMinor,
      },
      String(createdBooking._id)
    );

    await recordBookingConsents(req, guest._id, payload.consents, now);
    await audit(
      req,
      'public.booking_create',
      'Booking',
      null,
      {
        reference: createdBooking.reference,
        branch: String(branch._id),
        grandTotalMinor: createdBooking.priceSnapshot.grandTotalMinor,
      },
      String(createdBooking._id)
    );

    const populated = await getBookingPopulated(createdBooking._id);
    return { booking: populated, publicAccessToken: rawBookingToken };
  }

  await ensureAllocationsForNights({
    branchId: branch._id,
    roomTypeIds: quoted.roomTypeIds,
    nightDates: quoted.nightDates,
    overbookingBuffer: settings['booking.overbookingBuffer'] ?? 0,
  });

  const holdMinutes = settings['booking.holdMinutes'] ?? 15;
  const holdExpiresAt = new Date(now.getTime() + holdMinutes * 60_000);
  const yr = shortYear(now);
  const rawBookingToken = crypto.randomBytes(24).toString('hex');
  const rawHoldToken = crypto.randomBytes(24).toString('hex');

  const session = await mongoose.startSession();
  let createdBooking = null;

  try {
    await session.withTransaction(async () => {
      await reserveLinesInventory({
        branchId: branch._id,
        lines: quoted.linesForModel,
        nightDates: quoted.nightDates,
        field: 'held',
        session,
      });

      const [reference, masterFolioRef] = await Promise.all([
        nextSequence('LS', { padLength: 6, year: yr }),
        nextSequence('FOL', { padLength: 6, year: yr }),
      ]);

      const [bookingDoc] = await Booking.create(
        [
          {
            reference,
            masterFolioRef,
            branch: branch._id,
            guest: guest._id,
            lines: quoted.linesForModel,
            checkIn: quoted.checkInDay,
            checkOut: quoted.checkOutDay,
            nights: quoted.nights,
            adults: quoted.totalAdults,
            children: quoted.totalChildren,
            promoCode: quoted.resolvedPromoId || null,
            priceSnapshot: quoted.priceSnapshot,
            extras: quoted.extras || [],
            consents: {
              termsAcceptedAt: payload.consents?.termsAccepted ? now : null,
              marketingEmail: Boolean(payload.consents?.marketingEmail),
            },
            publicAccessTokenHash: hashToken(rawBookingToken),
            status: 'Pending',
            statusHistory: [
              {
                toStatus: 'Pending',
                changedBy: req.user?.id || null,
                reason: 'Online reservation hold placed',
                changedAt: now,
              },
            ],
            specialRequests: payload.specialRequests || '',
            contact: {
              firstName: payload.contact.firstName.trim(),
              lastName: payload.contact.lastName.trim(),
              email: payload.contact.email.trim().toLowerCase(),
              phone: payload.contact.phone.trim(),
            },
            paymentMethod: payload.paymentMethod || 'Card',
            guaranteeType: 'None',
            holdExpiresAt,
            source: 'Web',
            createdBy: req.user?.id || null,
          },
        ],
        { session }
      );

      await InventoryHold.create(
        [
          {
            branch: branch._id,
            roomType: payload.roomTypeId,
            dates: quoted.nightDates,
            quantity,
            sessionToken: hashToken(rawHoldToken),
            booking: bookingDoc._id,
            status: 'Active',
            expiresAt: holdExpiresAt,
          },
        ],
        { session }
      );

      createdBooking = bookingDoc;
    });
  } finally {
    await session.endSession();
  }

  await recordBookingConsents(req, guest._id, payload.consents, now);
  await audit(
    req,
    'public.booking_create',
    'Booking',
    null,
    {
      reference: createdBooking.reference,
      branch: String(branch._id),
      grandTotalMinor: createdBooking.priceSnapshot.grandTotalMinor,
    },
    String(createdBooking._id)
  );

  const populated = await getBookingPopulated(createdBooking._id);
  return { booking: populated, publicAccessToken: rawBookingToken, holdToken: rawHoldToken };
}

export async function getPublicBooking(req, bookingId) {
  await authorizePublicBooking(req, bookingId);
  const booking = await getBookingPopulated(bookingId);
  return { booking };
}

export async function updatePublicBooking(req, bookingId, payload) {
  await authorizePublicBooking(req, bookingId);
  const existing = await Booking.findById(bookingId);
  if (!existing || existing.isDeleted) throw new NotFoundError('Reservation not found');
  if (existing.status !== 'Pending') {
    throw new ConflictError(`Cannot modify booking in ${existing.status} status`);
  }
  const now = new Date();
  if (existing.holdExpiresAt && new Date(existing.holdExpiresAt).getTime() <= now.getTime()) {
    throw new ConflictError('Your reservation hold has expired; please restart your search');
  }

  const branch = await Branch.findById(existing.branch).lean();
  const settingsRes = await getEffectiveSettings(existing.branch);
  const settings = settingsRes.resolved || {};
  const guest = await GuestProfile.findById(existing.guest).lean();

  const linesInput = existing.lines.map((l) => ({
    roomTypeId: String(l.roomType),
    quantity: l.quantity,
    ratePlanId:
      payload.ratePlanId !== undefined
        ? payload.ratePlanId
          ? String(payload.ratePlanId)
          : null
        : l.ratePlan
          ? String(l.ratePlan)
          : null,
    adults: l.adults ?? existing.adults,
    children: l.children ?? existing.children,
  }));

  const quoted = await validateStayAndQuoteLines({
    branch,
    settings,
    checkIn: existing.checkIn,
    checkOut: existing.checkOut,
    linesInput,
    promoCode: payload.promoCode !== undefined ? payload.promoCode : null,
    loyaltyTier: guest?.vipTier && guest.vipTier !== 'None' ? guest.vipTier : null,
    guestId: existing.guest,
    extras:
      payload.extras !== undefined
        ? payload.extras
        : (existing.extras || []).map((e) => ({ code: e.code, quantity: e.quantity })),
    now,
  });

  existing.lines = quoted.linesForModel;
  if (payload.promoCode !== undefined) existing.promoCode = quoted.resolvedPromoId || null;
  existing.priceSnapshot = quoted.priceSnapshot;
  existing.extras = quoted.extras || [];
  if (payload.specialRequests !== undefined) existing.specialRequests = payload.specialRequests;
  if (payload.contact) {
    existing.contact = {
      firstName: payload.contact.firstName.trim(),
      lastName: payload.contact.lastName.trim(),
      email: payload.contact.email.trim().toLowerCase(),
      phone: payload.contact.phone.trim(),
    };
  }
  if (payload.consents) {
    existing.consents = {
      termsAcceptedAt: payload.consents.termsAccepted
        ? now
        : existing.consents?.termsAcceptedAt || null,
      marketingEmail:
        payload.consents.marketingEmail !== undefined
          ? Boolean(payload.consents.marketingEmail)
          : Boolean(existing.consents?.marketingEmail),
    };
  }
  await existing.save();

  return { booking: await getBookingPopulated(existing._id) };
}

async function runPostConfirmationSideEffects({ req, booking, termsAccepted, marketingEmail }) {
  const now = new Date();
  const update = {};
  if (termsAccepted && !booking.consents?.termsAcceptedAt) {
    update['consents.termsAcceptedAt'] = now;
  }
  if (marketingEmail !== undefined) {
    update['consents.marketingEmail'] = Boolean(marketingEmail);
  }
  if (Object.keys(update).length > 0) {
    await Booking.updateOne({ _id: booking._id }, { $set: update });
  }

  const guestId = booking.guest?._id || booking.guest;
  if (guestId) {
    const records = [];
    if (termsAccepted || booking.consents?.termsAcceptedAt) {
      records.push({
        guest: guestId,
        purpose: 'TermsOfStay',
        granted: true,
        source: 'Web',
        ip: req.ip || '',
        recordedAt: now,
      });
    }
    if (marketingEmail !== undefined) {
      records.push({
        guest: guestId,
        purpose: 'MarketingEmail',
        granted: Boolean(marketingEmail),
        source: 'Web',
        ip: req.ip || '',
        recordedAt: now,
      });
    }
    if (records.length > 0) {
      await ConsentRecord.insertMany(records).catch(() => null);
    }
  }

  let accountInvitation = { invited: false };
  if (!req.user && guestId && !booking.accountInviteSentAt) {
    const guestDoc = await GuestProfile.findById(guestId);
    if (guestDoc) {
      accountInvitation = await inviteGuestAccountIfNeeded({
        guestProfile: guestDoc,
        booking,
        branchName: booking.branch?.name,
        req,
      }).catch(() => ({ invited: false }));

      if (accountInvitation.invited) {
        await Booking.updateOne({ _id: booking._id }, { $set: { accountInviteSentAt: now } });
      }
    }
  }

  return accountInvitation;
}

export async function confirmPublicBookingPayAtHotel(req, bookingId, payload) {
  const authBooking = await authorizePublicBooking(req, bookingId);
  if (!payload.termsAccepted && !authBooking.consents?.termsAcceptedAt) {
    throw new ValidationError('Please accept the booking terms and cancellation policy', [
      { field: 'termsAccepted', message: 'You must accept the terms and policies' },
    ]);
  }

  const confirmed = await confirmBookingFromPayment({
    bookingId,
    method: 'PayAtHotel',
    guaranteeType: 'PayAtHotel',
    paidMinor: 0,
    actorUserId: req.user?.id || null,
    req,
  });

  const accountInvitation = await runPostConfirmationSideEffects({
    req,
    booking: confirmed,
    termsAccepted: payload.termsAccepted,
    marketingEmail: payload.marketingEmail,
  });

  return { booking: await getBookingPopulated(confirmed._id), accountInvitation };
}

export async function createPublicPaymentIntent(req, payload) {
  const authBooking = await authorizePublicBooking(req, payload.bookingId);
  if (payload.termsAccepted) {
    await Booking.updateOne(
      { _id: authBooking._id },
      {
        $set: {
          'consents.termsAcceptedAt': new Date(),
          ...(payload.marketingEmail !== undefined
            ? { 'consents.marketingEmail': Boolean(payload.marketingEmail) }
            : {}),
        },
      }
    );
  }
  return paymentService.createPaymentIntent(req, payload, { allowPublicAccess: true });
}

export async function getPublicPaymentIntent(req, intentId) {
  const { intent } = await paymentService.getPaymentIntentById(req, intentId, {
    allowPublicAccess: true,
  });
  if (!intent.booking) {
    throw new NotFoundError('Reservation linked to payment intent not found');
  }
  await authorizePublicBooking(req, intent.booking);
  return { intent };
}

export async function confirmPublicPaymentIntent(req, intentId, payload) {
  const { intent } = await paymentService.getPaymentIntentById(req, intentId, {
    allowPublicAccess: true,
  });
  if (!intent.booking) {
    throw new NotFoundError('Reservation linked to payment intent not found');
  }
  const authBooking = await authorizePublicBooking(req, intent.booking);
  if (
    authBooking.status === 'Pending' &&
    authBooking.holdExpiresAt &&
    new Date(authBooking.holdExpiresAt).getTime() <= Date.now()
  ) {
    throw new ConflictError('Reservation hold has expired; please start a new reservation');
  }
  if (!payload.termsAccepted && !authBooking.consents?.termsAcceptedAt) {
    throw new ValidationError('Please accept the booking terms and cancellation policy', [
      { field: 'termsAccepted', message: 'You must accept the terms and policies' },
    ]);
  }

  const result = await paymentService.confirmPaymentIntent(req, intentId, payload, {
    allowPublicAccess: true,
  });

  let accountInvitation = { invited: false };
  if (result.intent?.status === 'Succeeded' && result.booking) {
    accountInvitation = await runPostConfirmationSideEffects({
      req,
      booking: result.booking,
      termsAccepted: payload.termsAccepted ?? true,
      marketingEmail: payload.marketingEmail,
    });
    result.booking = await getBookingPopulated(result.booking._id);
  }

  return { ...result, accountInvitation };
}

export async function getPublicBookingIcs(req, bookingId) {
  await authorizePublicBooking(req, bookingId);
  const booking = await getBookingPopulated(bookingId);
  const addr = booking.branch?.address;
  const branchAddress = addr
    ? [addr.line1, addr.city, addr.country].filter(Boolean).join(', ')
    : booking.branch?.name;
  const guestName =
    `${booking.contact?.firstName || booking.guest?.firstName || 'Guest'} ${booking.contact?.lastName || booking.guest?.lastName || ''}`.trim();

  const ics = buildReservationIcs({
    reference: booking.reference,
    branchName: booking.branch?.name || 'LuxuryStay Hospitality',
    branchAddress,
    checkIn: booking.checkIn,
    checkOut: booking.checkOut,
    checkInTime: booking.branch?.checkInTime || '14:00',
    checkOutTime: booking.branch?.checkOutTime || '12:00',
    guestName,
    status: booking.status === 'Cancelled' ? 'CANCELLED' : 'CONFIRMED',
  });

  return { reference: booking.reference, ics };
}
