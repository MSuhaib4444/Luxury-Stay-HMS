import {
  CorporateRate,
  PolicyTemplate,
  PromoCode,
  RatePlan,
  RateRule,
  SeasonalRate,
} from '../../models/index.js';
import * as ratesAdminService from '../../services/ratesAdmin.service.js';
import { toBranchCalendarDay } from '../../utils/dates.js';
import { BRANCHES, CORPORATE_ACCOUNTS, buildPromoCodes } from '../data/catalog.js';
import { asReq } from '../lib/context.js';

const MS_PER_DAY = 86_400_000;

// Pricing setup: seasons, rate plans, rules, corporate accounts, and promo codes
export async function seedPricing({ adminUser, branches, staffByBranch, todayUtc }) {
  const adminReq = asReq(adminUser, null);
  const ratePlansByBranch = {};
  const corporateRatesByBranch = {};

  for (const cfg of BRANCHES) {
    const branch = branches[cfg.key];
    const mgr = staffByBranch[cfg.key].find((u) => u.role?.name === 'Branch Manager') || adminUser;
    const mgrReq = asReq(mgr, branch._id);

    const [flexCancel, nrsCancel, stdDeposit, fullDeposit] = await Promise.all([
      PolicyTemplate.findOne({ branch: branch._id, type: 'Cancellation', isDefault: true }).lean(),
      PolicyTemplate.findOne({ branch: branch._id, type: 'Cancellation', isDefault: false }).lean(),
      PolicyTemplate.findOne({ branch: branch._id, type: 'Deposit', isDefault: true }).lean(),
      PolicyTemplate.findOne({ branch: branch._id, type: 'Deposit', isDefault: false }).lean(),
    ]);

    // 1. Seasons & Events
    const existingSeasons = await SeasonalRate.find({ branch: branch._id }).lean();
    if (existingSeasons.length === 0) {
      for (const [
        name,
        kind,
        startOffsetDays,
        endOffsetDays,
        multiplierPercent,
        priority,
      ] of cfg.seasons) {
        const startDate = new Date(todayUtc.getTime() + startOffsetDays * MS_PER_DAY)
          .toISOString()
          .slice(0, 10);
        const endDate = new Date(todayUtc.getTime() + endOffsetDays * MS_PER_DAY)
          .toISOString()
          .slice(0, 10);
        await ratesAdminService.createSeason(mgrReq, {
          branch: String(branch._id),
          name,
          kind,
          description: `${name} seasonal rate schedule for ${cfg.name}.`,
          startDate,
          endDate,
          multiplierPercent,
          priority,
          isActive: true,
        });
      }
    }

    // 2. Five Rate Plans per branch
    const planSpecs = [
      {
        code: 'RO',
        name: 'Room Only',
        planCategory: 'RoomOnly',
        mealPlan: 'RoomOnly',
        refundable: true,
        modifierType: 'Percent',
        modifierValue: 0,
        mealSupplementAdultMinor: 0,
        mealSupplementChildMinor: 0,
        policyTemplate: flexCancel?._id || null,
        depositPolicyTemplate: stdDeposit?._id || null,
        isDefault: true,
        description: 'Best available room-only rate with standard cancellation flexibility.',
      },
      {
        code: 'BB',
        name: 'Bed & Breakfast',
        planCategory: 'BedAndBreakfast',
        mealPlan: 'BedAndBreakfast',
        refundable: true,
        modifierType: 'Percent',
        modifierValue: 0,
        mealSupplementAdultMinor: cfg.mealSupplements.bb[0],
        mealSupplementChildMinor: cfg.mealSupplements.bb[1],
        policyTemplate: flexCancel?._id || null,
        depositPolicyTemplate: stdDeposit?._id || null,
        isDefault: false,
        description: 'Includes daily à la carte and buffet breakfast for registered guests.',
      },
      {
        code: 'HB',
        name: 'Half Board',
        planCategory: 'HalfBoard',
        mealPlan: 'HalfBoard',
        refundable: true,
        modifierType: 'Percent',
        modifierValue: 0,
        mealSupplementAdultMinor: cfg.mealSupplements.hb[0],
        mealSupplementChildMinor: cfg.mealSupplements.hb[1],
        policyTemplate: flexCancel?._id || null,
        depositPolicyTemplate: stdDeposit?._id || null,
        isDefault: false,
        description: 'Includes daily breakfast and signature three-course dinner service.',
      },
      {
        code: 'FLEX',
        name: 'Flexible Privilege Rate',
        planCategory: 'Flexible',
        mealPlan: 'BedAndBreakfast',
        refundable: true,
        modifierType: 'Percent',
        modifierValue: 5,
        mealSupplementAdultMinor: Math.round(cfg.mealSupplements.bb[0] * 0.5),
        mealSupplementChildMinor: Math.round(cfg.mealSupplements.bb[1] * 0.5),
        policyTemplate: flexCancel?._id || null,
        depositPolicyTemplate: null,
        isDefault: false,
        description: 'No advance deposit required; complimentary changes up to arrival.',
      },
      {
        code: 'NRS',
        name: 'Non-Refundable Saver',
        planCategory: 'NonRefundableSaver',
        mealPlan: 'RoomOnly',
        refundable: false,
        modifierType: 'Percent',
        modifierValue: -12,
        mealSupplementAdultMinor: 0,
        mealSupplementChildMinor: 0,
        policyTemplate: nrsCancel?._id || null,
        depositPolicyTemplate: fullDeposit?._id || null,
        isDefault: false,
        description: '12% advance-purchase savings with full prepayment upon booking.',
      },
    ];

    ratePlansByBranch[cfg.key] = {};
    for (const spec of planSpecs) {
      let rp = await RatePlan.findOne({ branch: branch._id, code: spec.code }).lean();
      if (!rp) {
        const res = await ratesAdminService.createRatePlan(mgrReq, {
          ...spec,
          branch: String(branch._id),
          policyTemplate: spec.policyTemplate ? String(spec.policyTemplate) : null,
          depositPolicyTemplate: spec.depositPolicyTemplate
            ? String(spec.depositPolicyTemplate)
            : null,
          isActive: true,
        });
        rp = res.ratePlan.toObject ? res.ratePlan.toObject() : res.ratePlan;
      }
      ratePlansByBranch[cfg.key][spec.code] = rp;
    }

    // 3. Rate Rules (Weekend uplift, LOS discount, Early Bird, Loyalty)
    const existingRules = await RateRule.find({ branch: branch._id }).lean();
    if (existingRules.length === 0) {
      const weekendDays = cfg.key === 'DXB' ? [5, 6] : [5, 6, 0];
      await ratesAdminService.createRateRule(mgrReq, {
        branch: String(branch._id),
        name: 'Weekend Demand Uplift',
        ruleType: 'DayOfWeek',
        offerCategory: 'Weekend',
        conditions: { daysOfWeek: weekendDays },
        adjustmentType: 'Percent',
        adjustmentValue: cfg.weekendUpliftPercent,
        priority: 20,
        isActive: true,
      });
      await ratesAdminService.createRateRule(mgrReq, {
        branch: String(branch._id),
        name: 'Extended Stay 5+ Nights Savings',
        ruleType: 'LengthOfStay',
        offerCategory: 'LengthOfStay',
        conditions: { minNights: 5 },
        adjustmentType: 'Percent',
        adjustmentValue: -10,
        priority: 15,
        isActive: true,
      });
      await ratesAdminService.createRateRule(mgrReq, {
        branch: String(branch._id),
        name: 'Early Bird 21-Day Advance',
        ruleType: 'AdvanceBooking',
        offerCategory: 'EarlyBird',
        conditions: { minAdvanceDays: 21 },
        adjustmentType: 'Percent',
        adjustmentValue: -8,
        priority: 12,
        isActive: true,
      });
      await ratesAdminService.createRateRule(mgrReq, {
        branch: String(branch._id),
        name: 'Patron & Gold Member Recognition',
        ruleType: 'Loyalty',
        offerCategory: 'Loyalty',
        conditions: { loyaltyTiers: ['Gold', 'Platinum', 'Patron'] },
        adjustmentType: 'Percent',
        adjustmentValue: -5,
        priority: 10,
        isActive: true,
      });
    }

    // 4. Two Corporate Accounts across branches
    corporateRatesByBranch[cfg.key] = {};
    for (const corp of CORPORATE_ACCOUNTS) {
      let existing = await CorporateRate.findOne({
        branch: branch._id,
        companyCode: corp.companyCode,
        roomType: null,
      }).lean();
      if (!existing) {
        const res = await ratesAdminService.createCorporateRate(mgrReq, {
          branch: String(branch._id),
          companyCode: corp.companyCode,
          companyName: corp.companyName,
          contactEmail: corp.contactEmail,
          pricingMode: 'PercentDiscount',
          discountPercent: corp.discountPercent,
          validFrom: new Date(todayUtc.getTime() - 240 * MS_PER_DAY).toISOString().slice(0, 10),
          validTo: new Date(todayUtc.getTime() + 365 * MS_PER_DAY).toISOString().slice(0, 10),
          notes: corp.notes,
          isActive: true,
        });
        existing = res.corporateRate.toObject ? res.corporateRate.toObject() : res.corporateRate;
      }
      corporateRatesByBranch[cfg.key][corp.companyCode] = existing;
    }
  }

  // 5. Eight Promo Codes (global & branch-specific)
  const promoDefs = buildPromoCodes(toBranchCalendarDay(todayUtc, 'UTC'));
  const promosByCode = {};
  for (const def of promoDefs) {
    let promo = await PromoCode.findOne({ code: def.code }).lean();
    if (!promo) {
      const targetBranch = def.branchKey ? branches[def.branchKey]?._id : null;
      const res = await ratesAdminService.createPromo(adminReq, {
        branch: targetBranch ? String(targetBranch) : null,
        code: def.code,
        description: def.description,
        discountType: def.discountType,
        discountValue: def.discountValue,
        maxDiscountMinor: def.maxDiscountMinor ?? null,
        maxUses: def.maxUses ?? null,
        perGuestLimit: def.perGuestLimit ?? 1,
        minNights: def.minNights ?? 1,
        minSpendMinor: def.minSpendMinor ?? 0,
        isStackable: false,
        validFrom: def.validFrom,
        validTo: def.validTo,
        isActive: true,
      });
      promo = res.promo.toObject ? res.promo.toObject() : res.promo;
      if (def.isPublic !== undefined && promo.isPublic !== def.isPublic) {
        await PromoCode.updateOne(
          { _id: promo._id },
          { $set: { isPublic: Boolean(def.isPublic) } }
        );
        promo.isPublic = Boolean(def.isPublic);
      }
    }
    promosByCode[def.code] = promo;
  }

  return {
    ratePlansByBranch,
    corporateRatesByBranch,
    promosByCode,
  };
}
