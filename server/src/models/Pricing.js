import mongoose from 'mongoose';
import { integerMinorField } from './constants.js';

const policyTierSchema = new mongoose.Schema(
  {
    hoursBeforeCheckIn: { type: Number, required: true, min: 0 },
    penaltyType: {
      type: String,
      enum: ['None', 'Percent', 'FirstNight', 'FlatMinor'],
      required: true,
    },
    penaltyValue: { type: Number, min: 0, default: 0 },
  },
  { _id: false }
);

const policyTemplateSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    name: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: ['Cancellation', 'Deposit', 'NoShow', 'LateCheckout', 'EarlyCheckin', 'ChildAndPet'],
      required: true,
    },
    freeCancelHours: { type: Number, min: 0, default: 24 },
    penaltyType: {
      type: String,
      enum: ['None', 'Percent', 'FirstNight', 'FlatMinor'],
      default: 'FirstNight',
    },
    penaltyValue: { type: Number, min: 0, default: 100 },
    tiers: { type: [policyTierSchema], default: [] },
    depositPercent: { type: Number, min: 0, max: 100, default: 0 },
    feeMinor: integerMinorField(false, 0),
    graceHours: { type: Number, min: 0, default: 0 },
    childFreeAge: { type: Number, min: 0, max: 18, default: 12 },
    petsAllowed: { type: Boolean, default: false },
    petFeeMinor: integerMinorField(false, 0),
    description: { type: String, trim: true, default: '' },
    isDefault: { type: Boolean, default: false },
  },
  { timestamps: true }
);

policyTemplateSchema.index({ branch: 1, type: 1 });

const ratePlanEligibilitySchema = new mongoose.Schema(
  {
    minNights: { type: Number, min: 1, default: 1 },
    maxNights: { type: Number, min: 1, default: null },
    minAdvanceDays: { type: Number, min: 0, default: 0 },
    maxAdvanceDays: { type: Number, min: 0, default: null },
    eligibleRoomTypes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'RoomType' }],
    allowedDaysOfWeek: [{ type: Number, min: 0, max: 6 }],
    loyaltyTiers: [{ type: String, trim: true }],
    requireCorporateCode: { type: Boolean, default: false },
  },
  { _id: false }
);

const ratePlanSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    planCategory: {
      type: String,
      enum: [
        'RoomOnly',
        'BedAndBreakfast',
        'HalfBoard',
        'Flexible',
        'NonRefundableSaver',
        'Custom',
      ],
      default: 'Custom',
    },
    description: { type: String, trim: true, default: '' },
    mealPlan: {
      type: String,
      enum: ['RoomOnly', 'BedAndBreakfast', 'HalfBoard', 'FullBoard', 'AllInclusive'],
      default: 'RoomOnly',
    },
    refundable: { type: Boolean, default: true },
    modifierType: { type: String, enum: ['Percent', 'FlatMinor'], default: 'Percent' },
    modifierValue: { type: Number, default: 0 },
    mealSupplementAdultMinor: { ...integerMinorField(false, 0), default: 0 },
    mealSupplementChildMinor: { ...integerMinorField(false, 0), default: 0 },
    policyTemplate: { type: mongoose.Schema.Types.ObjectId, ref: 'PolicyTemplate', default: null },
    depositPolicyTemplate: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PolicyTemplate',
      default: null,
    },
    eligibility: { type: ratePlanEligibilitySchema, default: () => ({}) },
    isDefault: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

ratePlanSchema.index({ branch: 1, code: 1 }, { unique: true });

const seasonalRateSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    roomType: { type: mongoose.Schema.Types.ObjectId, ref: 'RoomType', default: null },
    ratePlan: { type: mongoose.Schema.Types.ObjectId, ref: 'RatePlan', default: null },
    name: { type: String, required: true, trim: true },
    kind: {
      type: String,
      enum: ['Season', 'SpecialEvent', 'Override'],
      default: 'Season',
    },
    description: { type: String, trim: true, default: '' },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    daysOfWeek: [{ type: Number, min: 0, max: 6 }],
    overrideRateMinor: { ...integerMinorField(false, 0), default: null },
    multiplierPercent: { type: Number, min: 10, max: 500, default: 100 },
    priority: { type: Number, default: 10 },
    sourceSuggestion: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PricingSuggestion',
      default: null,
    },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

