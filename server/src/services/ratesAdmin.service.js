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
} from '../models/index.js';
import { getEffectiveSettings } from './settings.service.js';
import { ensureBranchAccess, resolveBranchForRequest } from './roomType.service.js';
import { getNightDates, toBranchCalendarDay } from '../utils/dates.js';
import { calcPercent } from '../utils/money.js';
import { audit } from '../utils/audit.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../utils/errors.js';

function getScopedBranchFilter(req, explicitBranchId = null) {
  if (explicitBranchId) {
    ensureBranchAccess(req, explicitBranchId);
    return { branch: explicitBranchId };
  }
  if (req.branchFilter) {
    return { branch: req.branchFilter };
  }
  if (req.user.roleName !== 'Super Admin') {
    return { branch: { $in: req.user.branches || [] } };
  }
  return {};
}

function sameId(a, b) {
  return Boolean(a && b && String(a) === String(b));
}

export async function getRatesCalendar(req, query = {}) {
  const branchId = resolveBranchForRequest(req, query.branchId);
  if (!branchId) throw new BadRequestError('Select a branch to load the rates calendar');

  const branch = await Branch.findOne({ _id: branchId, isDeleted: false })
    .select('name code timezone currency')
    .lean();
  if (!branch) throw new NotFoundError('Branch not found');

  const tz = branch.timezone || 'UTC';
  const days = Math.min(Math.max(1, Number(query.days) || 14), 31);
  const startDay = query.startDate
    ? toBranchCalendarDay(query.startDate, tz)
    : toBranchCalendarDay(new Date(), tz);
  const endExclusive = new Date(startDay.getTime() + days * 86_400_000);
  const endInclusive = new Date(endExclusive.getTime() - 86_400_000);
  const dateList = getNightDates(startDay, endExclusive, tz);

  const [roomTypes, seasons, overrides, dowRules, effectiveSettings, ratePlans] = await Promise.all(
    [
      RoomType.find({ branch: branchId, isActive: true, isArchived: { $ne: true } })
        .sort({ sortOrder: 1, name: 1 })
        .lean(),
      SeasonalRate.find({
        branch: branchId,
        isActive: true,
        startDate: { $lte: endInclusive },
        endDate: { $gte: startDay },
      }).lean(),
      RateOverride.find({
        branch: branchId,
        ratePlan: null,
        date: { $in: dateList },
      }).lean(),
      RateRule.find({ branch: branchId, isActive: true, ruleType: 'DayOfWeek' }).lean(),
      getEffectiveSettings(branchId),
      RatePlan.find({ branch: branchId, isActive: true }).sort({ name: 1 }).lean(),
    ]
  );

  const roundingRule = effectiveSettings.resolved?.['finance.roundingRule'] || 'HalfUp';
  const kindRank = { SpecialEvent: 3, Override: 2, Season: 1 };

  const grid = roomTypes.map((rt) => {
    const cells = dateList.map((nightDate) => {
      const isoDate = nightDate.toISOString().slice(0, 10);
      const dow = nightDate.getUTCDay();
      const nightTs = nightDate.getTime();

      const cellOverrides = overrides.filter((o) => new Date(o.date).getTime() === nightTs);
      const blackout =
        cellOverrides.find((o) => o.isBlackout && sameId(o.roomType, rt._id)) ||
        cellOverrides.find((o) => o.isBlackout && !o.roomType) ||
        null;

      const specificOv =
        cellOverrides.find(
          (o) => !o.isBlackout && o.overrideRateMinor !== null && sameId(o.roomType, rt._id)
        ) || null;

      let effectiveRateMinor = rt.baseRateMinor;
      let source = 'base';
      let label = null;

      if (specificOv) {
        effectiveRateMinor = specificOv.overrideRateMinor;
        source = 'override';
        label = specificOv.reason || 'Manual Override';
      } else {
        const matchingSeasons = seasons
          .filter((s) => {
            if (s.roomType && !sameId(s.roomType, rt._id)) return false;
            if (s.ratePlan) return false;
            if (s.daysOfWeek?.length > 0 && !s.daysOfWeek.includes(dow)) return false;
            const sStart = toBranchCalendarDay(s.startDate, tz).getTime();
            const sEnd = toBranchCalendarDay(s.endDate, tz).getTime();
            return nightTs >= sStart && nightTs <= sEnd;
          })
          .sort((a, b) => {
            if ((b.priority ?? 10) !== (a.priority ?? 10)) {
              return (b.priority ?? 10) - (a.priority ?? 10);
            }
            const kd = (kindRank[b.kind] || 1) - (kindRank[a.kind] || 1);
            if (kd !== 0) return kd;
            return (b.roomType ? 1 : 0) - (a.roomType ? 1 : 0);
          });

        if (matchingSeasons[0]) {
          const s = matchingSeasons[0];
          effectiveRateMinor =
            s.overrideRateMinor !== null && s.overrideRateMinor !== undefined
              ? s.overrideRateMinor
              : calcPercent(rt.baseRateMinor, s.multiplierPercent ?? 100, roundingRule);
          source = s.kind === 'SpecialEvent' ? 'event' : 'season';
          label = s.name;
        }
      }

      const matchingDow = dowRules
        .filter((r) => {
          if (r.roomType && !sameId(r.roomType, rt._id)) return false;
          if (r.ratePlan) return false;
          return r.conditions?.daysOfWeek?.includes(dow);
        })
        .sort((a, b) => (b.priority ?? 10) - (a.priority ?? 10));

      for (const rule of matchingDow) {
        if (rule.adjustmentType === 'FlatMinor') {
          effectiveRateMinor = Math.max(0, effectiveRateMinor + rule.adjustmentValue);
        } else {
          effectiveRateMinor = Math.max(
            0,
            effectiveRateMinor + calcPercent(effectiveRateMinor, rule.adjustmentValue, roundingRule)
          );
        }
      }

      return {
        date: isoDate,
        dayOfWeek: dow,
        baseRateMinor: rt.baseRateMinor,
        effectiveRateMinor,
        isOverridden: Boolean(specificOv),
        isBlackout: Boolean(blackout),
        blackoutReason: blackout?.reason || '',
        source,
        label,
        hasDowRule: matchingDow.length > 0,
      };
    });

    return {
      roomType: {
        _id: rt._id,
        name: rt.name,
        code: rt.code,
        baseRateMinor: rt.baseRateMinor,
      },
      cells,
    };
  });

  return {
    branch,
    startDate: startDay.toISOString().slice(0, 10),
    days,
    dates: dateList.map((d) => d.toISOString().slice(0, 10)),
    roomTypes,
    ratePlans,
    grid,
  };
}

