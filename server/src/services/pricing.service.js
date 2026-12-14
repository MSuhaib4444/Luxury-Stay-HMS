import {
  Branch,
  CorporateRate,
  PolicyTemplate,
  PromoCode,
  PromoRedemption,
  RateOverride,
  RatePlan,
  RateRule,
  RoomType,
  SeasonalRate,
  ServiceCharge,
  TaxRule,
} from '../models/index.js';
import { getEffectiveSettings } from './settings.service.js';
import { computeExtrasQuote } from './extras.service.js';
import { resolveGuestTierForQuote } from './loyalty.service.js';
import { countNights, getNightDates, toBranchCalendarDay } from '../utils/dates.js';
import { calcPercent, formatMoney, roundByMode } from '../utils/money.js';
import { BadRequestError, ConflictError, NotFoundError, ValidationError } from '../utils/errors.js';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function describePenalty(penaltyType, penaltyValue, currency = 'USD') {
  if (penaltyType === 'None') return 'no fee';
  if (penaltyType === 'FirstNight') return 'a first-night room fee';
  if (penaltyType === 'Percent') return `${penaltyValue ?? 100}% of the total stay`;
  if (penaltyType === 'FlatMinor') return `a flat ${formatMoney(penaltyValue || 0, currency)} fee`;
  return 'the applicable fee';
}

export function buildCancellationPolicyText(policy, refundable = true, currency = 'USD') {
  if (!refundable) {
    return 'Non-refundable rate: full payment is due upon booking and cancellations or modifications are not eligible for a refund.';
  }
  if (!policy) {
    return 'Free cancellation until 24 hours before check-in, then a first-night room fee applies.';
  }
  if (policy.tiers?.length) {
    const sorted = [...policy.tiers].sort((a, b) => b.hoursBeforeCheckIn - a.hoursBeforeCheckIn);
    const clauses = sorted.map((t) =>
      t.penaltyType === 'None'
        ? `free cancellation until ${t.hoursBeforeCheckIn} hours before check-in`
        : `${describePenalty(t.penaltyType, t.penaltyValue, currency)} within ${t.hoursBeforeCheckIn} hours of arrival`
    );
    return `Guests receive ${clauses.join(', then ')}.`;
  }
  return `Free cancellation until ${policy.freeCancelHours ?? 24} hours before check-in, then ${describePenalty(policy.penaltyType, policy.penaltyValue, currency)} applies.`;
}

export function buildDepositPolicyText(
  policy,
  depositDueMinor,
  refundable = true,
  currency = 'USD'
) {
  if (!refundable && !policy) {
    return `Full prepayment of ${formatMoney(depositDueMinor, currency)} is required at booking.`;
  }
  if (!policy || depositDueMinor === 0) {
    return 'No advance deposit is required at booking; full balance is settled at the property.';
  }
  if (policy.depositPercent > 0) {
    return `A ${policy.depositPercent}% deposit (${formatMoney(depositDueMinor, currency)}) is required to confirm your reservation.`;
  }
  return `A deposit of ${formatMoney(depositDueMinor, currency)} is required to confirm your reservation.`;
}

function applyModifier(amountMinor, type, value, roundingRule) {
  if (!value) return amountMinor;
  if (type === 'FlatMinor') {
    return Math.max(0, amountMinor + value);
  }
  const delta = calcPercent(amountMinor, value, roundingRule);
  return Math.max(0, amountMinor + delta);
}

function sameId(a, b) {
  return Boolean(a && b && String(a) === String(b));
}

function isWithinCalendarRange(nightDate, startDate, endDate, tz) {
  if (startDate) {
    const startDay = toBranchCalendarDay(startDate, tz);
    if (nightDate.getTime() < startDay.getTime()) return false;
  }
  if (endDate) {
    const endDay = toBranchCalendarDay(endDate, tz);
    if (nightDate.getTime() > endDay.getTime()) return false;
  }
  return true;
}

function validateRatePlanEligibility({
  ratePlan,
  roomTypeId,
  nights,
  advanceDays,
  nightDates,
  loyaltyTier,
  companyCode,
}) {
  if (!ratePlan) return;
  if (!ratePlan.isActive) {
    throw new BadRequestError(`Rate plan "${ratePlan.name}" is currently inactive`);
  }

  const elig = ratePlan.eligibility || {};
  if (elig.minNights && nights < elig.minNights) {
    throw new ValidationError(
      `Rate plan "${ratePlan.name}" requires at least ${elig.minNights} night(s)`,
      [{ field: 'nights', message: `Minimum ${elig.minNights} night(s) required` }]
    );
  }
  if (elig.maxNights && nights > elig.maxNights) {
    throw new ValidationError(
      `Rate plan "${ratePlan.name}" allows at most ${elig.maxNights} night(s)`,
      [{ field: 'nights', message: `Maximum ${elig.maxNights} night(s) allowed` }]
    );
  }
  if (elig.minAdvanceDays && advanceDays < elig.minAdvanceDays) {
    throw new ValidationError(
      `Rate plan "${ratePlan.name}" must be booked at least ${elig.minAdvanceDays} day(s) in advance`,
      [{ field: 'checkIn', message: `Book at least ${elig.minAdvanceDays} days in advance` }]
    );
  }
  if (
    elig.maxAdvanceDays !== null &&
    elig.maxAdvanceDays !== undefined &&
    advanceDays > elig.maxAdvanceDays
  ) {
    throw new ValidationError(
      `Rate plan "${ratePlan.name}" is only available within ${elig.maxAdvanceDays} day(s) of arrival`,
      [{ field: 'checkIn', message: `Available within ${elig.maxAdvanceDays} days of arrival` }]
    );
  }
  if (
    elig.eligibleRoomTypes?.length > 0 &&
    !elig.eligibleRoomTypes.some((id) => sameId(id, roomTypeId))
  ) {
    throw new ValidationError(
      `Rate plan "${ratePlan.name}" is not eligible for the selected room type`,
      [{ field: 'ratePlanId', message: 'Not eligible for selected room type' }]
    );
  }
  if (elig.allowedDaysOfWeek?.length > 0) {
    const checkInDow = nightDates[0].getUTCDay();
    if (!elig.allowedDaysOfWeek.includes(checkInDow)) {
      throw new ValidationError(
        `Rate plan "${ratePlan.name}" is not available for ${DAY_NAMES[checkInDow]} check-ins`,
        [{ field: 'checkIn', message: 'Check-in day not eligible for this rate plan' }]
      );
    }
  }
  if (elig.loyaltyTiers?.length > 0) {
    const normalized = (loyaltyTier || '').toLowerCase();
    const allowed = elig.loyaltyTiers.map((t) => t.toLowerCase());
    if (!normalized || !allowed.includes(normalized)) {
      throw new ValidationError(
        `Rate plan "${ratePlan.name}" is restricted to ${elig.loyaltyTiers.join(', ')} loyalty members`,
        [{ field: 'loyaltyTier', message: 'Loyalty tier not eligible' }]
      );
    }
  }
  if (elig.requireCorporateCode && !companyCode) {
    throw new ValidationError(`Rate plan "${ratePlan.name}" requires a corporate company code`, [
      { field: 'companyCode', message: 'Corporate code is required' },
    ]);
  }
}

