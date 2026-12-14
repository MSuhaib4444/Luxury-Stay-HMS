import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Booking, Branch, Feedback, FeedbackRequestToken, Role, User } from '../models/index.js';
import { env } from '../config/env.js';
import { DOMAIN_EVENTS, emitDomainEvent } from '../events/domainEvents.js';
import { emitToBranch, getIO } from '../sockets/index.js';
import { audit } from '../utils/audit.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { hashToken } from '../utils/password.js';
import { analyzeFeedbackText } from './feedbackSentiment.service.js';
import { sendMail } from './mail.service.js';
import { resolveBranchForRequest } from './roomType.service.js';
import { nextSequence } from './sequence.service.js';
import { getSetting } from './settings.service.js';

const CATEGORY_LABELS = [
  { key: 'cleanliness', label: 'Cleanliness' },
  { key: 'staff', label: 'Staff & Service' },
  { key: 'comfort', label: 'Comfort' },
  { key: 'food', label: 'Dining & Food' },
  { key: 'value', label: 'Value' },
  { key: 'location', label: 'Location' },
];

function emitFeedbackRealtime(branchId, eventName, payload) {
  try {
    getIO();
    emitToBranch(String(branchId), eventName, payload);
  } catch {
    // ignore
  }
}

function normalizeCategoryRatings(raw = {}) {
  if (!raw || typeof raw !== 'object') return undefined;
  const out = {};
  const map = {
    cleanliness: raw.cleanliness,
    staff: raw.staff ?? raw.service,
    comfort: raw.comfort,
    food: raw.food ?? raw.dining,
    value: raw.value,
    location: raw.location,
  };
  for (const [k, v] of Object.entries(map)) {
    if (v != null && v !== '') out[k] = Number(v);
  }
  return Object.keys(out).length ? out : undefined;
}

function inferDepartmentFromFeedback({ department, categoryRatings, negativeThemes = [] }) {
  if (department && department !== 'General') return department;
  const lowest = Object.entries(categoryRatings || {}).sort((a, b) => a[1] - b[1])[0];
  if (lowest && lowest[1] <= 3) {
    if (lowest[0] === 'cleanliness') return 'Housekeeping';
    if (lowest[0] === 'food') return 'Kitchen';
    if (lowest[0] === 'staff') return 'FrontDesk';
    if (lowest[0] === 'comfort') return 'Maintenance';
  }
  if (negativeThemes.includes('Cleanliness')) return 'Housekeeping';
  if (negativeThemes.includes('Dining & Breakfast')) return 'Kitchen';
  if (negativeThemes.includes('Maintenance & Upkeep')) return 'Maintenance';
  if (negativeThemes.includes('Check-In & Speed')) return 'FrontDesk';
  return 'General';
}

async function resolveDefaultManager(branchId) {
  const mgrRole = await Role.findOne({ slug: 'branch-manager' }).select('_id').lean();
  if (!mgrRole) return null;
  const user = await User.findOne({
    role: mgrRole._id,
    branches: branchId,
    status: 'Active',
    isDeleted: { $ne: true },
  })
    .select('_id')
    .lean();
  return user?._id || null;
}

export async function applyLowRatingComplaintIfNeeded(feedbackDoc) {
  const threshold = Number(
    (await getSetting('feedback.lowRatingThreshold', feedbackDoc.branch)) ?? 3
  );
  const slaHours = Number(
    (await getSetting('feedback.complaintSlaHours', feedbackDoc.branch)) ?? 24
  );

  if (Number(feedbackDoc.overallRating) > threshold) {
    return feedbackDoc;
  }

  const taskNumber = feedbackDoc.complaintTask?.taskNumber || (await nextSequence('CMP'));
  const dueAt = feedbackDoc.complaintTask?.dueAt || new Date(Date.now() + slaHours * 3_600_000);
  const priority = feedbackDoc.overallRating <= 1 ? 'Urgent' : 'High';
  const assignedTo =
    feedbackDoc.complaintTask?.assignedTo || (await resolveDefaultManager(feedbackDoc.branch));

  feedbackDoc.status = 'ActionRequired';
  feedbackDoc.followUpTask = `${taskNumber}: Follow up on ${feedbackDoc.overallRating}-star guest feedback`;
  feedbackDoc.complaintTask = {
    ...(feedbackDoc.complaintTask?.toObject?.() || feedbackDoc.complaintTask || {}),
    isComplaint: true,
    taskNumber,
    status:
      feedbackDoc.complaintTask?.status && feedbackDoc.complaintTask.status !== 'None'
        ? feedbackDoc.complaintTask.status
        : 'Open',
    priority,
    assignedTo,
    dueAt,
  };
  await feedbackDoc.save();

  emitFeedbackRealtime(feedbackDoc.branch, 'feedback:complaint_created', {
    feedbackId: String(feedbackDoc._id),
    taskNumber,
    overallRating: feedbackDoc.overallRating,
  });

  await emitDomainEvent(DOMAIN_EVENTS.FEEDBACK_LOW_RATING, {
    branchId: String(feedbackDoc.branch),
    feedbackId: String(feedbackDoc._id),
    bookingId: String(feedbackDoc.booking),
    guestId: String(feedbackDoc.guest),
    overallRating: feedbackDoc.overallRating,
    taskNumber,
    comment: feedbackDoc.comment || '',
    dueAt: dueAt.toISOString(),
  });

  return feedbackDoc;
}