export async function upsertCalendarOverride(req, payload) {
  const branchId = resolveBranchForRequest(req, payload.branch);
  if (!branchId) throw new BadRequestError('Branch is required');

  const branch = await Branch.findOne({ _id: branchId, isDeleted: false })
    .select('timezone')
    .lean();
  if (!branch) throw new NotFoundError('Branch not found');

  const tz = branch.timezone || 'UTC';
  const dateDay = toBranchCalendarDay(payload.date, tz);

  if (payload.roomType) {
    const rtExists = await RoomType.exists({ _id: payload.roomType, branch: branchId });
    if (!rtExists) throw new NotFoundError('Room type not found in branch');
  }

  const filter = {
    branch: branchId,
    roomType: payload.roomType || null,
    ratePlan: payload.ratePlan || null,
    date: dateDay,
  };

  if (payload.clear) {
    const existing = await RateOverride.findOne(filter).lean();
    if (existing) {
      await RateOverride.deleteOne({ _id: existing._id });
      await audit(req, 'rate_override.clear', 'RateOverride', existing, null, String(existing._id));
    }
    return { cleared: true, date: dateDay.toISOString().slice(0, 10) };
  }

  const before = await RateOverride.findOne(filter).lean();
  const updated = await RateOverride.findOneAndUpdate(
    filter,
    {
      $set: {
        overrideRateMinor: payload.isBlackout ? null : (payload.overrideRateMinor ?? null),
        isBlackout: Boolean(payload.isBlackout),
        reason: payload.reason || '',
        source: 'Manual',
        updatedBy: req.user.id,
      },
    },
    { upsert: true, new: true }
  );

  await audit(
    req,
    'rate_override.upsert',
    'RateOverride',
    before,
    updated.toObject(),
    String(updated._id)
  );
  return { override: updated };
}