export async function validatePromo({
  branchId,
  code,
  roomTypeId = null,
  ratePlanId = null,
  nights = 1,
  subtotalMinor = 0,
  guestId = null,
  hasCorporateRate = false,
  hasOtherDiscounts = false,
  roundingRule = 'HalfUp',
  now = new Date(),
}) {
  const cleanCode = String(code || '')
    .trim()
    .toUpperCase();
  if (!cleanCode) {
    return {
      valid: false,
      promo: null,
      discountMinor: 0,
      reasonCode: 'MISSING_CODE',
      reason: 'Promo code is required',
    };
  }

  const promo = await PromoCode.findOne({ code: cleanCode }).lean();
  if (!promo) {
    return {
      valid: false,
      promo: null,
      discountMinor: 0,
      reasonCode: 'NOT_FOUND',
      reason: `Promo code "${cleanCode}" was not found`,
    };
  }

  if (!promo.isActive) {
    return {
      valid: false,
      promo,
      discountMinor: 0,
      reasonCode: 'INACTIVE',
      reason: `Promo code "${cleanCode}" is inactive`,
    };
  }

  if (promo.branch && branchId && !sameId(promo.branch, branchId)) {
    return {
      valid: false,
      promo,
      discountMinor: 0,
      reasonCode: 'WRONG_BRANCH',
      reason: `Promo code "${cleanCode}" is not valid at this branch`,
    };
  }

  const nowTs = new Date(now).getTime();
  if (nowTs < new Date(promo.validFrom).getTime()) {
    return {
      valid: false,
      promo,
      discountMinor: 0,
      reasonCode: 'NOT_YET_VALID',
      reason: `Promo code "${cleanCode}" is not active yet`,
    };
  }
  if (nowTs > new Date(promo.validTo).getTime()) {
    return {
      valid: false,
      promo,
      discountMinor: 0,
      reasonCode: 'EXPIRED',
      reason: `Promo code "${cleanCode}" has expired`,
    };
  }

  if (promo.maxUses !== null && promo.maxUses !== undefined && promo.usedCount >= promo.maxUses) {
    return {
      valid: false,
      promo,
      discountMinor: 0,
      reasonCode: 'USAGE_LIMIT_REACHED',
      reason: `Promo code "${cleanCode}" has reached its maximum usage limit`,
    };
  }

  if (guestId && promo.perGuestLimit) {
    const guestRedemptions = await PromoRedemption.countDocuments({
      promoCode: promo._id,
      guest: guestId,
    });
    if (guestRedemptions >= promo.perGuestLimit) {
      return {
        valid: false,
        promo,
        discountMinor: 0,
        reasonCode: 'GUEST_LIMIT_REACHED',
        reason: `You have already used promo code "${cleanCode}" the maximum number of times`,
      };
    }
  }

  if (promo.minNights && nights < promo.minNights) {
    return {
      valid: false,
      promo,
      discountMinor: 0,
      reasonCode: 'MIN_NIGHTS',
      reason: `Promo code "${cleanCode}" requires a minimum stay of ${promo.minNights} night(s)`,
    };
  }

  if (
    roomTypeId &&
    promo.eligibleRoomTypes?.length > 0 &&
    !promo.eligibleRoomTypes.some((id) => sameId(id, roomTypeId))
  ) {
    return {
      valid: false,
      promo,
      discountMinor: 0,
      reasonCode: 'INELIGIBLE_ROOM_TYPE',
      reason: `Promo code "${cleanCode}" does not apply to the selected room category`,
    };
  }

  if (
    ratePlanId &&
    promo.eligibleRatePlans?.length > 0 &&
    !promo.eligibleRatePlans.some((id) => sameId(id, ratePlanId))
  ) {
    return {
      valid: false,
      promo,
      discountMinor: 0,
      reasonCode: 'INELIGIBLE_RATE_PLAN',
      reason: `Promo code "${cleanCode}" does not apply to the selected rate plan`,
    };
  }

  if (promo.minSpendMinor && subtotalMinor < promo.minSpendMinor) {
    return {
      valid: false,
      promo,
      discountMinor: 0,
      reasonCode: 'MIN_SPEND',
      reason: `Promo code "${cleanCode}" requires a minimum subtotal of ${formatMoney(promo.minSpendMinor)}`,
    };
  }

  if (!promo.isStackable && (hasCorporateRate || hasOtherDiscounts)) {
    return {
      valid: false,
      promo,
      discountMinor: 0,
      reasonCode: 'NOT_STACKABLE',
      reason: `Promo code "${cleanCode}" is exclusive and cannot be combined with other discounts or corporate rates`,
    };
  }

  let discountMinor =
    promo.discountType === 'Percent'
      ? calcPercent(subtotalMinor, promo.discountValue, roundingRule)
      : promo.discountValue;

  if (promo.maxDiscountMinor !== null && promo.maxDiscountMinor !== undefined) {
    discountMinor = Math.min(discountMinor, promo.maxDiscountMinor);
  }
  discountMinor = Math.max(0, Math.min(discountMinor, subtotalMinor));

  return {
    valid: true,
    promo,
    discountMinor,
    reasonCode: null,
    reason: null,
  };
}

