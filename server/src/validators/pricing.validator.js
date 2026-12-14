import { z } from 'zod';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier');

export const idParamSchema = {
  params: z.object({ id: objectId }),
};

export const branchQuerySchema = {
  query: z.object({
    branchId: objectId.optional(),
    kind: z.enum(['Season', 'SpecialEvent', 'Override']).optional(),
    ruleType: z
      .enum(['LengthOfStay', 'DayOfWeek', 'Occupancy', 'AdvanceBooking', 'Loyalty'])
      .optional(),
    status: z.enum(['All', 'Pending', 'Approved', 'Rejected']).optional(),
    isActive: z.enum(['true', 'false']).optional(),
  }),
};

export const quoteSchema = {
  body: z.object({
    branchId: objectId,
    roomTypeId: objectId,
    ratePlanId: objectId.nullable().optional(),
    checkIn: z.string().min(1, 'Check-in date is required'),
    checkOut: z.string().min(1, 'Check-out date is required'),
    adults: z.coerce.number().int().min(1).max(16).default(2),
    children: z.coerce.number().int().min(0).max(16).default(0),
    childAges: z.array(z.coerce.number().int().min(0).max(17)).optional(),
    quantity: z.coerce.number().int().min(1).max(20).default(1),
    promoCode: z.string().trim().max(40).nullable().optional(),
    companyCode: z.string().trim().max(32).nullable().optional(),
    loyaltyTier: z.string().trim().max(32).nullable().optional(),
    guestId: objectId.nullable().optional(),
    extras: z
      .array(
        z.object({
          code: z.enum(['Breakfast', 'AirportPickup', 'LateCheckout']),
          quantity: z.coerce.number().int().min(1).max(30).optional(),
        })
      )
      .optional()
      .default([]),
  }),
};

export const validatePromoSchema = {
  body: z.object({
    branchId: objectId.nullable().optional(),
    code: z.string().trim().min(1, 'Promo code is required').max(40),
    roomTypeId: objectId.nullable().optional(),
    ratePlanId: objectId.nullable().optional(),
    nights: z.coerce.number().int().min(1).default(1),
    subtotalMinor: z.coerce.number().int().min(0).default(0),
    guestId: objectId.nullable().optional(),
    hasCorporateRate: z.boolean().optional().default(false),
    hasOtherDiscounts: z.boolean().optional().default(false),
  }),
};

export const calendarQuerySchema = {
  query: z.object({
    branchId: objectId.optional(),
    startDate: z.string().optional(),
    days: z.coerce.number().int().min(1).max(31).optional().default(14),
  }),
};

export const calendarOverrideSchema = {
  body: z.object({
    branch: objectId.optional(),
    roomType: objectId.nullable().optional(),
    ratePlan: objectId.nullable().optional(),
    date: z.string().min(1, 'Date is required'),
    overrideRateMinor: z.coerce.number().int().min(0).nullable().optional(),
    isBlackout: z.boolean().optional().default(false),
    reason: z.string().trim().max(240).optional().default(''),
    clear: z.boolean().optional().default(false),
  }),
};

export const bulkCalendarSchema = {
  body: z
    .object({
      branch: objectId.optional(),
      roomTypes: z.array(objectId).optional().default([]),
      ratePlan: objectId.nullable().optional(),
      startDate: z.string().min(1, 'Start date is required'),
      endDate: z.string().min(1, 'End date is required'),
      daysOfWeek: z.array(z.coerce.number().int().min(0).max(6)).optional().default([]),
      mode: z.enum(['fixed', 'percent', 'blackout', 'clear']),
      valueMinor: z.coerce.number().int().min(0).optional(),
      adjustmentPercent: z.coerce.number().min(-90).max(500).optional(),
      reason: z.string().trim().max(240).optional().default(''),
    })
    .refine((d) => d.mode !== 'fixed' || d.valueMinor !== undefined, {
      message: 'valueMinor is required for fixed rate bulk updates',
      path: ['valueMinor'],
    })
    .refine((d) => d.mode !== 'percent' || d.adjustmentPercent !== undefined, {
      message: 'adjustmentPercent is required for percentage bulk updates',
      path: ['adjustmentPercent'],
    }),
};