seasonalRateSchema.index({ branch: 1, roomType: 1, startDate: 1, endDate: 1 });
seasonalRateSchema.index({ branch: 1, kind: 1, isActive: 1 });

const rateOverrideSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    roomType: { type: mongoose.Schema.Types.ObjectId, ref: 'RoomType', default: null },
    ratePlan: { type: mongoose.Schema.Types.ObjectId, ref: 'RatePlan', default: null },
    date: { type: Date, required: true },
    overrideRateMinor: { ...integerMinorField(false, 0), default: null },
    isBlackout: { type: Boolean, default: false },
    reason: { type: String, trim: true, default: '' },
    source: { type: String, enum: ['Manual', 'Bulk', 'Suggestion'], default: 'Manual' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

rateOverrideSchema.index({ branch: 1, roomType: 1, ratePlan: 1, date: 1 }, { unique: true });
rateOverrideSchema.index({ branch: 1, date: 1 });

const rateRuleSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    roomType: { type: mongoose.Schema.Types.ObjectId, ref: 'RoomType', default: null },
    ratePlan: { type: mongoose.Schema.Types.ObjectId, ref: 'RatePlan', default: null },
    name: { type: String, required: true, trim: true },
    ruleType: {
      type: String,
      enum: ['LengthOfStay', 'DayOfWeek', 'Occupancy', 'AdvanceBooking', 'Loyalty'],
      required: true,
    },
    offerCategory: {
      type: String,
      enum: [
        'Standard',
        'Weekend',
        'Weekday',
        'LengthOfStay',
        'EarlyBird',
        'LastMinute',
        'Loyalty',
      ],
      default: 'Standard',
    },
    conditions: {
      minNights: { type: Number, min: 1 },
      maxNights: { type: Number, min: 1 },
      daysOfWeek: [{ type: Number, min: 0, max: 6 }],
      minOccupancyPercent: { type: Number, min: 0, max: 100 },
      minAdvanceDays: { type: Number, min: 0 },
      maxAdvanceDays: { type: Number, min: 0 },
      loyaltyTiers: [{ type: String, trim: true }],
      startDate: { type: Date, default: null },
      endDate: { type: Date, default: null },
    },
    adjustmentType: { type: String, enum: ['Percent', 'FlatMinor'], required: true },
    adjustmentValue: { type: Number, required: true },
    priority: { type: Number, default: 10 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

rateRuleSchema.index({ branch: 1, ruleType: 1, isActive: 1 });

const corporateRateSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    companyCode: { type: String, required: true, uppercase: true, trim: true, maxlength: 32 },
    companyName: { type: String, required: true, trim: true, maxlength: 140 },
    contactEmail: { type: String, lowercase: true, trim: true, default: '' },
    roomType: { type: mongoose.Schema.Types.ObjectId, ref: 'RoomType', default: null },
    ratePlan: { type: mongoose.Schema.Types.ObjectId, ref: 'RatePlan', default: null },
    pricingMode: {
      type: String,
      enum: ['PercentDiscount', 'FixedRateMinor'],
      default: 'PercentDiscount',
    },
    discountPercent: { type: Number, min: 0, max: 100, default: 0 },
    fixedRateMinor: { ...integerMinorField(false, 0), default: null },
    validFrom: { type: Date, default: null },
    validTo: { type: Date, default: null },
    notes: { type: String, trim: true, default: '' },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

corporateRateSchema.index({ branch: 1, companyCode: 1, roomType: 1 }, { unique: true });

const promoCodeSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    description: { type: String, trim: true, default: '' },
    discountType: { type: String, enum: ['Percent', 'FlatMinor'], required: true },
    discountValue: { type: Number, required: true, min: 0 },
    maxDiscountMinor: { ...integerMinorField(false, 0), default: null },
    maxUses: { type: Number, min: 1, default: null },
    usedCount: { type: Number, default: 0, min: 0 },
    perGuestLimit: { type: Number, min: 1, default: 1 },
    minNights: { type: Number, min: 1, default: 1 },
    minSpendMinor: { ...integerMinorField(false, 0), default: 0 },
    eligibleRoomTypes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'RoomType' }],
    eligibleRatePlans: [{ type: mongoose.Schema.Types.ObjectId, ref: 'RatePlan' }],
    isStackable: { type: Boolean, default: false },
    validFrom: { type: Date, required: true },
    validTo: { type: Date, required: true },
    isActive: { type: Boolean, default: true },
    isPublic: { type: Boolean, default: false },
  },
  { timestamps: true }
);