export async function bulkApplyCalendarRates(req, payload) {
  const branchId = resolveBranchForRequest(req, payload.branch);
  if (!branchId) throw new BadRequestError('Branch is required');

  const branch = await Branch.findOne({ _id: branchId, isDeleted: false })
    .select('timezone')
    .lean();
  if (!branch) throw new NotFoundError('Branch not found');

  const tz = branch.timezone || 'UTC';
  const startDay = toBranchCalendarDay(payload.startDate, tz);
  const endDay = toBranchCalendarDay(payload.endDate, tz);
  if (endDay.getTime() < startDay.getTime()) {
    throw new ValidationError('endDate must be on or after startDate');
  }

  const endExclusive = new Date(endDay.getTime() + 86_400_000);
  let dates = getNightDates(startDay, endExclusive, tz);
  if (dates.length > 90) {
    throw new ValidationError('Bulk calendar updates are limited to 90 days per batch');
  }

  if (payload.daysOfWeek?.length > 0) {
    dates = dates.filter((d) => payload.daysOfWeek.includes(d.getUTCDay()));
  }

  const targetRoomTypes =
    payload.roomTypes?.length > 0
      ? await RoomType.find({
          _id: { $in: payload.roomTypes },
          branch: branchId,
          isArchived: { $ne: true },
        }).lean()
      : await RoomType.find({ branch: branchId, isActive: true, isArchived: { $ne: true } }).lean();

  if (targetRoomTypes.length === 0 && payload.mode !== 'blackout') {
    throw new BadRequestError('No matching room types found for bulk update');
  }

  const effectiveSettings = await getEffectiveSettings(branchId);
  const roundingRule = effectiveSettings.resolved?.['finance.roundingRule'] || 'HalfUp';

  let affectedCount = 0;

  if (payload.mode === 'clear') {
    const rtIds = targetRoomTypes.map((r) => r._id);
    const delRes = await RateOverride.deleteMany({
      branch: branchId,
      date: { $in: dates },
      ...(rtIds.length > 0 ? { roomType: { $in: rtIds } } : {}),
    });
    affectedCount = delRes.deletedCount || 0;
  } else if (
    payload.mode === 'blackout' &&
    (!payload.roomTypes || payload.roomTypes.length === 0)
  ) {
    for (const dateDay of dates) {
      await RateOverride.findOneAndUpdate(
        { branch: branchId, roomType: null, ratePlan: payload.ratePlan || null, date: dateDay },
        {
          $set: {
            isBlackout: true,
            overrideRateMinor: null,
            reason: payload.reason || 'Blackout date',
            source: 'Bulk',
            updatedBy: req.user.id,
          },
        },
        { upsert: true, new: true }
      );
      affectedCount += 1;
    }
  } else {
    const existingOverrides = await RateOverride.find({
      branch: branchId,
      roomType: { $in: targetRoomTypes.map((r) => r._id) },
      ratePlan: payload.ratePlan || null,
      date: { $in: dates },
    }).lean();
    const existingMap = new Map(
      existingOverrides.map((o) => [`${String(o.roomType)}:${o.date.toISOString()}`, o])
    );

    const ops = [];
    for (const rt of targetRoomTypes) {
      for (const dateDay of dates) {
        const key = `${String(rt._id)}:${dateDay.toISOString()}`;
        const prev = existingMap.get(key);
        let nextRate = rt.baseRateMinor;
        let isBlackout = false;

        if (payload.mode === 'blackout') {
          isBlackout = true;
          nextRate = null;
        } else if (payload.mode === 'fixed') {
          nextRate = payload.valueMinor;
        } else if (payload.mode === 'percent') {
          const anchor = prev?.overrideRateMinor ?? rt.baseRateMinor;
          nextRate = Math.max(
            0,
            anchor + calcPercent(anchor, payload.adjustmentPercent || 0, roundingRule)
          );
        }

        ops.push({
          updateOne: {
            filter: {
              branch: branchId,
              roomType: rt._id,
              ratePlan: payload.ratePlan || null,
              date: dateDay,
            },
            update: {
              $set: {
                overrideRateMinor: nextRate,
                isBlackout,
                reason: payload.reason || (isBlackout ? 'Blackout date' : 'Bulk rate update'),
                source: 'Bulk',
                updatedBy: req.user.id,
              },
            },
            upsert: true,
          },
        });
        affectedCount += 1;
      }
    }
    if (ops.length > 0) {
      await RateOverride.bulkWrite(ops);
    }
  }

  await audit(req, 'rate_override.bulk_apply', 'RateOverride', null, {
    branchId,
    mode: payload.mode,
    startDate: startDay.toISOString().slice(0, 10),
    endDate: endDay.toISOString().slice(0, 10),
    affectedCount,
    roomTypeCount: targetRoomTypes.length,
  });

  return { affectedCount };
}