async function populateFeedback(id) {
  return Feedback.findById(id)
    .populate('branch', 'name slug code timezone')
    .populate('guest', 'firstName lastName email vipTier')
    .populate('booking', 'reference checkIn checkOut status')
    .populate('room', 'roomNumber floor')
    .populate('roomType', 'name slug code')
    .populate('staffInvolved', 'firstName lastName email')
    .populate('moderatedBy', 'firstName lastName')
    .populate('managerResponse.respondedBy', 'firstName lastName')
    .populate('complaintTask.assignedTo', 'firstName lastName email')
    .populate('complaintTask.resolvedBy', 'firstName lastName')
    .lean();
}

export async function issueFeedbackTokenForBooking(
  bookingId,
  { expiresInDays = 14, sendEmail = true, req = null } = {}
) {
  const booking = await Booking.findById(bookingId).populate('guest').lean();
  if (!booking) throw new NotFoundError('Reservation not found');
  if (req?.user) {
    resolveBranchForRequest(req, booking.branch);
  }

  const branch = await Branch.findById(booking.branch).select('name address email').lean();
  const now = new Date();

  await FeedbackRequestToken.updateMany(
    { booking: booking._id, usedAt: null, expiresAt: { $gt: now } },
    { $set: { expiresAt: now } }
  );

  const rawToken = crypto.randomBytes(24).toString('hex');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(now.getTime() + Number(expiresInDays) * 86_400_000);
  const firstLine = booking.lines?.[0] || {};
  const roomId = firstLine.assignedRooms?.[0] || null;
  const roomTypeId = firstLine.roomType || null;
  const guestEmail = booking.guest?.email || booking.primaryGuestSnapshot?.email || '';

  const tokenRecord = await FeedbackRequestToken.create({
    branch: booking.branch,
    booking: booking._id,
    guest: booking.guest?._id || booking.guest,
    room: roomId,
    roomType: roomTypeId,
    tokenHash,
    expiresAt,
    emailSentTo: guestEmail,
    sentAt: now,
  });

  const baseUrl = (env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');
  const feedbackUrl = `${baseUrl}/feedback/${rawToken}`;

  if (sendEmail && guestEmail) {
    try {
      const guestName = booking.guest?.firstName || 'Valued Guest';
      await sendMail({
        to: guestEmail,
        subject: `How was your stay at ${branch?.name || 'LuxuryStay Hospitality'}? (${booking.reference})`,
        text: `Dear ${guestName}, thank you for staying with us (${booking.reference}). Share your reflections within ${expiresInDays} days: ${feedbackUrl}`,
        html: `
          <div style="font-family: Georgia, serif; color: #0E1A2B; max-width: 560px; margin: 0 auto; padding: 24px;">
            <p style="font-size: 11px; letter-spacing: 0.16em; text-transform: uppercase; color: #B58E4C;">LuxuryStay Hospitality</p>
            <h2 style="margin: 8px 0;">Reflections on Your Stay</h2>
            <p style="font-family: sans-serif; color: #3B4656; line-height: 1.6;">
              Dear ${guestName}, thank you for choosing ${branch?.name || 'our residence'} for stay <strong>${booking.reference}</strong>.
              We would be honoured to hear your thoughts in a brief 60-second review.
            </p>
            <p style="margin: 24px 0;">
              <a href="${feedbackUrl}" style="background:#B58E4C;color:#0E1A2B;padding:12px 22px;text-decoration:none;border-radius:6px;font-family:sans-serif;font-weight:600;">
                Share Your Feedback
              </a>
            </p>
            <p style="font-family:sans-serif;font-size:12px;color:#7B8594;">
              This personal invitation expires on ${expiresAt.toDateString()} and may be submitted once without signing in.
            </p>
          </div>
        `,
      });
    } catch (err) {
      logger.warn('Failed sending feedback email invitation', {
        bookingId: String(booking._id),
        error: err?.message,
      });
    }
  }

  await Booking.findByIdAndUpdate(booking._id, {
    $set: {
      'checkOutDetails.feedbackRequestSent': true,
      'checkOutDetails.feedbackRequestScheduledAt': now,
    },
  });

  if (req?.user) {
    await audit(
      req,
      'FEEDBACK_TOKEN_ISSUED',
      'FeedbackRequestToken',
      null,
      { bookingId: String(booking._id), expiresInDays },
      String(tokenRecord._id)
    );
  }

  return { tokenRecord: tokenRecord.toObject(), rawToken, feedbackUrl };
}

export async function verifyPublicFeedbackToken(rawToken) {
  const tokenHash = hashToken(String(rawToken || '').trim());
  const tokenDoc = await FeedbackRequestToken.findOne({ tokenHash })
    .populate('branch', 'name slug starRating address')
    .populate('booking', 'reference checkIn checkOut nights')
    .populate('guest', 'firstName')
    .populate('room', 'roomNumber')
    .populate('roomType', 'name')
    .lean();

  if (!tokenDoc) {
    throw new NotFoundError('This feedback invitation link is invalid');
  }
  if (tokenDoc.usedAt) {
    throw new ConflictError('Feedback has already been submitted for this stay');
  }
  if (new Date(tokenDoc.expiresAt) <= new Date()) {
    throw new BadRequestError('This feedback invitation link has expired');
  }

  const existing = await Feedback.findOne({
    booking: tokenDoc.booking?._id || tokenDoc.booking,
    sourceType: 'PostStay',
  })
    .select('_id')
    .lean();
  if (existing) {
    throw new ConflictError('Feedback has already been submitted for this stay');
  }

  return {
    branchName: tokenDoc.branch?.name || 'LuxuryStay Residence',
    branchSlug: tokenDoc.branch?.slug || '',
    bookingReference: tokenDoc.booking?.reference || '',
    checkIn: tokenDoc.booking?.checkIn || null,
    checkOut: tokenDoc.booking?.checkOut || null,
    nights: tokenDoc.booking?.nights || 1,
    guestFirstName: tokenDoc.guest?.firstName || 'Guest',
    roomNumber: tokenDoc.room?.roomNumber || '',
    roomTypeName: tokenDoc.roomType?.name || '',
    expiresAt: tokenDoc.expiresAt,
  };
}

export async function submitPublicTokenFeedback(rawToken, body = {}) {
  const tokenHash = hashToken(String(rawToken || '').trim());
  const existingToken = await FeedbackRequestToken.findOne({ tokenHash }).lean();
  if (!existingToken) {
    throw new NotFoundError('This feedback invitation link is invalid');
  }
  if (existingToken.usedAt) {
    throw new ConflictError('Feedback has already been submitted for this stay');
  }

  const now = new Date();
  if (new Date(existingToken.expiresAt) <= now) {
    throw new BadRequestError('This feedback invitation link has expired');
  }

  // Atomic conditional claim guarantees strict single-use even under concurrent POSTs
  const claimed = await FeedbackRequestToken.findOneAndUpdate(
    { _id: existingToken._id, usedAt: null, expiresAt: { $gt: now } },
    { $set: { usedAt: now } },
    { new: true }
  );
  if (!claimed) {
    throw new ConflictError('Feedback has already been submitted for this stay');
  }

  try {
    const booking = await Booking.findById(claimed.booking).lean();
    if (!booking) throw new NotFoundError('Reservation not found');

    const categoryRatings = normalizeCategoryRatings(body.categoryRatings);
    const analysis = analyzeFeedbackText({
      comment: body.comment || '',
      overallRating: body.overallRating,
      categoryRatings,
    });

    const staffInvolved =
      Array.isArray(body.staffInvolved) && body.staffInvolved.length
        ? body.staffInvolved
        : [
            ...new Set(
              [booking.checkInDetails?.checkedInBy, booking.checkOutDetails?.checkedOutBy]
                .filter(Boolean)
                .map(String)
            ),
          ];

    const fb = await Feedback.create({
      branch: claimed.branch,
      booking: claimed.booking,
      guest: claimed.guest,
      room: claimed.room || booking.lines?.[0]?.assignedRooms?.[0] || null,
      roomType: claimed.roomType || booking.lines?.[0]?.roomType || null,
      sourceType: 'PostStay',
      department: inferDepartmentFromFeedback({
        department: body.department,
        categoryRatings,
        negativeThemes: analysis.negativeThemes,
      }),
      staffInvolved,
      overallRating: Number(body.overallRating),
      categoryRatings,
      recommendScore: body.recommendScore != null ? Number(body.recommendScore) : null,
      comment: body.comment || '',
      consentToPublish: Boolean(body.consentToPublish),
      sentimentScore: analysis.sentimentScore,
      sentimentLabel: analysis.sentimentLabel,
      themes: analysis.themes,
      positiveThemes: analysis.positiveThemes,
      negativeThemes: analysis.negativeThemes,
      status: 'New',
      moderationStatus: 'Pending',
      isPublished: false,
      isFeatured: false,
    });

    await FeedbackRequestToken.findByIdAndUpdate(claimed._id, {
      $set: { feedback: fb._id },
    });

    await applyLowRatingComplaintIfNeeded(fb);
    const populated = await populateFeedback(fb._id);
    emitFeedbackRealtime(fb.branch, 'feedback:created', populated);
    return populated;
  } catch (err) {
    if (err?.code !== 11000) {
      await FeedbackRequestToken.findByIdAndUpdate(claimed._id, {
        $set: { usedAt: null },
      });
    } else {
      throw new ConflictError('Feedback has already been submitted for this stay');
    }
    throw err;
  }
}

export async function submitInStayFeedback(req, body = {}) {
  const isGuest = req.user?.roleName === 'Guest';
  let booking = null;

  if (body.bookingId) {
    booking = await Booking.findById(body.bookingId).lean();
  } else if (isGuest) {
    booking = await Booking.findOne({
      guest: req.user.guestProfile,
      status: 'Checked-in',
    })
      .sort({ checkIn: -1 })
      .lean();
  }
  if (!booking) throw new NotFoundError('Checked-in stay not found for in-stay feedback');

  if (isGuest) {
    if (String(booking.guest) !== String(req.user.guestProfile)) {
      throw new ForbiddenError('Guests can only submit feedback for their own stay');
    }
  } else {
    resolveBranchForRequest(req, booking.branch);
  }

  if (booking.status !== 'Checked-in') {
    throw new ConflictError('In-stay quick feedback requires an active Checked-in booking');
  }

  const categoryRatings = normalizeCategoryRatings(body.categoryRatings);
  const analysis = analyzeFeedbackText({
    comment: body.comment || '',
    overallRating: body.overallRating,
    categoryRatings,
  });

  const fb = await Feedback.create({
    branch: booking.branch,
    booking: booking._id,
    guest: booking.guest,
    room: body.roomId || booking.lines?.[0]?.assignedRooms?.[0] || null,
    roomType: booking.lines?.[0]?.roomType || null,
    sourceType: 'InStay',
    department: inferDepartmentFromFeedback({
      department: body.department,
      categoryRatings,
      negativeThemes: analysis.negativeThemes,
    }),
    staffInvolved: Array.isArray(body.staffInvolved) ? body.staffInvolved : [],
    overallRating: Number(body.overallRating),
    categoryRatings,
    recommendScore: body.recommendScore != null ? Number(body.recommendScore) : null,
    comment: body.comment || '',
    consentToPublish: Boolean(body.consentToPublish),
    sentimentScore: analysis.sentimentScore,
    sentimentLabel: analysis.sentimentLabel,
    themes: analysis.themes,
    positiveThemes: analysis.positiveThemes,
    negativeThemes: analysis.negativeThemes,
    status: 'New',
    moderationStatus: 'Pending',
    isPublished: false,
    submittedBy: req.user.id,
  });

  await applyLowRatingComplaintIfNeeded(fb);
  await audit(
    req,
    'IN_STAY_FEEDBACK_CREATED',
    'Feedback',
    null,
    { overallRating: fb.overallRating, department: fb.department },
    String(fb._id)
  );
  const populated = await populateFeedback(fb._id);
  emitFeedbackRealtime(fb.branch, 'feedback:created', populated);
  return populated;
}

export async function recordServiceRatingFeedback({
  branchId,
  requestId,
  bookingId,
  guestId,
  roomId = null,
  roomTypeId = null,
  department = 'General',
  staffId = null,
  rating,
  comment = '',
  ratedBy = null,
}) {
  if (!requestId || !bookingId || !guestId || !rating) return null;

  const existing = await Feedback.findOne({
    serviceRequest: requestId,
    sourceType: 'ServiceRating',
  });
  const analysis = analyzeFeedbackText({ comment, overallRating: rating });

  if (existing) {
    existing.overallRating = Number(rating);
    existing.comment = comment;
    existing.sentimentScore = analysis.sentimentScore;
    existing.sentimentLabel = analysis.sentimentLabel;
    existing.themes = analysis.themes;
    existing.positiveThemes = analysis.positiveThemes;
    existing.negativeThemes = analysis.negativeThemes;
    await existing.save();
    await applyLowRatingComplaintIfNeeded(existing);
    return existing;
  }

  const fb = await Feedback.create({
    branch: branchId,
    booking: bookingId,
    guest: guestId,
    room: roomId,
    roomType: roomTypeId,
    serviceRequest: requestId,
    sourceType: 'ServiceRating',
    department: department || 'General',
    staffInvolved: staffId ? [staffId] : [],
    overallRating: Number(rating),
    comment,
    consentToPublish: false,
    sentimentScore: analysis.sentimentScore,
    sentimentLabel: analysis.sentimentLabel,
    themes: analysis.themes,
    positiveThemes: analysis.positiveThemes,
    negativeThemes: analysis.negativeThemes,
    status: 'New',
    moderationStatus: 'Pending',
    isPublished: false,
    submittedBy: ratedBy,
  });

  await applyLowRatingComplaintIfNeeded(fb);
  return fb;
}

function buildScopedFilter(req, query = {}) {
  const filter = {};
  if (req.user.roleName === 'Super Admin') {
    const branchCandidate = query.branchId || req.branchId || req.headers['x-branch-id'];
    if (branchCandidate && mongoose.isValidObjectId(branchCandidate)) {
      filter.branch = new mongoose.Types.ObjectId(branchCandidate);
    }
  } else {
    const branchId = resolveBranchForRequest(req, query.branchId);
    if (!branchId) throw new ForbiddenError('Branch context is required');
    filter.branch = new mongoose.Types.ObjectId(branchId);
  }

  if (query.rating != null && query.rating !== '') {
    filter.overallRating = Number(query.rating);
  } else {
    const range = {};
    if (query.minRating) range.$gte = Number(query.minRating);
    if (query.maxRating) range.$lte = Number(query.maxRating);
    if (Object.keys(range).length) filter.overallRating = range;
  }

  if (query.dateFrom || query.dateTo) {
    const dateRange = {};
    if (query.dateFrom) dateRange.$gte = new Date(query.dateFrom);
    if (query.dateTo) {
      const end = new Date(query.dateTo);
      if (String(query.dateTo).length <= 10) end.setUTCHours(23, 59, 59, 999);
      dateRange.$lte = end;
    }
    filter.createdAt = dateRange;
  }

  if (query.category) {
    filter[`categoryRatings.${query.category}`] = { $gte: 1 };
  }
  if (query.department) filter.department = query.department;
  if (query.status) filter.status = query.status;
  if (query.moderationStatus) filter.moderationStatus = query.moderationStatus;
  if (query.sourceType) filter.sourceType = query.sourceType;
  if (query.isPublished === 'true' || query.isPublished === true) filter.isPublished = true;
  if (query.isPublished === 'false' || query.isPublished === false) filter.isPublished = false;
  if (query.isFeatured === 'true' || query.isFeatured === true) filter.isFeatured = true;
  if (query.complaintStatus) {
    filter['complaintTask.isComplaint'] = true;
    filter['complaintTask.status'] = query.complaintStatus;
  } else if (query.onlyComplaints === 'true' || query.onlyComplaints === true) {
    filter['complaintTask.isComplaint'] = true;
  }
  if (query.search) {
    const rx = new RegExp(String(query.search).trim(), 'i');
    filter.$or = [
      { comment: rx },
      { themes: rx },
      { 'complaintTask.taskNumber': rx },
      { 'managerResponse.body': rx },
    ];
  }
  return filter;
}

export async function listFeedback(req, query = {}) {
  const filter = buildScopedFilter(req, query);
  const page = Math.max(1, Number(query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));

  const [items, total] = await Promise.all([
    Feedback.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('branch', 'name slug code')
      .populate('guest', 'firstName lastName email vipTier')
      .populate('booking', 'reference checkIn checkOut status')
      .populate('room', 'roomNumber floor')
      .populate('roomType', 'name slug code')
      .populate('staffInvolved', 'firstName lastName')
      .populate('managerResponse.respondedBy', 'firstName lastName')
      .populate('complaintTask.assignedTo', 'firstName lastName email')
      .lean(),
    Feedback.countDocuments(filter),
  ]);

  return {
    items,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function getFeedbackDetail(req, feedbackId) {
  const fb = await populateFeedback(feedbackId);
  if (!fb) throw new NotFoundError('Feedback record not found');
  resolveBranchForRequest(req, fb.branch?._id || fb.branch);
  return fb;
}

export async function moderateFeedback(req, feedbackId, body = {}) {
  const fb = await Feedback.findById(feedbackId);
  if (!fb) throw new NotFoundError('Feedback record not found');
  resolveBranchForRequest(req, fb.branch);

  const before = {
    moderationStatus: fb.moderationStatus,
    isPublished: fb.isPublished,
    isFeatured: fb.isFeatured,
  };

  if (body.moderationStatus) {
    fb.moderationStatus = body.moderationStatus;
    fb.moderatedBy = req.user.id;
    fb.moderatedAt = new Date();
  }
  if (body.rejectionReason !== undefined) {
    fb.rejectionReason = body.rejectionReason;
  }

  if (fb.moderationStatus === 'Rejected') {
    fb.isPublished = false;
    fb.isFeatured = false;
    if (fb.status === 'New') fb.status = 'Reviewed';
  } else {
    if (body.isPublished !== undefined) {
      if (body.isPublished === true) {
        if (fb.moderationStatus !== 'Approved') {
          throw new ConflictError('Only Approved reviews may be published to the website');
        }
        if (!fb.consentToPublish) {
          throw new ConflictError('Guest did not consent to publish this review publicly');
        }
        fb.isPublished = true;
        fb.publishedAt = fb.publishedAt || new Date();
      } else {
        fb.isPublished = false;
        fb.isFeatured = false;
      }
    }
    if (body.isFeatured !== undefined) {
      if (body.isFeatured === true && (!fb.isPublished || fb.moderationStatus !== 'Approved')) {
        throw new ConflictError('A review must be approved and published before being featured');
      }
      fb.isFeatured = Boolean(body.isFeatured);
    }
    if (fb.status === 'New' && fb.moderationStatus !== 'Pending') {
      fb.status = 'Reviewed';
    }
  }

  await fb.save();
  await audit(
    req,
    'FEEDBACK_MODERATED',
    'Feedback',
    before,
    {
      moderationStatus: fb.moderationStatus,
      isPublished: fb.isPublished,
      isFeatured: fb.isFeatured,
    },
    String(fb._id)
  );

  const pop = await populateFeedback(fb._id);
  emitFeedbackRealtime(fb.branch, 'feedback:moderated', pop);
  return pop;
}

export async function replyToFeedback(req, feedbackId, body = {}) {
  const fb = await Feedback.findById(feedbackId).populate('guest').populate('branch');
  if (!fb) throw new NotFoundError('Feedback record not found');
  resolveBranchForRequest(req, fb.branch?._id || fb.branch);

  const now = new Date();
  const visibility = body.visibility === 'Private' ? 'Private' : 'Public';
  const hadPreviousReply = Boolean(fb.managerResponse?.respondedAt);

  if (!hadPreviousReply && fb.createdAt) {
    fb.responseMinutes = Math.max(
      0,
      Math.round((now.getTime() - new Date(fb.createdAt).getTime()) / 60_000)
    );
  }

  fb.managerResponse = {
    body: body.body,
    visibility,
    respondedBy: req.user.id,
    respondedAt: fb.managerResponse?.respondedAt || now,
    emailSentAt: now,
  };
  if (fb.status === 'New') fb.status = 'Reviewed';

  await fb.save();

  const guestEmail = fb.guest?.email || '';
  if (guestEmail) {
    try {
      const branchName = fb.branch?.name || 'LuxuryStay Hospitality';
      await sendMail({
        to: guestEmail,
        subject:
          visibility === 'Private'
            ? `Personal Follow-Up from ${branchName}`
            : `Our Response to Your Review — ${branchName}`,
        text: `${body.body}\n\n— Hospitality Management, ${branchName}`,
        html: `
          <div style="font-family: Georgia, serif; color: #0E1A2B; max-width: 560px; margin: 0 auto; padding: 24px;">
            <p style="font-size: 11px; letter-spacing: 0.16em; text-transform: uppercase; color: #B58E4C;">${branchName}</p>
            <h2 style="margin: 8px 0;">Thank You for Sharing Your Thoughts</h2>
            <p style="font-family: sans-serif; color: #3B4656; line-height: 1.6; white-space: pre-line;">${body.body}</p>
            <p style="font-family: sans-serif; font-size: 12px; color: #7B8594; margin-top: 20px;">
              Sent privately to you${visibility === 'Public' ? ' and published alongside your approved reflection' : ''}.
            </p>
          </div>
        `,
      });
    } catch (err) {
      logger.warn('Failed sending manager feedback reply email', {
        feedbackId: String(fb._id),
        error: err?.message,
      });
    }
  }

  await audit(
    req,
    'FEEDBACK_REPLIED',
    'Feedback',
    null,
    { visibility, responseMinutes: fb.responseMinutes },
    String(fb._id)
  );

  const pop = await populateFeedback(fb._id);
  emitFeedbackRealtime(fb.branch?._id || fb.branch, 'feedback:replied', pop);
  return pop;
}

export async function updateComplaintTask(req, feedbackId, body = {}) {
  const fb = await Feedback.findById(feedbackId);
  if (!fb) throw new NotFoundError('Feedback record not found');
  resolveBranchForRequest(req, fb.branch);

  const now = new Date();
  const prevStatus = fb.complaintTask?.status || 'None';
  const taskNumber = fb.complaintTask?.taskNumber || (await nextSequence('CMP'));

  const nextStatus = body.status || (prevStatus === 'None' ? 'Open' : prevStatus);
  fb.complaintTask = {
    ...(fb.complaintTask?.toObject?.() || fb.complaintTask || {}),
    isComplaint: true,
    taskNumber,
    status: nextStatus,
    ...(body.priority ? { priority: body.priority } : {}),
    ...(body.assignedTo !== undefined ? { assignedTo: body.assignedTo || null } : {}),
    ...(body.dueAt ? { dueAt: new Date(body.dueAt) } : {}),
    ...(body.actionPlan !== undefined ? { actionPlan: body.actionPlan } : {}),
    ...(body.resolutionNotes !== undefined ? { resolutionNotes: body.resolutionNotes } : {}),
  };

  if (nextStatus === 'Resolved') {
    fb.complaintTask.resolvedBy = req.user.id;
    fb.complaintTask.resolvedAt = now;
    fb.status = 'Resolved';
  } else {
    fb.status = 'ActionRequired';
  }

  await fb.save();
  await audit(
    req,
    'COMPLAINT_TASK_UPDATED',
    'Feedback',
    { status: prevStatus },
    { status: nextStatus, taskNumber },
    String(fb._id)
  );

  const pop = await populateFeedback(fb._id);
  emitFeedbackRealtime(fb.branch, 'feedback:complaint_updated', pop);
  return pop;
}

export async function getFeedbackAnalytics(req, query = {}) {
  const filter = buildScopedFilter(req, query);
  const docs = await Feedback.find(filter)
    .populate('staffInvolved', 'firstName lastName')
    .sort({ createdAt: 1 })
    .lean();

  const totalReviews = docs.length;
  const now = new Date();
  let ratingSum = 0;
  let publishedCount = 0;
  let pendingModerationCount = 0;
  let openComplaintsCount = 0;
  let overdueComplaintsCount = 0;
  let responseSum = 0;
  let responseCount = 0;

  let promoters = 0;
  let passives = 0;
  let detractors = 0;

  const distribution = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  const catSums = Object.fromEntries(CATEGORY_LABELS.map((c) => [c.key, { sum: 0, count: 0 }]));
  const trendMap = new Map();
  const posThemeCounts = new Map();
  const negThemeCounts = new Map();
  const deptMap = new Map();
  const staffMap = new Map();
  let sentimentSum = 0;
  let positiveCount = 0;
  let neutralCount = 0;
  let negativeCount = 0;

  const granularity = query.granularity === 'day' ? 'day' : 'month';

  for (const d of docs) {
    ratingSum += Number(d.overallRating || 0);
    const starKey = Math.min(5, Math.max(1, Math.round(d.overallRating || 5)));
    distribution[starKey] += 1;

    if (d.isPublished && d.moderationStatus === 'Approved') publishedCount += 1;
    if (d.moderationStatus === 'Pending') pendingModerationCount += 1;

    if (d.complaintTask?.isComplaint && ['Open', 'InProgress'].includes(d.complaintTask.status)) {
      openComplaintsCount += 1;
      if (d.complaintTask.dueAt && new Date(d.complaintTask.dueAt) < now) {
        overdueComplaintsCount += 1;
      }
    }

    if (d.responseMinutes != null) {
      responseSum += Number(d.responseMinutes);
      responseCount += 1;
    }

    if (d.recommendScore != null) {
      if (d.recommendScore >= 9) promoters += 1;
      else if (d.recommendScore >= 7) passives += 1;
      else detractors += 1;
    }

    for (const c of CATEGORY_LABELS) {
      const val =
        c.key === 'staff'
          ? (d.categoryRatings?.staff ?? d.categoryRatings?.service)
          : c.key === 'food'
            ? (d.categoryRatings?.food ?? d.categoryRatings?.dining)
            : d.categoryRatings?.[c.key];
      if (val != null) {
        catSums[c.key].sum += Number(val);
        catSums[c.key].count += 1;
      }
    }

    const iso = new Date(d.createdAt).toISOString();
    const period = granularity === 'day' ? iso.slice(0, 10) : iso.slice(0, 7);
    if (!trendMap.has(period)) {
      trendMap.set(period, { period, sum: 0, count: 0, promoters: 0, detractors: 0, scored: 0 });
    }
    const bucket = trendMap.get(period);
    bucket.sum += Number(d.overallRating || 0);
    bucket.count += 1;
    if (d.recommendScore != null) {
      bucket.scored += 1;
      if (d.recommendScore >= 9) bucket.promoters += 1;
      else if (d.recommendScore <= 6) bucket.detractors += 1;
    }

    sentimentSum += Number(d.sentimentScore || 0);
    if (d.sentimentLabel === 'Positive' || (!d.sentimentLabel && d.sentimentScore >= 0.2)) {
      positiveCount += 1;
    } else if (d.sentimentLabel === 'Negative' || (!d.sentimentLabel && d.sentimentScore <= -0.2)) {
      negativeCount += 1;
    } else {
      neutralCount += 1;
    }
    for (const t of d.positiveThemes || []) {
      posThemeCounts.set(t, (posThemeCounts.get(t) || 0) + 1);
    }
    for (const t of d.negativeThemes || []) {
      negThemeCounts.set(t, (negThemeCounts.get(t) || 0) + 1);
    }

    const dept = d.department || 'General';
    if (!deptMap.has(dept))
      deptMap.set(dept, { department: dept, count: 0, sum: 0, complaints: 0 });
    const dr = deptMap.get(dept);
    dr.count += 1;
    dr.sum += Number(d.overallRating || 0);
    if (d.complaintTask?.isComplaint) dr.complaints += 1;

    for (const st of d.staffInvolved || []) {
      const sid = String(st._id || st);
      const name = st.firstName ? `${st.firstName} ${st.lastName || ''}`.trim() : sid;
      if (!staffMap.has(sid)) staffMap.set(sid, { staffId: sid, name, count: 0, sum: 0 });
      const sr = staffMap.get(sid);
      sr.count += 1;
      sr.sum += Number(d.overallRating || 0);
    }
  }

  const totalNpsScored = promoters + passives + detractors;
  const npsScore =
    totalNpsScored > 0 ? Math.round(((promoters - detractors) / totalNpsScored) * 100) : 0;

  return {
    summary: {
      totalReviews,
      avgOverallRating: totalReviews ? Number((ratingSum / totalReviews).toFixed(2)) : 0,
      publishedCount,
      pendingModerationCount,
      openComplaintsCount,
      overdueComplaintsCount,
      avgResponseMinutes: responseCount ? Math.round(responseSum / responseCount) : null,
      responseRatePercent: totalReviews ? Math.round((responseCount / totalReviews) * 100) : 0,
    },
    nps: {
      score: npsScore,
      promoters,
      passives,
      detractors,
      totalScored: totalNpsScored,
    },
    ratingDistribution: [5, 4, 3, 2, 1].map((stars) => ({
      stars: `${stars} ★`,
      count: distribution[stars],
    })),
    ratingTrend: Array.from(trendMap.values()).map((b) => ({
      period: b.period,
      avgRating: Number((b.sum / b.count).toFixed(2)),
      count: b.count,
      npsScore: b.scored ? Math.round(((b.promoters - b.detractors) / b.scored) * 100) : null,
    })),
    categoryBreakdown: CATEGORY_LABELS.map((c) => ({
      key: c.key,
      category: c.label,
      avgScore: catSums[c.key].count
        ? Number((catSums[c.key].sum / catSums[c.key].count).toFixed(2))
        : 0,
      count: catSums[c.key].count,
    })),
    sentiment: {
      avgScore: totalReviews ? Number((sentimentSum / totalReviews).toFixed(3)) : 0,
      positiveCount,
      neutralCount,
      negativeCount,
      topPositiveThemes: Array.from(posThemeCounts.entries())
        .map(([theme, count]) => ({ theme, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 8),
      topNegativeThemes: Array.from(negThemeCounts.entries())
        .map(([theme, count]) => ({ theme, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 8),
    },
    departmentBreakdown: Array.from(deptMap.values())
      .map((d) => ({
        department: d.department,
        count: d.count,
        avgRating: Number((d.sum / d.count).toFixed(2)),
        complaints: d.complaints,
      }))
      .sort((a, b) => b.count - a.count),
    staffLeaderboard: Array.from(staffMap.values())
      .map((s) => ({
        ...s,
        avgRating: Number((s.sum / s.count).toFixed(2)),
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10),
  };
}