const seasonBody = {
  branch: objectId.optional(),
  roomType: objectId.nullable().optional(),
  ratePlan: objectId.nullable().optional(),
  name: z.string().trim().min(2, 'Name is required').max(120),
  kind: z.enum(['Season', 'SpecialEvent', 'Override']).default('Season'),
  description: z.string().trim().max(500).optional().default(''),
  startDate: z.string().min(1, 'Start date is required'),
  endDate: z.string().min(1, 'End date is required'),
  daysOfWeek: z.array(z.coerce.number().int().min(0).max(6)).optional().default([]),
  overrideRateMinor: z.coerce.number().int().min(0).nullable().optional(),
  multiplierPercent: z.coerce.number().min(10).max(500).optional().default(100),
  priority: z.coerce.number().int().min(0).max(1000).optional().default(10),
  isActive: z.boolean().optional().default(true),
};

export const createSeasonSchema = { body: z.object(seasonBody) };
export const updateSeasonSchema = {
  params: z.object({ id: objectId }),
  body: z.object(seasonBody).partial(),
};

const ratePlanBody = {
  branch: objectId.optional(),
  name: z.string().trim().min(2, 'Name is required').max(120),
  code: z.string().trim().min(1, 'Code is required').max(30).toUpperCase(),
  planCategory: z
    .enum(['RoomOnly', 'BedAndBreakfast', 'HalfBoard', 'Flexible', 'NonRefundableSaver', 'Custom'])
    .optional()
    .default('Custom'),
  description: z.string().trim().max(500).optional().default(''),
  mealPlan: z
    .enum(['RoomOnly', 'BedAndBreakfast', 'HalfBoard', 'FullBoard', 'AllInclusive'])
    .optional()
    .default('RoomOnly'),
  refundable: z.boolean().optional().default(true),
  modifierType: z.enum(['Percent', 'FlatMinor']).optional().default('Percent'),
  modifierValue: z.coerce.number().optional().default(0),
  mealSupplementAdultMinor: z.coerce.number().int().min(0).optional().default(0),
  mealSupplementChildMinor: z.coerce.number().int().min(0).optional().default(0),
  policyTemplate: objectId.nullable().optional(),
  depositPolicyTemplate: objectId.nullable().optional(),
  eligibility: z
    .object({
      minNights: z.coerce.number().int().min(1).optional().default(1),
      maxNights: z.coerce.number().int().min(1).nullable().optional(),
      minAdvanceDays: z.coerce.number().int().min(0).optional().default(0),
      maxAdvanceDays: z.coerce.number().int().min(0).nullable().optional(),
      eligibleRoomTypes: z.array(objectId).optional().default([]),
      allowedDaysOfWeek: z.array(z.coerce.number().int().min(0).max(6)).optional().default([]),
      loyaltyTiers: z.array(z.string().trim()).optional().default([]),
      requireCorporateCode: z.boolean().optional().default(false),
    })
    .optional()
    .default({}),
  isDefault: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true),
};

export const createRatePlanSchema = { body: z.object(ratePlanBody) };
export const updateRatePlanSchema = {
  params: z.object({ id: objectId }),
  body: z.object(ratePlanBody).partial(),
};