export async function listSeasons(req, query = {}) {
  const filter = getScopedBranchFilter(req, query.branchId);
  if (query.kind) filter.kind = query.kind;
  if (query.isActive === 'true') filter.isActive = true;
  if (query.isActive === 'false') filter.isActive = false;

  const items = await SeasonalRate.find(filter)
    .populate('roomType', 'name code')
    .populate('ratePlan', 'name code')
    .sort({ priority: -1, startDate: 1 })
    .lean();
  return { items };
}

export async function createSeason(req, payload) {
  const branchId = resolveBranchForRequest(req, payload.branch);
  if (!branchId) throw new BadRequestError('Branch is required');
  if (new Date(payload.endDate) < new Date(payload.startDate)) {
    throw new ValidationError('endDate must be on or after startDate');
  }

  const season = await SeasonalRate.create({
    ...payload,
    branch: branchId,
    roomType: payload.roomType || null,
    ratePlan: payload.ratePlan || null,
  });
  await audit(
    req,
    'seasonal_rate.create',
    'SeasonalRate',
    null,
    season.toObject(),
    String(season._id)
  );
  return { season };
}

export async function updateSeason(req, id, payload) {
  const season = await SeasonalRate.findById(id);
  if (!season) throw new NotFoundError('Seasonal rate not found');
  ensureBranchAccess(req, season.branch);

  const nextStart = payload.startDate ? new Date(payload.startDate) : season.startDate;
  const nextEnd = payload.endDate ? new Date(payload.endDate) : season.endDate;
  if (nextEnd < nextStart) {
    throw new ValidationError('endDate must be on or after startDate');
  }

  const before = season.toObject();
  Object.assign(season, {
    ...payload,
    ...(payload.roomType !== undefined ? { roomType: payload.roomType || null } : {}),
    ...(payload.ratePlan !== undefined ? { ratePlan: payload.ratePlan || null } : {}),
  });
  await season.save();
  await audit(
    req,
    'seasonal_rate.update',
    'SeasonalRate',
    before,
    season.toObject(),
    String(season._id)
  );
  return { season };
}

export async function deleteSeason(req, id) {
  const season = await SeasonalRate.findById(id);
  if (!season) throw new NotFoundError('Seasonal rate not found');
  ensureBranchAccess(req, season.branch);
  const before = season.toObject();
  await SeasonalRate.deleteOne({ _id: season._id });
  await audit(req, 'seasonal_rate.delete', 'SeasonalRate', before, null, String(season._id));
  return { deleted: true };
}