export async function redeemPromoCode({
  promoCodeId,
  bookingId,
  guestId,
  branchId,
  discountAppliedMinor,
  now = new Date(),
  session = null,
}) {
  const promo = await PromoCode.findOneAndUpdate(
    {
      _id: promoCodeId,
      isActive: true,
      validFrom: { $lte: now },
      validTo: { $gte: now },
      $or: [
        { maxUses: null },
        { maxUses: { $exists: false } },
        { $expr: { $lt: ['$usedCount', '$maxUses'] } },
      ],
    },
    { $inc: { usedCount: 1 } },
    { new: true, session }
  );

  if (!promo) {
    throw new ConflictError('Promo code is no longer valid or has reached its usage limit');
  }

  if (promo.perGuestLimit) {
    const existingForGuest = await PromoRedemption.countDocuments(
      { promoCode: promo._id, guest: guestId },
      { session }
    );
    if (existingForGuest >= promo.perGuestLimit) {
      if (!session) {
        await PromoCode.updateOne({ _id: promo._id }, { $inc: { usedCount: -1 } });
      }
      throw new ConflictError('Guest redemption limit reached for this promo code');
    }
  }

  const [redemption] = await PromoRedemption.create(
    [
      {
        promoCode: promo._id,
        booking: bookingId,
        guest: guestId,
        branch: branchId,
        discountAppliedMinor,
      },
    ],
    { session }
  );

  return { promo, redemption };
}

function selectWinningSeason(seasons, roomTypeId, ratePlanId, nightDate, tz) {
  const dow = nightDate.getUTCDay();
  const kindRank = { SpecialEvent: 3, Override: 2, Season: 1 };

  const matches = seasons.filter((s) => {
    if (!s.isActive) return false;
    if (s.roomType && !sameId(s.roomType, roomTypeId)) return false;
    if (s.ratePlan && !sameId(s.ratePlan, ratePlanId)) return false;
    if (s.daysOfWeek?.length > 0 && !s.daysOfWeek.includes(dow)) return false;
    return isWithinCalendarRange(nightDate, s.startDate, s.endDate, tz);
  });

  if (matches.length === 0) return null;

  matches.sort((a, b) => {
    if ((b.priority ?? 10) !== (a.priority ?? 10)) return (b.priority ?? 10) - (a.priority ?? 10);
    const kindDiff = (kindRank[b.kind] || 1) - (kindRank[a.kind] || 1);
    if (kindDiff !== 0) return kindDiff;
    const rtScoreA = a.roomType ? 1 : 0;
    const rtScoreB = b.roomType ? 1 : 0;
    if (rtScoreB !== rtScoreA) return rtScoreB - rtScoreA;
    const rpScoreA = a.ratePlan ? 1 : 0;
    const rpScoreB = b.ratePlan ? 1 : 0;
    if (rpScoreB !== rpScoreA) return rpScoreB - rpScoreA;
    return new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime();
  });

  return matches[0];
}

function selectCalendarOverride(overrides, roomTypeId, ratePlanId, nightDate) {
  const nightTs = nightDate.getTime();
  const matches = overrides.filter((ov) => {
    if (ov.isBlackout) return false;
    if (ov.overrideRateMinor === null || ov.overrideRateMinor === undefined) return false;
    if (new Date(ov.date).getTime() !== nightTs) return false;
    if (ov.roomType && !sameId(ov.roomType, roomTypeId)) return false;
    if (ov.ratePlan && !sameId(ov.ratePlan, ratePlanId)) return false;
    return true;
  });

  if (matches.length === 0) return null;
  matches.sort((a, b) => {
    const scoreA = (a.roomType ? 2 : 0) + (a.ratePlan ? 1 : 0);
    const scoreB = (b.roomType ? 2 : 0) + (b.ratePlan ? 1 : 0);
    return scoreB - scoreA;
  });
  return matches[0];
}

function findBlackout(overrides, roomTypeId, ratePlanId, nightDate) {
  const nightTs = nightDate.getTime();
  return (
    overrides.find((ov) => {
      if (!ov.isBlackout) return false;
      if (new Date(ov.date).getTime() !== nightTs) return false;
      if (ov.roomType && !sameId(ov.roomType, roomTypeId)) return false;
      if (ov.ratePlan && !sameId(ov.ratePlan, ratePlanId)) return false;
      return true;
    }) || null
  );
}

function selectDayOfWeekRules(rules, roomTypeId, ratePlanId, nightDate, tz) {
  const dow = nightDate.getUTCDay();
  return rules
    .filter((r) => {
      if (!r.isActive || r.ruleType !== 'DayOfWeek') return false;
      if (r.roomType && !sameId(r.roomType, roomTypeId)) return false;
      if (r.ratePlan && !sameId(r.ratePlan, ratePlanId)) return false;
      const cond = r.conditions || {};
      if (!cond.daysOfWeek?.includes(dow)) return false;
      return isWithinCalendarRange(nightDate, cond.startDate, cond.endDate, tz);
    })
    .sort((a, b) => (b.priority ?? 10) - (a.priority ?? 10));
}

function pickBestMatchingRule(rules, predicate) {
  const matches = rules.filter(predicate).sort((a, b) => (b.priority ?? 10) - (a.priority ?? 10));
  return matches[0] || null;
}

