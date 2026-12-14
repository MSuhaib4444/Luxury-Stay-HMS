import mongoose from 'mongoose';
import { BOOKING_SOURCES, BOOKING_STATUSES, integerMinorField } from './constants.js';

const bookingLineSchema = new mongoose.Schema(
  {
    roomType: { type: mongoose.Schema.Types.ObjectId, ref: 'RoomType', required: true },
    quantity: { type: Number, required: true, min: 1 },
    adults: { type: Number, min: 1, default: 2 },
    children: { type: Number, min: 0, default: 0 },
    assignedRooms: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Room' }],
    ratePlan: { type: mongoose.Schema.Types.ObjectId, ref: 'RatePlan', default: null },
    nightlyRatesMinor: [
      {
        date: { type: Date, required: true },
        rateMinor: integerMinorField(true, 0),
      },
    ],
    lineSubtotalMinor: integerMinorField(true, 0),
  },
  { _id: true }
);

const bookingExtraSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      enum: ['Breakfast', 'AirportPickup', 'LateCheckout'],
      required: true,
    },
    name: { type: String, required: true, trim: true },
    quantity: { type: Number, required: true, min: 1 },
    unitPriceMinor: integerMinorField(true, 0),
    totalMinor: integerMinorField(true, 0),
  },
  { _id: false }
);