export async function listRatePlans(req, query = {}) {
  const filter = getScopedBranchFilter(req, query.branchId);
  if (query.isActive === 'true') filter.isActive = true;

  const [items, policies, roomTypes] = await Promise.all([
    RatePlan.find(filter)
      .populate('policyTemplate', 'name type freeCancelHours penaltyType penaltyValue')
      .populate('depositPolicyTemplate', 'name type depositPercent feeMinor')
      .sort({ isDefault: -1, name: 1 })
      .lean(),
    PolicyTemplate.find(filter).sort({ type: 1, name: 1 }).lean(),
    RoomType.find({ ...filter, isArchived: { $ne: true } })
      .select('name code baseRateMinor')
      .sort({ sortOrder: 1, name: 1 })
      .lean(),
  ]);
  return { items, policies, roomTypes };
}

export async function createRatePlan(req, payload) {
  const branchId = resolveBranchForRequest(req, payload.branch);
  if (!branchId) throw new BadRequestError('Branch is required');

  const code = payload.code.toUpperCase();
  const clash = await RatePlan.findOne({ branch: branchId, code }).lean();
  if (clash) throw new ConflictError(`Rate plan code "${code}" already exists in this branch`);

  const plan = await RatePlan.create({
    ...payload,
    branch: branchId,
    code,
    policyTemplate: payload.policyTemplate || null,
    depositPolicyTemplate: payload.depositPolicyTemplate || null,
  });
  await audit(req, 'rate_plan.create', 'RatePlan', null, plan.toObject(), String(plan._id));
  return { ratePlan: plan };
}

export async function updateRatePlan(req, id, payload) {
  const plan = await RatePlan.findById(id);
  if (!plan) throw new NotFoundError('Rate plan not found');
  ensureBranchAccess(req, plan.branch);

  const before = plan.toObject();
  if (payload.code && payload.code.toUpperCase() !== plan.code) {
    const clash = await RatePlan.findOne({
      _id: { $ne: plan._id },
      branch: plan.branch,
      code: payload.code.toUpperCase(),
    }).lean();
    if (clash) throw new ConflictError('Rate plan code already exists in this branch');
    plan.code = payload.code.toUpperCase();
  }

  Object.assign(plan, {
    ...payload,
    ...(payload.code ? { code: payload.code.toUpperCase() } : {}),
    ...(payload.policyTemplate !== undefined
      ? { policyTemplate: payload.policyTemplate || null }
      : {}),
    ...(payload.depositPolicyTemplate !== undefined
      ? { depositPolicyTemplate: payload.depositPolicyTemplate || null }
      : {}),
  });
  await plan.save();
  await audit(req, 'rate_plan.update', 'RatePlan', before, plan.toObject(), String(plan._id));
  return { ratePlan: plan };
}

export async function deleteRatePlan(req, id) {
  const plan = await RatePlan.findById(id);
  if (!plan) throw new NotFoundError('Rate plan not found');
  ensureBranchAccess(req, plan.branch);
  const before = plan.toObject();
  await RatePlan.deleteOne({ _id: plan._id });
  await audit(req, 'rate_plan.delete', 'RatePlan', before, null, String(plan._id));
  return { deleted: true };
}

export async function listRateRules(req, query = {}) {
  const filter = getScopedBranchFilter(req, query.branchId);
  if (query.ruleType) filter.ruleType = query.ruleType;
  const items = await RateRule.find(filter)
    .populate('roomType', 'name code')
    .populate('ratePlan', 'name code')
    .sort({ ruleType: 1, priority: -1, name: 1 })
    .lean();
  return { items };
}

export async function createRateRule(req, payload) {
  const branchId = resolveBranchForRequest(req, payload.branch);
  if (!branchId) throw new BadRequestError('Branch is required');
  const rule = await RateRule.create({
    ...payload,
    branch: branchId,
    roomType: payload.roomType || null,
    ratePlan: payload.ratePlan || null,
  });
  await audit(req, 'rate_rule.create', 'RateRule', null, rule.toObject(), String(rule._id));
  return { rateRule: rule };
}