function computeRuleDiscountMinor(baseMinor, rule, roundingRule) {
  if (!rule) return 0;
  const magnitude = Math.abs(rule.adjustmentValue || 0);
  if (rule.adjustmentValue > 0) {
    return 0;
  }
  const raw =
    rule.adjustmentType === 'Percent' ? calcPercent(baseMinor, magnitude, roundingRule) : magnitude;
  return Math.max(0, Math.min(raw, baseMinor));
}

export async function quote({
  branchId,
  roomTypeId,
  ratePlanId = null,
  checkIn,
  checkOut,
  adults = 2,
  children = 0,
  childAges = null,
  quantity = 1,
  promoCode = null,
  companyCode = null,
  loyaltyTier = null,
  guestId = null,
  extras = [],
  now = new Date(),
  ignoreBlackouts = false,
}) {
  if (!branchId || !roomTypeId) {
    throw new ValidationError('branchId and roomTypeId are required for a pricing quote');
  }

  const branch = await Branch.findOne({ _id: branchId, isDeleted: false })
    .select('name code timezone currency')
    .lean();
  if (!branch) throw new NotFoundError('Branch not found');

  const tz = branch.timezone || 'UTC';
  let nights = 0;
  let nightDates = [];
  try {
    nights = countNights(checkIn, checkOut, tz);
    nightDates = getNightDates(checkIn, checkOut, tz);
  } catch {
    throw new ValidationError('Invalid check-in or check-out date');
  }

  if (nights < 1) {
    throw new ValidationError('Check-out date must be at least 1 night after check-in date');
  }

  const roomType = await RoomType.findOne({
    _id: roomTypeId,
    branch: branchId,
    isArchived: { $ne: true },
  }).lean();
  if (!roomType) throw new NotFoundError('Room type not found for this branch');

  let ratePlan = null;
  if (ratePlanId) {
    ratePlan = await RatePlan.findOne({ _id: ratePlanId, branch: branchId })
      .populate('policyTemplate')
      .populate('depositPolicyTemplate')
      .lean();
    if (!ratePlan) throw new NotFoundError('Rate plan not found for this branch');
  }

  const checkInDay = nightDates[0];
  const checkOutDay = toBranchCalendarDay(checkOut, tz);
  const nowDay = toBranchCalendarDay(now, tz);
  const advanceDays = Math.max(0, countNights(nowDay, checkInDay, tz));

  const resolvedTierDoc =
    loyaltyTier || guestId
      ? await resolveGuestTierForQuote({ guestId, loyaltyTierName: loyaltyTier })
      : null;
  const effectiveLoyaltyTier = loyaltyTier || resolvedTierDoc?.name || null;

  validateRatePlanEligibility({
    ratePlan,
    roomTypeId,
    nights,
    advanceDays,
    nightDates,
    loyaltyTier: effectiveLoyaltyTier,
    companyCode,
  });

  const [
    effectiveSettings,
    taxRules,
    serviceCharges,
    seasonalRates,
    overrides,
    rateRules,
    corporateRates,
    defaultCancelPolicy,
    defaultDepositPolicy,
    defaultChildPolicy,
  ] = await Promise.all([
    getEffectiveSettings(branchId),
    TaxRule.find({ branch: branchId, isActive: true }).sort({ isCompound: 1, code: 1 }).lean(),
    ServiceCharge.find({ branch: branchId, isActive: true }).sort({ name: 1 }).lean(),
    SeasonalRate.find({
      branch: branchId,
      isActive: true,
      startDate: { $lte: checkOutDay },
      endDate: { $gte: checkInDay },
    }).lean(),
    RateOverride.find({
      branch: branchId,
      date: { $in: nightDates },
    }).lean(),
    RateRule.find({ branch: branchId, isActive: true }).lean(),
    companyCode
      ? CorporateRate.find({
          branch: branchId,
          companyCode: String(companyCode).trim().toUpperCase(),
          isActive: true,
        }).lean()
      : Promise.resolve([]),
    !ratePlan?.policyTemplate
      ? PolicyTemplate.findOne({ branch: branchId, type: 'Cancellation', isDefault: true }).lean()
      : Promise.resolve(null),
    !ratePlan?.depositPolicyTemplate
      ? PolicyTemplate.findOne({ branch: branchId, type: 'Deposit', isDefault: true }).lean()
      : Promise.resolve(null),
    PolicyTemplate.findOne({ branch: branchId, type: 'ChildAndPet', isDefault: true }).lean(),
  ]);

  const settings = effectiveSettings.resolved || {};
  const roundingRule = settings['finance.roundingRule'] || 'HalfUp';
  const tourismFeePerUnit = settings['finance.tourismFeeMinor'] || 0;
  const tourismFeePer = settings['finance.tourismFeePer'] || 'Night';

  let corporateRate = null;
  if (companyCode) {
    const validCorps = corporateRates.filter((cr) => {
      if (cr.roomType && !sameId(cr.roomType, roomTypeId)) return false;
      if (cr.ratePlan && !sameId(cr.ratePlan, ratePlanId)) return false;
      if (cr.validFrom && new Date(now).getTime() < new Date(cr.validFrom).getTime()) return false;
      if (cr.validTo && new Date(now).getTime() > new Date(cr.validTo).getTime()) return false;
      return true;
    });
    validCorps.sort((a, b) => {
      const scoreA = (a.roomType ? 2 : 0) + (a.ratePlan ? 1 : 0);
      const scoreB = (b.roomType ? 2 : 0) + (b.ratePlan ? 1 : 0);
      return scoreB - scoreA;
    });
    corporateRate = validCorps[0] || null;
    if (!corporateRate) {
      throw new ValidationError(`Corporate code "${companyCode}" is not valid for this selection`, [
        { field: 'companyCode', message: 'Invalid or expired corporate rate code' },
      ]);
    }
  }

  const includedAdults = roomType.includedAdults ?? 2;
  const extraAdultsCount = Math.max(0, adults - includedAdults);
  const perNightExtraAdultMinor = extraAdultsCount * (roomType.extraAdultMinor ?? 0);

  const childFreeAge = roomType.childFreeAge ?? defaultChildPolicy?.childFreeAge ?? 12;
  let chargeableChildrenCount = children;
  if (Array.isArray(childAges) && childAges.length > 0) {
    chargeableChildrenCount = childAges.filter((age) => Number(age) > childFreeAge).length;
  }
  const perNightExtraChildMinor = chargeableChildrenCount * (roomType.extraChildMinor ?? 0);

  const perNightMealAdultMinor = (ratePlan?.mealSupplementAdultMinor ?? 0) * adults;
  const perNightMealChildMinor = (ratePlan?.mealSupplementChildMinor ?? 0) * children;
  const perNightMealTotalMinor = perNightMealAdultMinor + perNightMealChildMinor;

  const nightlyBreakdown = [];
  let roomSubtotalMinor = 0;
  let extraGuestSubtotalMinor = 0;
  let mealSubtotalMinor = 0;

  for (const nightDate of nightDates) {
    const isoDate = nightDate.toISOString().slice(0, 10);
    const blackout = findBlackout(overrides, roomTypeId, ratePlanId, nightDate);
    if (blackout && !ignoreBlackouts) {
      throw new ConflictError(
        `Rates unavailable: ${isoDate} is a blackout date${blackout.reason ? ` (${blackout.reason})` : ''}`
      );
    }

    const baseMinor = roomType.baseRateMinor;
    let workingRoomMinor = baseMinor;
    let sourceLabel = 'Base Rate';
    let appliedSeason = null;
    let appliedOverride = null;

    const calOverride = selectCalendarOverride(overrides, roomTypeId, ratePlanId, nightDate);
    if (calOverride) {
      workingRoomMinor = calOverride.overrideRateMinor;
      sourceLabel = calOverride.reason || 'Calendar Override';
      appliedOverride = {
        id: String(calOverride._id),
        rateMinor: calOverride.overrideRateMinor,
        source: calOverride.source,
        reason: calOverride.reason,
      };
    } else {
      const season = selectWinningSeason(seasonalRates, roomTypeId, ratePlanId, nightDate, tz);
      if (season) {
        if (season.overrideRateMinor !== null && season.overrideRateMinor !== undefined) {
          workingRoomMinor = season.overrideRateMinor;
        } else {
          workingRoomMinor = calcPercent(baseMinor, season.multiplierPercent ?? 100, roundingRule);
        }
        sourceLabel = season.name;
        appliedSeason = {
          id: String(season._id),
          name: season.name,
          kind: season.kind,
          priority: season.priority,
          multiplierPercent: season.multiplierPercent,
          overrideRateMinor: season.overrideRateMinor,
        };
      }
    }

    const dowRules = selectDayOfWeekRules(rateRules, roomTypeId, ratePlanId, nightDate, tz);
    const dowAdjustments = [];
    for (const rule of dowRules) {
      const before = workingRoomMinor;
      workingRoomMinor = applyModifier(
        workingRoomMinor,
        rule.adjustmentType,
        rule.adjustmentValue,
        roundingRule
      );
      dowAdjustments.push({
        id: String(rule._id),
        name: rule.name,
        adjustmentType: rule.adjustmentType,
        adjustmentValue: rule.adjustmentValue,
        deltaMinor: workingRoomMinor - before,
      });
    }

    const beforePlanMinor = workingRoomMinor;
    if (ratePlan && ratePlan.modifierValue) {
      workingRoomMinor = applyModifier(
        workingRoomMinor,
        ratePlan.modifierType,
        ratePlan.modifierValue,
        roundingRule
      );
    }

    const nightRoomLineMinor = workingRoomMinor * quantity;
    const nightExtraGuestLineMinor = (perNightExtraAdultMinor + perNightExtraChildMinor) * quantity;
    const nightMealLineMinor = perNightMealTotalMinor * quantity;
    const nightTotalMinor = nightRoomLineMinor + nightExtraGuestLineMinor + nightMealLineMinor;

    roomSubtotalMinor += nightRoomLineMinor;
    extraGuestSubtotalMinor += nightExtraGuestLineMinor;
    mealSubtotalMinor += nightMealLineMinor;

    nightlyBreakdown.push({
      date: isoDate,
      dayOfWeek: DAY_NAMES[nightDate.getUTCDay()],
      isBlackout: Boolean(blackout),
      baseRateMinor: baseMinor,
      sourceLabel,
      appliedSeason,
      appliedOverride,
      dowAdjustments,
      ratePlanDeltaMinor: workingRoomMinor - beforePlanMinor,
      nightlyRoomRateMinor: workingRoomMinor,
      extraAdultMinor: perNightExtraAdultMinor,
      extraChildMinor: perNightExtraChildMinor,
      mealSupplementMinor: perNightMealTotalMinor,
      quantity,
      nightTotalMinor,
    });
  }

  const preDiscountSubtotalMinor = roomSubtotalMinor + extraGuestSubtotalMinor + mealSubtotalMinor;

  const discounts = [];
  const suppressedDiscounts = [];
  let runningSubtotal = preDiscountSubtotalMinor;

  if (corporateRate) {
    let corpDiscountMinor = 0;
    if (corporateRate.pricingMode === 'FixedRateMinor' && corporateRate.fixedRateMinor !== null) {
      const targetRoomStayMinor = corporateRate.fixedRateMinor * nights * quantity;
      corpDiscountMinor = Math.max(0, roomSubtotalMinor - targetRoomStayMinor);
    } else if (corporateRate.discountPercent > 0) {
      corpDiscountMinor = calcPercent(runningSubtotal, corporateRate.discountPercent, roundingRule);
    }
    corpDiscountMinor = Math.min(corpDiscountMinor, runningSubtotal);
    if (corpDiscountMinor > 0) {
      runningSubtotal -= corpDiscountMinor;
      discounts.push({
        order: 1,
        type: 'Corporate',
        code: corporateRate.companyCode,
        name: `${corporateRate.companyName} (${corporateRate.companyCode})`,
        amountMinor: corpDiscountMinor,
      });
    }
  }

  const losRule = pickBestMatchingRule(rateRules, (r) => {
    if (!r.isActive || r.ruleType !== 'LengthOfStay') return false;
    if (r.roomType && !sameId(r.roomType, roomTypeId)) return false;
    if (r.ratePlan && !sameId(r.ratePlan, ratePlanId)) return false;
    const cond = r.conditions || {};
    if (cond.minNights && nights < cond.minNights) return false;
    if (cond.maxNights && nights > cond.maxNights) return false;
    if (cond.startDate || cond.endDate) {
      if (!isWithinCalendarRange(checkInDay, cond.startDate, cond.endDate, tz)) return false;
    }
    return r.adjustmentValue < 0;
  });

  const advanceRule = pickBestMatchingRule(rateRules, (r) => {
    if (!r.isActive || r.ruleType !== 'AdvanceBooking') return false;
    if (r.roomType && !sameId(r.roomType, roomTypeId)) return false;
    if (r.ratePlan && !sameId(r.ratePlan, ratePlanId)) return false;
    const cond = r.conditions || {};
    if (
      cond.minAdvanceDays !== null &&
      cond.minAdvanceDays !== undefined &&
      advanceDays < cond.minAdvanceDays
    ) {
      return false;
    }
    if (
      cond.maxAdvanceDays !== null &&
      cond.maxAdvanceDays !== undefined &&
      advanceDays > cond.maxAdvanceDays
    ) {
      return false;
    }
    if (cond.startDate || cond.endDate) {
      if (!isWithinCalendarRange(checkInDay, cond.startDate, cond.endDate, tz)) return false;
    }
    return r.adjustmentValue < 0;
  });

  const loyaltyRule = effectiveLoyaltyTier
    ? pickBestMatchingRule(rateRules, (r) => {
        if (!r.isActive || r.ruleType !== 'Loyalty') return false;
        if (r.roomType && !sameId(r.roomType, roomTypeId)) return false;
        if (r.ratePlan && !sameId(r.ratePlan, ratePlanId)) return false;
        const tiers = (r.conditions?.loyaltyTiers || []).map((t) => t.toLowerCase());
        if (!tiers.includes(String(effectiveLoyaltyTier).toLowerCase())) return false;
        return r.adjustmentValue < 0;
      })
    : null;

  let promoValidation = null;
  if (promoCode) {
    promoValidation = await validatePromo({
      branchId,
      code: promoCode,
      roomTypeId,
      ratePlanId,
      nights,
      subtotalMinor: runningSubtotal,
      guestId,
      hasCorporateRate: Boolean(corporateRate && discounts.some((d) => d.type === 'Corporate')),
      hasOtherDiscounts: false,
      roundingRule,
      now,
    });
    if (!promoValidation.valid) {
      throw new ValidationError(promoValidation.reason, [
        {
          field: 'promoCode',
          code: promoValidation.reasonCode,
          message: promoValidation.reason,
        },
      ]);
    }
  }

  const suppressAutoDiscounts = Boolean(
    promoValidation?.valid && !promoValidation.promo.isStackable
  );

  if (losRule) {
    if (suppressAutoDiscounts) {
      suppressedDiscounts.push({
        type: 'LengthOfStay',
        name: losRule.name,
        reason: `Suppressed because exclusive promo "${promoValidation.promo.code}" cannot stack`,
      });
    } else {
      const amount = computeRuleDiscountMinor(runningSubtotal, losRule, roundingRule);
      if (amount > 0) {
        runningSubtotal -= amount;
        discounts.push({
          order: 2,
          type: 'LengthOfStay',
          name: losRule.name,
          adjustmentType: losRule.adjustmentType,
          adjustmentValue: losRule.adjustmentValue,
          amountMinor: amount,
        });
      }
    }
  }

  if (advanceRule) {
    if (suppressAutoDiscounts) {
      suppressedDiscounts.push({
        type: 'AdvanceBooking',
        name: advanceRule.name,
        reason: `Suppressed because exclusive promo "${promoValidation.promo.code}" cannot stack`,
      });
    } else {
      const amount = computeRuleDiscountMinor(runningSubtotal, advanceRule, roundingRule);
      if (amount > 0) {
        runningSubtotal -= amount;
        discounts.push({
          order: 3,
          type: advanceRule.offerCategory === 'LastMinute' ? 'LastMinute' : 'EarlyBird',
          name: advanceRule.name,
          adjustmentType: advanceRule.adjustmentType,
          adjustmentValue: advanceRule.adjustmentValue,
          amountMinor: amount,
        });
      }
    }
  }

  if (loyaltyRule) {
    if (suppressAutoDiscounts) {
      suppressedDiscounts.push({
        type: 'Loyalty',
        name: loyaltyRule.name,
        reason: `Suppressed because exclusive promo "${promoValidation.promo.code}" cannot stack`,
      });
    } else {
      const amount = computeRuleDiscountMinor(runningSubtotal, loyaltyRule, roundingRule);
      if (amount > 0) {
        runningSubtotal -= amount;
        discounts.push({
          order: 4,
          type: 'Loyalty',
          name: loyaltyRule.name,
          adjustmentType: loyaltyRule.adjustmentType,
          adjustmentValue: loyaltyRule.adjustmentValue,
          amountMinor: amount,
        });
      }
    }
  } else if (resolvedTierDoc && (resolvedTierDoc.discountPercent || 0) > 0) {
    const tierDiscountName = `${resolvedTierDoc.name} Member Benefit (${resolvedTierDoc.discountPercent}% off)`;
    if (suppressAutoDiscounts) {
      suppressedDiscounts.push({
        type: 'Loyalty',
        name: tierDiscountName,
        reason: `Suppressed because exclusive promo "${promoValidation.promo.code}" cannot stack`,
      });
    } else {
      const amount = calcPercent(runningSubtotal, resolvedTierDoc.discountPercent, roundingRule);
      if (amount > 0) {
        runningSubtotal -= amount;
        discounts.push({
          order: 4,
          type: 'Loyalty',
          name: tierDiscountName,
          adjustmentType: 'Percent',
          adjustmentValue: -resolvedTierDoc.discountPercent,
          amountMinor: amount,
        });
      }
    }
  }

  let appliedPromo = null;
  if (promoValidation?.valid) {
    const finalPromoCheck = await validatePromo({
      branchId,
      code: promoCode,
      roomTypeId,
      ratePlanId,
      nights,
      subtotalMinor: runningSubtotal,
      guestId,
      hasCorporateRate: false,
      hasOtherDiscounts: false,
      roundingRule,
      now,
    });
    if (!finalPromoCheck.valid) {
      throw new ValidationError(finalPromoCheck.reason, [
        {
          field: 'promoCode',
          code: finalPromoCheck.reasonCode,
          message: finalPromoCheck.reason,
        },
      ]);
    }
    if (finalPromoCheck.discountMinor > 0) {
      runningSubtotal -= finalPromoCheck.discountMinor;
      discounts.push({
        order: 5,
        type: 'PromoCode',
        code: finalPromoCheck.promo.code,
        name: finalPromoCheck.promo.description || `Promo ${finalPromoCheck.promo.code}`,
        isStackable: finalPromoCheck.promo.isStackable,
        amountMinor: finalPromoCheck.discountMinor,
      });
    }
    appliedPromo = {
      _id: String(finalPromoCheck.promo._id),
      code: finalPromoCheck.promo.code,
      discountType: finalPromoCheck.promo.discountType,
      discountValue: finalPromoCheck.promo.discountValue,
      isStackable: finalPromoCheck.promo.isStackable,
      discountMinor: finalPromoCheck.discountMinor,
    };
  }

  const discountTotalMinor = preDiscountSubtotalMinor - runningSubtotal;
  const netSubtotalMinor = runningSubtotal;

  const serviceChargeLines = [];
  let serviceChargeMinor = 0;
  for (const sc of serviceCharges) {
    if (!sc.appliesTo?.includes('Room')) continue;
    const pctPart = sc.ratePercent
      ? calcPercent(netSubtotalMinor, sc.ratePercent, roundingRule)
      : 0;
    const flatPart = (sc.flatMinor || 0) * quantity;
    const amountMinor = pctPart + flatPart;
    serviceChargeMinor += amountMinor;
    serviceChargeLines.push({
      id: String(sc._id),
      name: sc.name,
      ratePercent: sc.ratePercent,
      flatMinor: sc.flatMinor,
      amountMinor,
    });
  }

  let tourismFeeMinor = 0;
  if (tourismFeePerUnit > 0) {
    if (tourismFeePer === 'Stay') {
      tourismFeeMinor = tourismFeePerUnit * quantity;
    } else if (tourismFeePer === 'PersonNight') {
      tourismFeeMinor = tourismFeePerUnit * (adults + children) * nights;
    } else {
      tourismFeeMinor = tourismFeePerUnit * nights * quantity;
    }
  }

  const roomTaxes = taxRules.filter((t) => t.appliesTo?.includes('Room'));
  const inclusiveTaxes = roomTaxes.filter((t) => t.isInclusive);
  const exclusiveNonCompound = roomTaxes.filter((t) => !t.isInclusive && !t.isCompound);
  const exclusiveCompound = roomTaxes.filter((t) => !t.isInclusive && t.isCompound);

  const taxLines = [];
  let inclusiveTaxMinor = 0;

  if (inclusiveTaxes.length > 0) {
    const totalInclusivePercent = inclusiveTaxes.reduce((sum, t) => sum + t.ratePercent, 0);
    const totalExtracted =
      totalInclusivePercent > 0
        ? roundByMode(
            (netSubtotalMinor * totalInclusivePercent) / (100 + totalInclusivePercent),
            roundingRule
          )
        : 0;
    let allocated = 0;
    inclusiveTaxes.forEach((t, idx) => {
      const amount =
        idx === inclusiveTaxes.length - 1
          ? totalExtracted - allocated
          : totalInclusivePercent > 0
            ? roundByMode((totalExtracted * t.ratePercent) / totalInclusivePercent, roundingRule)
            : 0;
      allocated += amount;
      inclusiveTaxMinor += amount;
      taxLines.push({
        id: String(t._id),
        code: t.code,
        name: t.name,
        ratePercent: t.ratePercent,
        isInclusive: true,
        isCompound: false,
        amountMinor: amount,
      });
    });
  }

  let exclusiveNonCompoundMinor = 0;
  for (const t of exclusiveNonCompound) {
    const amount = calcPercent(netSubtotalMinor, t.ratePercent, roundingRule);
    exclusiveNonCompoundMinor += amount;
    taxLines.push({
      id: String(t._id),
      code: t.code,
      name: t.name,
      ratePercent: t.ratePercent,
      isInclusive: false,
      isCompound: false,
      amountMinor: amount,
    });
  }

  let exclusiveCompoundMinor = 0;
  const compoundBaseMinor = netSubtotalMinor + serviceChargeMinor + exclusiveNonCompoundMinor;
  for (const t of exclusiveCompound) {
    const amount = calcPercent(compoundBaseMinor, t.ratePercent, roundingRule);
    exclusiveCompoundMinor += amount;
    taxLines.push({
      id: String(t._id),
      code: t.code,
      name: t.name,
      ratePercent: t.ratePercent,
      isInclusive: false,
      isCompound: true,
      amountMinor: amount,
    });
  }

  const exclusiveTaxMinor = exclusiveNonCompoundMinor + exclusiveCompoundMinor;
  const taxTotalMinor = exclusiveTaxMinor + inclusiveTaxMinor;
  const netExTaxSubtotalMinor = netSubtotalMinor - inclusiveTaxMinor;
  const { items: extrasItems, extrasTotalMinor } = computeExtrasQuote(extras, nights);
  const stayGrandTotalMinor =
    netSubtotalMinor + serviceChargeMinor + tourismFeeMinor + exclusiveTaxMinor;
  const grandTotalMinor = stayGrandTotalMinor + extrasTotalMinor;

  const refundable = ratePlan ? ratePlan.refundable : true;
  const cancelPolicyDoc = ratePlan?.policyTemplate || defaultCancelPolicy || null;
  const depositPolicyDoc = ratePlan?.depositPolicyTemplate || defaultDepositPolicy || null;

  let depositDueMinor = 0;
  if (!refundable && !depositPolicyDoc) {
    depositDueMinor = grandTotalMinor;
  } else if (depositPolicyDoc) {
    if (depositPolicyDoc.depositPercent > 0) {
      depositDueMinor = calcPercent(grandTotalMinor, depositPolicyDoc.depositPercent, roundingRule);
    } else if (depositPolicyDoc.feeMinor > 0) {
      depositDueMinor = depositPolicyDoc.feeMinor;
    }
    depositDueMinor = Math.min(grandTotalMinor, Math.max(0, depositDueMinor));
  }

  const cancellationPolicyText = buildCancellationPolicyText(
    cancelPolicyDoc,
    refundable,
    branch.currency
  );
  const depositPolicyText = buildDepositPolicyText(
    depositPolicyDoc,
    depositDueMinor,
    refundable,
    branch.currency
  );

  const totals = {
    roomSubtotalMinor,
    extraGuestSubtotalMinor,
    mealSubtotalMinor,
    preDiscountSubtotalMinor,
    discountTotalMinor,
    netSubtotalMinor,
    netExTaxSubtotalMinor,
    serviceChargeMinor,
    tourismFeeMinor,
    inclusiveTaxMinor,
    exclusiveTaxMinor,
    taxTotalMinor,
    extrasTotalMinor,
    grandTotalMinor,
    depositDueMinor,
  };

  const snapshot = {
    version: 1,
    quotedAt: new Date(now).toISOString(),
    branchId: String(branch._id),
    branchCode: branch.code,
    currency: branch.currency || 'USD',
    timezone: tz,
    roundingRule,
    checkIn: checkInDay.toISOString().slice(0, 10),
    checkOut: checkOutDay.toISOString().slice(0, 10),
    nights,
    quantity,
    adults,
    children,
    roomType: {
      _id: String(roomType._id),
      code: roomType.code,
      name: roomType.name,
      baseRateMinor: roomType.baseRateMinor,
      includedAdults,
      extraAdultMinor: roomType.extraAdultMinor ?? 0,
      extraChildMinor: roomType.extraChildMinor ?? 0,
      childFreeAge,
    },
    ratePlan: ratePlan
      ? {
          _id: String(ratePlan._id),
          code: ratePlan.code,
          name: ratePlan.name,
          planCategory: ratePlan.planCategory,
          mealPlan: ratePlan.mealPlan,
          refundable: ratePlan.refundable,
          modifierType: ratePlan.modifierType,
          modifierValue: ratePlan.modifierValue,
          mealSupplementAdultMinor: ratePlan.mealSupplementAdultMinor ?? 0,
          mealSupplementChildMinor: ratePlan.mealSupplementChildMinor ?? 0,
        }
      : null,
    promoCode: appliedPromo,
    companyCode: corporateRate ? corporateRate.companyCode : null,
    loyaltyTier: effectiveLoyaltyTier || null,
    loyaltyBenefits: resolvedTierDoc
      ? {
          tierName: resolvedTierDoc.name,
          slug: resolvedTierDoc.slug,
          discountPercent: resolvedTierDoc.discountPercent || 0,
          lateCheckoutHours: resolvedTierDoc.lateCheckoutHours || 0,
          upgradePriority: resolvedTierDoc.upgradePriority || 1,
          pointsMultiplier: resolvedTierDoc.pointsMultiplier || 1,
          perks: resolvedTierDoc.perks || [],
        }
      : null,
    nightlyBreakdown,
    discounts,
    suppressedDiscounts,
    serviceCharges: serviceChargeLines,
    taxes: taxLines,
    extras: extrasItems,
    totals,
    cancellationPolicy: {
      refundable,
      summary: cancellationPolicyText,
      freeCancelHours: cancelPolicyDoc?.freeCancelHours ?? (refundable ? 24 : 0),
      penaltyType: cancelPolicyDoc?.penaltyType ?? (refundable ? 'FirstNight' : 'Percent'),
      penaltyValue: cancelPolicyDoc?.penaltyValue ?? 100,
    },
    depositPolicy: {
      summary: depositPolicyText,
      depositPercent: depositPolicyDoc?.depositPercent ?? (refundable ? 0 : 100),
      depositDueMinor,
    },
  };

  return {
    currency: branch.currency || 'USD',
    timezone: tz,
    roundingRule,
    nights,
    quantity,
    adults,
    children,
    nightlyBreakdown,
    discounts,
    suppressedDiscounts,
    appliedPromo,
    corporateRate: corporateRate
      ? {
          _id: String(corporateRate._id),
          companyCode: corporateRate.companyCode,
          companyName: corporateRate.companyName,
          pricingMode: corporateRate.pricingMode,
          discountPercent: corporateRate.discountPercent,
          fixedRateMinor: corporateRate.fixedRateMinor,
        }
      : null,
    serviceCharges: serviceChargeLines,
    taxes: taxLines,
    extras: extrasItems,
    totals,
    depositDueMinor,
    loyaltyBenefits: snapshot.loyaltyBenefits,
    cancellationPolicy: cancellationPolicyText,
    depositPolicy: depositPolicyText,
    snapshot,
  };
}