promoCodeSchema.index({ isActive: 1, validFrom: 1, validTo: 1 });
promoCodeSchema.index({ isPublic: 1, isActive: 1, validTo: 1 });

const promoRedemptionSchema = new mongoose.Schema(
  {
    promoCode: { type: mongoose.Schema.Types.ObjectId, ref: 'PromoCode', required: true },
    booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true },
    guest: { type: mongoose.Schema.Types.ObjectId, ref: 'GuestProfile', required: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    discountAppliedMinor: integerMinorField(true, 0),
  },
  { timestamps: true }
);

promoRedemptionSchema.index({ promoCode: 1, booking: 1 }, { unique: true });
promoRedemptionSchema.index({ promoCode: 1, guest: 1 });

const pricingSuggestionSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    roomType: { type: mongoose.Schema.Types.ObjectId, ref: 'RoomType', required: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    occupancyPercent: { type: Number, required: true, min: 0, max: 100 },
    pickupRooms7d: { type: Number, default: 0, min: 0 },
    currentRateMinor: integerMinorField(true, 0),
    suggestedAdjustmentPercent: { type: Number, required: true },
    suggestedRateMinor: integerMinorField(true, 0),
    rationale: { type: String, required: true, trim: true },
    status: { type: String, enum: ['Pending', 'Approved', 'Rejected'], default: 'Pending' },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    decidedAt: { type: Date, default: null },
    decisionNote: { type: String, trim: true, default: '' },
    createdRuleType: { type: String, trim: true, default: '' },
    createdRuleId: { type: mongoose.Schema.Types.ObjectId, default: null },
  },
  { timestamps: true }
);

pricingSuggestionSchema.index({ branch: 1, status: 1, startDate: 1 });
pricingSuggestionSchema.index({ branch: 1, roomType: 1, startDate: 1, endDate: 1 });

const taxRuleSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    ratePercent: { type: Number, required: true, min: 0, max: 100 },
    appliesTo: { type: [String], default: ['Room', 'Service'] },
    isInclusive: { type: Boolean, default: false },
    isCompound: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

taxRuleSchema.index({ branch: 1, code: 1 }, { unique: true });

const serviceChargeSchema = new mongoose.Schema(
  {
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    name: { type: String, required: true, trim: true },
    ratePercent: { type: Number, min: 0, max: 100, default: 0 },
    flatMinor: integerMinorField(false, 0),
    appliesTo: { type: [String], default: ['Room'] },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

serviceChargeSchema.index({ branch: 1, isActive: 1 });

export const PolicyTemplate =
  mongoose.models.PolicyTemplate || mongoose.model('PolicyTemplate', policyTemplateSchema);
export const RatePlan = mongoose.models.RatePlan || mongoose.model('RatePlan', ratePlanSchema);
export const SeasonalRate =
  mongoose.models.SeasonalRate || mongoose.model('SeasonalRate', seasonalRateSchema);
export const RateOverride =
  mongoose.models.RateOverride || mongoose.model('RateOverride', rateOverrideSchema);
export const RateRule = mongoose.models.RateRule || mongoose.model('RateRule', rateRuleSchema);
export const CorporateRate =
  mongoose.models.CorporateRate || mongoose.model('CorporateRate', corporateRateSchema);
export const PromoCode = mongoose.models.PromoCode || mongoose.model('PromoCode', promoCodeSchema);
export const PromoRedemption =
  mongoose.models.PromoRedemption || mongoose.model('PromoRedemption', promoRedemptionSchema);
export const PricingSuggestion =
  mongoose.models.PricingSuggestion || mongoose.model('PricingSuggestion', pricingSuggestionSchema);
export const TaxRule = mongoose.models.TaxRule || mongoose.model('TaxRule', taxRuleSchema);
export const ServiceCharge =
  mongoose.models.ServiceCharge || mongoose.model('ServiceCharge', serviceChargeSchema);