export async function updateRateRule(req, id, payload) {
  const rule = await RateRule.findById(id);
  if (!rule) throw new NotFoundError('Rate rule not found');
  ensureBranchAccess(req, rule.branch);
  const before = rule.toObject();
  Object.assign(rule, {
    ...payload,
    ...(payload.roomType !== undefined ? { roomType: payload.roomType || null } : {}),
    ...(payload.ratePlan !== undefined ? { ratePlan: payload.ratePlan || null } : {}),
  });
  await rule.save();
  await audit(req, 'rate_rule.update', 'RateRule', before, rule.toObject(), String(rule._id));
  return { rateRule: rule };
}

export async function deleteRateRule(req, id) {
  const rule = await RateRule.findById(id);
  if (!rule) throw new NotFoundError('Rate rule not found');
  ensureBranchAccess(req, rule.branch);
  const before = rule.toObject();
  await RateRule.deleteOne({ _id: rule._id });
  await audit(req, 'rate_rule.delete', 'RateRule', before, null, String(rule._id));
  return { deleted: true };
}

export async function listCorporateRates(req, query = {}) {
  const filter = getScopedBranchFilter(req, query.branchId);
  const items = await CorporateRate.find(filter)
    .populate('roomType', 'name code')
    .populate('ratePlan', 'name code')
    .sort({ companyName: 1 })
    .lean();
  return { items };
}

export async function createCorporateRate(req, payload) {
  const branchId = resolveBranchForRequest(req, payload.branch);
  if (!branchId) throw new BadRequestError('Branch is required');
  const companyCode = payload.companyCode.toUpperCase();
  const roomType = payload.roomType || null;
  const clash = await CorporateRate.findOne({ branch: branchId, companyCode, roomType }).lean();
  if (clash) {
    throw new ConflictError(`Corporate code "${companyCode}" already exists for this scope`);
  }
  const rate = await CorporateRate.create({
    ...payload,
    branch: branchId,
    companyCode,
    roomType,
    ratePlan: payload.ratePlan || null,
  });
  await audit(
    req,
    'corporate_rate.create',
    'CorporateRate',
    null,
    rate.toObject(),
    String(rate._id)
  );
  return { corporateRate: rate };
}

export async function updateCorporateRate(req, id, payload) {
  const rate = await CorporateRate.findById(id);
  if (!rate) throw new NotFoundError('Corporate rate not found');
  ensureBranchAccess(req, rate.branch);
  const before = rate.toObject();

  const nextCode = payload.companyCode ? payload.companyCode.toUpperCase() : rate.companyCode;
  const nextRoomType = payload.roomType !== undefined ? payload.roomType || null : rate.roomType;
  if (nextCode !== rate.companyCode || String(nextRoomType || '') !== String(rate.roomType || '')) {
    const clash = await CorporateRate.findOne({
      _id: { $ne: rate._id },
      branch: rate.branch,
      companyCode: nextCode,
      roomType: nextRoomType,
    }).lean();
    if (clash)
      throw new ConflictError(`Corporate code "${nextCode}" already exists for this scope`);
  }

  Object.assign(rate, {
    ...payload,
    companyCode: nextCode,
    roomType: nextRoomType,
    ...(payload.ratePlan !== undefined ? { ratePlan: payload.ratePlan || null } : {}),
  });
  await rate.save();
  await audit(
    req,
    'corporate_rate.update',
    'CorporateRate',
    before,
    rate.toObject(),
    String(rate._id)
  );
  return { corporateRate: rate };
}

export async function deleteCorporateRate(req, id) {
  const rate = await CorporateRate.findById(id);
  if (!rate) throw new NotFoundError('Corporate rate not found');
  ensureBranchAccess(req, rate.branch);
  const before = rate.toObject();
  await CorporateRate.deleteOne({ _id: rate._id });
  await audit(req, 'corporate_rate.delete', 'CorporateRate', before, null, String(rate._id));
  return { deleted: true };
}