const statusHistorySchema = new mongoose.Schema(
  {
    fromStatus: { type: String, enum: BOOKING_STATUSES },
    toStatus: { type: String, enum: BOOKING_STATUSES, required: true },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reason: { type: String, trim: true, default: '' },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const bookingStaffNoteSchema = new mongoose.Schema(
  {
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    note: { type: String, required: true, trim: true, maxlength: 1000 },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const additionalGuestSchema = new mongoose.Schema(
  {
    firstName: { type: String, required: true, trim: true, maxlength: 80 },
    lastName: { type: String, required: true, trim: true, maxlength: 80 },
    idType: { type: String, trim: true, default: '' },
    maskedIdNumber: { type: String, trim: true, default: '' },
    relationship: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const checkInDetailsSchema = new mongoose.Schema(
  {
    checkedInBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    idCaptured: {
      type: { type: String, trim: true, default: '' },
      maskedNumber: { type: String, trim: true, default: '' },
      last4: { type: String, trim: true, default: '' },
      country: { type: String, trim: true, default: '' },
      expiryDate: { type: Date, default: null },
      documentUrl: { type: String, trim: true, default: '' },
      documentOriginalName: { type: String, trim: true, default: '' },
    },
    additionalGuests: { type: [additionalGuestSchema], default: [] },
    keysIssuedCount: { type: Number, min: 0, default: 0 },
    keyNumbers: [{ type: String, trim: true }],
    keysIssuedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    keysIssuedAt: { type: Date, default: null },
    earlyCheckIn: { type: Boolean, default: false },
    earlyCheckInFeeMinor: { ...integerMinorField(false, 0), default: 0 },
    earlyCheckInFeeWaived: { type: Boolean, default: false },
    earlyCheckInWaiveReason: { type: String, trim: true, default: '' },
    preauthIntentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PaymentIntent',
      default: null,
    },
    preauthAmountMinor: { ...integerMinorField(false, 0), default: 0 },
    preauthAuthCode: { type: String, trim: true, default: '' },
    preauthCardSummary: {
      brand: { type: String, trim: true, default: '' },
      last4: { type: String, trim: true, default: '' },
    },
  },
  { _id: false }
);

const checkOutDetailsSchema = new mongoose.Schema(
  {
    checkedOutBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    keysReturnedCount: { type: Number, min: 0, default: 0 },
    keysReturnedAt: { type: Date, default: null },
    keysReturnNotes: { type: String, trim: true, default: '' },
    lateCheckoutFeeMinor: { ...integerMinorField(false, 0), default: 0 },
    unpaidBalanceOverride: { type: Boolean, default: false },
    unpaidBalanceOverrideBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    unpaidBalanceOverrideReason: { type: String, trim: true, default: '' },
    unpaidBalanceAtCheckoutMinor: { ...integerMinorField(false, 0), default: 0 },
    feedbackRequestSent: { type: Boolean, default: false },
    feedbackRequestScheduledAt: { type: Date, default: null },
  },
  { _id: false }
);

const lateCheckoutRequestSchema = new mongoose.Schema(
  {
    status: { type: String, enum: ['None', 'Pending', 'Approved', 'Declined'], default: 'None' },
    requestedTime: { type: String, trim: true, default: '' },
    feeMinor: { ...integerMinorField(false, 0), default: 0 },
    reason: { type: String, trim: true, default: '' },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    requestedAt: { type: Date, default: null },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    reviewNotes: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const preCheckInSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: ['NotStarted', 'Ready'],
      default: 'NotStarted',
    },
    completedAt: { type: Date, default: null },
    estimatedArrivalTime: { type: String, trim: true, maxlength: 20, default: '' },
    preferences: {
      bedType: { type: String, trim: true, default: '' },
      floorPreference: { type: String, trim: true, default: '' },
      pillowType: { type: String, trim: true, default: '' },
      quietRoom: { type: Boolean, default: false },
      dietary: { type: String, trim: true, maxlength: 200, default: '' },
      notes: { type: String, trim: true, maxlength: 500, default: '' },
    },
    idDocument: {
      type: {
        type: String,
        enum: ['', 'Passport', 'NationalID', 'DriversLicense', 'Other'],
        default: '',
      },
      maskedNumber: { type: String, trim: true, default: '' },
      last4: { type: String, trim: true, default: '' },
      country: { type: String, trim: true, default: '' },
      expiryDate: { type: Date, default: null },
      documentUrl: { type: String, trim: true, default: '' },
    },
    registrationAcknowledged: { type: Boolean, default: false },
    signedName: { type: String, trim: true, maxlength: 120, default: '' },
    signedAt: { type: Date, default: null },
  },
  { _id: false }
);

const upgradeRequestSchema = new mongoose.Schema(
  {
    requested: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['None', 'Pending', 'Approved', 'Declined'],
      default: 'None',
    },
    pointsRedeemed: { type: Number, min: 0, default: 0 },
    requestedRoomType: { type: mongoose.Schema.Types.ObjectId, ref: 'RoomType', default: null },
    requestedRoomTypeName: { type: String, trim: true, default: '' },
    notes: { type: String, trim: true, maxlength: 300, default: '' },
    requestedAt: { type: Date, default: null },
    reviewedAt: { type: Date, default: null },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { _id: false }
);

const bookingSchema = new mongoose.Schema(
  {
    reference: { type: String, required: true, unique: true, uppercase: true, trim: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    guest: { type: mongoose.Schema.Types.ObjectId, ref: 'GuestProfile', required: true },
    lines: {
      type: [bookingLineSchema],
      validate: {
        validator: (v) => Array.isArray(v) && v.length > 0,
        message: 'Booking must include at least one room line',
      },
    },
    checkIn: { type: Date, required: true },
    checkOut: { type: Date, required: true },
    nights: { type: Number, required: true, min: 1 },
    adults: { type: Number, required: true, min: 1 },
    children: { type: Number, min: 0, default: 0 },
    promoCode: { type: mongoose.Schema.Types.ObjectId, ref: 'PromoCode', default: null },
    priceSnapshot: {
      currency: { type: String, required: true, default: 'USD' },
      roomSubtotalMinor: integerMinorField(true, 0),
      discountTotalMinor: integerMinorField(true, 0),
      serviceChargeMinor: integerMinorField(true, 0),
      taxTotalMinor: integerMinorField(true, 0),
      grandTotalMinor: integerMinorField(true, 0),
      depositRequiredMinor: integerMinorField(true, 0),
      extrasTotalMinor: { ...integerMinorField(false, 0), default: 0 },
      snapshot: { type: mongoose.Schema.Types.Mixed, default: null },
    },
    extras: { type: [bookingExtraSchema], default: [] },
    consents: {
      termsAcceptedAt: { type: Date, default: null },
      marketingEmail: { type: Boolean, default: false },
    },
    publicAccessTokenHash: { type: String, default: '', select: false },
    accountInviteSentAt: { type: Date, default: null },
    status: { type: String, enum: BOOKING_STATUSES, default: 'Pending' },
    statusHistory: { type: [statusHistorySchema], default: [] },
    staffNotes: { type: [bookingStaffNoteSchema], default: [] },
    specialRequests: { type: String, trim: true, maxlength: 1000, default: '' },
    isGroup: { type: Boolean, default: false },
    groupName: { type: String, trim: true, maxlength: 120, default: '' },
    groupCode: { type: String, uppercase: true, trim: true, maxlength: 24, default: '' },
    contact: {
      firstName: { type: String, trim: true, default: '' },
      lastName: { type: String, trim: true, default: '' },
      email: { type: String, lowercase: true, trim: true, default: '' },
      phone: { type: String, trim: true, default: '' },
    },
    masterFolioRef: { type: String, uppercase: true, trim: true, default: '' },
    companyCode: { type: String, uppercase: true, trim: true, default: '' },
    loyaltyTier: { type: String, trim: true, default: '' },
    paymentMethod: {
      type: String,
      enum: ['Card', 'PayAtHotel', 'Cash', 'BankTransfer', 'CorporateAccount'],
      default: 'PayAtHotel',
    },
    guaranteeType: {
      type: String,
      enum: ['None', 'PayAtHotel', 'CardPreauth', 'DepositPaid', 'FullPrepaid', 'Corporate'],
      default: 'None',
    },
    paymentIntentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PaymentIntent',
      default: null,
    },
    paidAmountMinor: { ...integerMinorField(false, 0), default: 0 },
    cancellationFeeMinor: { ...integerMinorField(false, 0), default: 0 },
    cancellationReason: { type: String, trim: true, default: '' },
    refundRequestPendingMinor: { ...integerMinorField(false, 0), default: 0 },
    holdExpiresAt: { type: Date, default: null },
    source: { type: String, enum: BOOKING_SOURCES, default: 'Web' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    confirmedAt: { type: Date, default: null },
    checkedInAt: { type: Date, default: null },
    checkedOutAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    noShowAt: { type: Date, default: null },
    preArrivalReminderSentAt: { type: Date, default: null },
    checkInDetails: { type: checkInDetailsSchema, default: () => ({}) },
    checkOutDetails: { type: checkOutDetailsSchema, default: () => ({}) },
    lateCheckoutRequest: { type: lateCheckoutRequestSchema, default: () => ({}) },
    preCheckIn: { type: preCheckInSchema, default: () => ({}) },
    upgradeRequest: { type: upgradeRequestSchema, default: () => ({}) },
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

bookingSchema.index({ branch: 1, checkIn: 1, checkOut: 1 });
bookingSchema.index({ branch: 1, status: 1, checkIn: 1 });
bookingSchema.index({ branch: 1, createdAt: -1, status: 1 });
bookingSchema.index({ branch: 1, source: 1, checkIn: 1 });
bookingSchema.index({ guest: 1, status: 1, checkIn: -1 });
bookingSchema.index({ holdExpiresAt: 1 }, { sparse: true });
bookingSchema.index({ reference: 'text', specialRequests: 'text' });

export const Booking = mongoose.models.Booking || mongoose.model('Booking', bookingSchema);