const rateRuleBody = {
  branch: objectId.optional(),
  roomType: objectId.nullable().optional(),
  ratePlan: objectId.nullable().optional(),
  name: z.string().trim().min(2, 'Rule name is required').max(120),
  ruleType: z.enum(['LengthOfStay', 'DayOfWeek', 'Occupancy', 'AdvanceBooking', 'Loyalty']),
  offerCategory: z
    .enum(['Standard', 'Weekend', 'Weekday', 'LengthOfStay', 'EarlyBird', 'LastMinute', 'Loyalty'])
    .optional()
    .default('Standard'),
  conditions: z
    .object({
      minNights: z.coerce.number().int().min(1).optional(),
      maxNights: z.coerce.number().int().min(1).optional(),
      daysOfWeek: z.array(z.coerce.number().int().min(0).max(6)).optional(),
      minOccupancyPercent: z.coerce.number().min(0).max(100).optional(),
      minAdvanceDays: z.coerce.number().int().min(0).optional(),
      maxAdvanceDays: z.coerce.number().int().min(0).optional(),
      loyaltyTiers: z.array(z.string().trim()).optional(),
      startDate: z.string().nullable().optional(),
      endDate: z.string().nullable().optional(),
    })
    .optional()
    .default({}),
  adjustmentType: z.enum(['Percent', 'FlatMinor']),
  adjustmentValue: z.coerce.number(),
  priority: z.coerce.number().int().min(0).max(1000).optional().default(10),
  isActive: z.boolean().optional().default(true),
};

export const createRateRuleSchema = { body: z.object(rateRuleBody) };
export const updateRateRuleSchema = {
  params: z.object({ id: objectId }),
  body: z.object(rateRuleBody).partial(),
};

const corporateRateBody = {
  branch: objectId.optional(),
  companyCode: z.string().trim().min(2, 'Company code is required').max(32).toUpperCase(),
  companyName: z.string().trim().min(2, 'Company name is required').max(140),
  contactEmail: z.string().trim().email().or(z.literal('')).optional().default(''),
  roomType: objectId.nullable().optional(),
  ratePlan: objectId.nullable().optional(),
  pricingMode: z.enum(['PercentDiscount', 'FixedRateMinor']).default('PercentDiscount'),
  discountPercent: z.coerce.number().min(0).max(100).optional().default(0),
  fixedRateMinor: z.coerce.number().int().min(0).nullable().optional(),
  validFrom: z.string().nullable().optional(),
  validTo: z.string().nullable().optional(),
  notes: z.string().trim().max(500).optional().default(''),
  isActive: z.boolean().optional().default(true),
};

export const createCorporateRateSchema = { body: z.object(corporateRateBody) };
export const updateCorporateRateSchema = {
  params: z.object({ id: objectId }),
  body: z.object(corporateRateBody).partial(),
};

const promoBody = {
  branch: objectId.nullable().optional(),
  code: z.string().trim().min(2, 'Promo code is required').max(40).toUpperCase(),
  description: z.string().trim().max(300).optional().default(''),
  discountType: z.enum(['Percent', 'FlatMinor']),
  discountValue: z.coerce.number().min(0),
  maxDiscountMinor: z.coerce.number().int().min(0).nullable().optional(),
  maxUses: z.coerce.number().int().min(1).nullable().optional(),
  perGuestLimit: z.coerce.number().int().min(1).optional().default(1),
  minNights: z.coerce.number().int().min(1).optional().default(1),
  minSpendMinor: z.coerce.number().int().min(0).optional().default(0),
  eligibleRoomTypes: z.array(objectId).optional().default([]),
  eligibleRatePlans: z.array(objectId).optional().default([]),
  isStackable: z.boolean().optional().default(false),
  validFrom: z.string().min(1, 'Start date is required'),
  validTo: z.string().min(1, 'End date is required'),
  isActive: z.boolean().optional().default(true),
};

export const createPromoSchema = {
  body: z
    .object(promoBody)
    .refine(
      (d) => d.discountType !== 'Percent' || (d.discountValue >= 0 && d.discountValue <= 100),
      { message: 'Percentage discount must be between 0 and 100', path: ['discountValue'] }
    ),
};

export const updatePromoSchema = {
  params: z.object({ id: objectId }),
  body: z.object(promoBody).partial(),
};

export const generateSuggestionsSchema = {
  body: z.object({
    branchId: objectId.optional(),
    horizonDays: z.coerce.number().int().min(1).max(60).optional().default(14),
  }),
};

export const decideSuggestionSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    note: z.string().trim().max(400).optional().default(''),
    overrideRateMinor: z.coerce.number().int().min(0).nullable().optional(),
  }),
};