export async function listPromos(req, query = {}) {
  const branchId = req.branchId || query.branchId || null;
  const filter = {};
  if (branchId) {
    ensureBranchAccess(req, branchId);
    filter.$or = [{ branch: branchId }, { branch: null }];
  } else if (req.user.roleName !== 'Super Admin') {
    filter.$or = [{ branch: { $in: req.user.branches || [] } }, { branch: null }];
  }

  const promos = await PromoCode.find(filter)
    .populate('eligibleRoomTypes', 'name code')
    .populate('eligibleRatePlans', 'name code')
    .sort({ createdAt: -1 })
    .lean();

  const ids = promos.map((p) => p._id);
  const stats = await PromoRedemption.aggregate([
    { $match: { promoCode: { $in: ids } } },
    {
      $group: {
        _id: '$promoCode',
        redemptions: { $sum: 1 },
        totalDiscountMinor: { $sum: '$discountAppliedMinor' },
      },
    },
  ]);
  const statsMap = new Map(stats.map((s) => [String(s._id), s]));

  return {
    items: promos.map((p) => {
      const st = statsMap.get(String(p._id));
      return {
        ...p,
        stats: {
          redemptions: st?.redemptions ?? p.usedCount ?? 0,
          totalDiscountMinor: st?.totalDiscountMinor ?? 0,
          remainingUses:
            p.maxUses !== null && p.maxUses !== undefined
              ? Math.max(0, p.maxUses - (p.usedCount || 0))
              : null,
        },
      };
    }),
  };
}

export async function createPromo(req, payload) {
  let targetBranch = null;
  if (payload.branch) {
    targetBranch = resolveBranchForRequest(req, payload.branch);
  } else if (req.user.roleName !== 'Super Admin') {
    targetBranch = resolveBranchForRequest(req, null);
  }

  if (new Date(payload.validTo) < new Date(payload.validFrom)) {
    throw new ValidationError('validTo must be after validFrom');
  }

  const code = payload.code.toUpperCase();
  const clash = await PromoCode.findOne({ code }).lean();
  if (clash) throw new ConflictError(`Promo code "${code}" already exists`);

  const promo = await PromoCode.create({
    ...payload,
    branch: targetBranch,
    code,
  });
  await audit(req, 'promo_code.create', 'PromoCode', null, promo.toObject(), String(promo._id));
  return { promo };
}

export async function updatePromo(req, id, payload) {
  const promo = await PromoCode.findById(id);
  if (!promo) throw new NotFoundError('Promo code not found');

  if (promo.branch) {
    ensureBranchAccess(req, promo.branch);
  } else if (req.user.roleName !== 'Super Admin') {
    throw new ForbiddenError('Only Super Admin can modify global promo codes');
  }

  const before = promo.toObject();
  if (payload.code && payload.code.toUpperCase() !== promo.code) {
    const clash = await PromoCode.findOne({
      _id: { $ne: promo._id },
      code: payload.code.toUpperCase(),
    }).lean();
    if (clash) throw new ConflictError('Promo code already exists');
    promo.code = payload.code.toUpperCase();
  }

  const nextFrom = payload.validFrom ? new Date(payload.validFrom) : promo.validFrom;
  const nextTo = payload.validTo ? new Date(payload.validTo) : promo.validTo;
  if (nextTo < nextFrom) throw new ValidationError('validTo must be after validFrom');

  Object.assign(promo, {
    ...payload,
    ...(payload.code ? { code: payload.code.toUpperCase() } : {}),
  });
  await promo.save();
  await audit(req, 'promo_code.update', 'PromoCode', before, promo.toObject(), String(promo._id));
  return { promo };
}

export async function deletePromo(req, id) {
  const promo = await PromoCode.findById(id);
  if (!promo) throw new NotFoundError('Promo code not found');

  if (promo.branch) {
    ensureBranchAccess(req, promo.branch);
  } else if (req.user.roleName !== 'Super Admin') {
    throw new ForbiddenError('Only Super Admin can delete global promo codes');
  }

  const before = promo.toObject();
  await PromoCode.deleteOne({ _id: promo._id });
  await audit(req, 'promo_code.delete', 'PromoCode', before, null, String(promo._id));
  return { deleted: true };
}
