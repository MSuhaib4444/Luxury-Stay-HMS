import {
  Booking,
  Branch,
  PricingSuggestion,
  Room,
  RoomAllocation,
  RoomType,
  SeasonalRate,
} from '../models/index.js';
import { getNightDates, toBranchCalendarDay } from '../utils/dates.js';
import { calcPercent } from '../utils/money.js';
import { audit } from '../utils/audit.js';
import { ensureBranchAccess, resolveBranchForRequest } from './roomType.service.js';
import { getEffectiveSettings } from './settings.service.js';
import { DOMAIN_EVENTS, emitDomainEvent } from '../events/domainEvents.js';
import { BadRequestError, ConflictError, NotFoundError } from '../utils/errors.js';

const ACTIVE_BOOKING_STATUSES = ['Pending', 'Confirmed', 'Checked-in'];

export async function generatePricingSuggestions({
  branchId = null,
  horizonDays = 14,
  now = new Date(),
} = {}) {
  const branchQuery = {
    isDeleted: false,
    isActive: true,
    ...(branchId ? { _id: branchId } : {}),
  };
  const branches = await Branch.find(branchQuery).select('_id name timezone').lean();

  const created = [];
  const pickupSince = new Date(new Date(now).getTime() - 7 * 86_400_000);

  for (const branch of branches) {
    const tz = branch.timezone || 'UTC';
    const startDay = toBranchCalendarDay(now, tz);
    const endExclusive = new Date(startDay.getTime() + horizonDays * 86_400_000);
    const nightDates = getNightDates(startDay, endExclusive, tz);

    const [roomTypes, rooms, allocations, recentBookings, effectiveSettings] = await Promise.all([
      RoomType.find({ branch: branch._id, isActive: true, isArchived: { $ne: true } }).lean(),
      Room.find({ branch: branch._id, isActive: true, isArchived: { $ne: true } })
        .select('roomType')
        .lean(),
      RoomAllocation.find({ branch: branch._id, date: { $in: nightDates } }).lean(),
      Booking.find({
        branch: branch._id,
        isDeleted: false,
        status: { $in: ACTIVE_BOOKING_STATUSES },
        checkIn: { $lt: endExclusive },
        checkOut: { $gt: startDay },
      })
        .select('lines checkIn checkOut createdAt')
        .lean(),
      getEffectiveSettings(branch._id),
    ]);

    const roundingRule = effectiveSettings.resolved?.['finance.roundingRule'] || 'HalfUp';

    const roomCountByType = new Map();
    for (const r of rooms) {
      const k = String(r.roomType);
      roomCountByType.set(k, (roomCountByType.get(k) || 0) + 1);
    }

    const allocMap = new Map();
    for (const a of allocations) {
      allocMap.set(`${String(a.roomType)}:${a.date.toISOString()}`, a);
    }

    for (const rt of roomTypes) {
      const rtIdStr = String(rt._id);
      const physicalTotal = roomCountByType.get(rtIdStr) || 0;

      let pickupRooms7d = 0;
      for (const b of recentBookings) {
        if (new Date(b.createdAt) >= pickupSince) {
          for (const line of b.lines || []) {
            if (String(line.roomType) === rtIdStr) {
              pickupRooms7d += line.quantity || 1;
            }
          }
        }
      }

      const dayMetrics = nightDates.map((nightDate, idx) => {
        const alloc = allocMap.get(`${rtIdStr}:${nightDate.toISOString()}`);
        let sellable = physicalTotal;
        let occupied = 0;

        if (alloc) {
          sellable = Math.max(0, alloc.totalSellable - alloc.outOfOrder);
          occupied = alloc.booked + alloc.held;
        } else if (physicalTotal > 0) {
          const nightEnd = new Date(nightDate.getTime() + 86_400_000);
          for (const b of recentBookings) {
            if (new Date(b.checkIn) < nightEnd && new Date(b.checkOut) > nightDate) {
              for (const line of b.lines || []) {
                if (String(line.roomType) === rtIdStr) {
                  occupied += line.quantity || 1;
                }
              }
            }
          }
        }

        const occupancyPercent =
          sellable > 0 ? Math.min(100, Math.round((occupied / sellable) * 1000) / 10) : 0;

        let signal = 0;
        if (sellable > 0 && occupancyPercent >= 95) signal = 15;
        else if (sellable > 0 && occupancyPercent > 85) signal = 10;
        else if (sellable > 0 && idx < 5 && occupancyPercent < 35 && pickupRooms7d <= 1) {
          signal = -10;
        }

        return { nightDate, occupancyPercent, signal };
      });

      let run = null;
      const runs = [];
      for (const m of dayMetrics) {
        if (m.signal !== 0 && run && run.signal === m.signal) {
          run.endDate = m.nightDate;
          run.maxOcc = Math.max(run.maxOcc, m.occupancyPercent);
          run.minOcc = Math.min(run.minOcc, m.occupancyPercent);
          run.days += 1;
        } else {
          if (run) runs.push(run);
          run =
            m.signal !== 0
              ? {
                  signal: m.signal,
                  startDate: m.nightDate,
                  endDate: m.nightDate,
                  maxOcc: m.occupancyPercent,
                  minOcc: m.occupancyPercent,
                  days: 1,
                }
              : null;
        }
      }
      if (run) runs.push(run);

      for (const r of runs) {
        const existingPending = await PricingSuggestion.findOne({
          branch: branch._id,
          roomType: rt._id,
          status: 'Pending',
          startDate: { $lte: r.endDate },
          endDate: { $gte: r.startDate },
        }).lean();

        if (existingPending) continue;

        const suggestedRateMinor = Math.max(
          0,
          rt.baseRateMinor + calcPercent(rt.baseRateMinor, r.signal, roundingRule)
        );
        const occMetric = r.signal > 0 ? r.maxOcc : r.minOcc;
        const rationale =
          r.signal > 0
            ? `Projected occupancy reaches ${occMetric}% (${pickupRooms7d} rooms picked up in last 7 days) — recommend +${r.signal}% rate uplift for ${rt.name}.`
            : `Near-term occupancy is ${occMetric}% with ${pickupRooms7d} rooms picked up in 7 days — recommend ${r.signal}% promotional stimulus for ${rt.name}.`;

        const doc = await PricingSuggestion.create({
          branch: branch._id,
          roomType: rt._id,
          startDate: r.startDate,
          endDate: r.endDate,
          occupancyPercent: occMetric,
          pickupRooms7d,
          currentRateMinor: rt.baseRateMinor,
          suggestedAdjustmentPercent: r.signal,
          suggestedRateMinor,
          rationale,
          status: 'Pending',
        });
        created.push(doc);
        if (r.signal > 0) {
          await emitDomainEvent(DOMAIN_EVENTS.OCCUPANCY_THRESHOLD_REACHED, {
            branchId: String(branch._id),
            roomTypeId: String(rt._id),
            roomTypeName: rt.name,
            occupancyPercent: occMetric,
            startDate: r.startDate.toISOString().slice(0, 10),
          });
        }
      }
    }
  }

  return { generatedCount: created.length, suggestions: created };
}

export async function listSuggestions(req, query = {}) {
  const filter = {};
  if (query.branchId) {
    ensureBranchAccess(req, query.branchId);
    filter.branch = query.branchId;
  } else if (req.branchFilter) {
    filter.branch = req.branchFilter;
  } else if (req.user.roleName !== 'Super Admin') {
    filter.branch = { $in: req.user.branches || [] };
  }

  if (query.status && query.status !== 'All') {
    filter.status = query.status;
  }

  const items = await PricingSuggestion.find(filter)
    .populate('roomType', 'name code baseRateMinor')
    .populate('decidedBy', 'firstName lastName')
    .sort({ status: 1, startDate: 1, createdAt: -1 })
    .lean();

  return { items };
}

export async function triggerSuggestionGeneration(req, payload = {}) {
  const branchId = resolveBranchForRequest(req, payload.branchId);
  if (!branchId && req.user.roleName !== 'Super Admin') {
    throw new BadRequestError('Branch is required');
  }
  const result = await generatePricingSuggestions({
    branchId: branchId || null,
    horizonDays: payload.horizonDays || 14,
  });
  await audit(req, 'pricing_suggestion.generate', 'PricingSuggestion', null, {
    branchId: branchId || 'all',
    generatedCount: result.generatedCount,
  });
  return result;
}

export async function approveSuggestion(req, id, { note = '', overrideRateMinor = null } = {}) {
  const suggestion = await PricingSuggestion.findById(id).populate('roomType', 'name code');
  if (!suggestion) throw new NotFoundError('Pricing suggestion not found');
  ensureBranchAccess(req, suggestion.branch);

  if (suggestion.status !== 'Pending') {
    throw new ConflictError(`Suggestion has already been ${suggestion.status.toLowerCase()}`);
  }

  const before = suggestion.toObject();
  const targetRateMinor =
    overrideRateMinor !== null && overrideRateMinor !== undefined
      ? overrideRateMinor
      : suggestion.suggestedRateMinor;

  const rule = await SeasonalRate.create({
    branch: suggestion.branch,
    roomType: suggestion.roomType._id || suggestion.roomType,
    name: `Dynamic Rate (${suggestion.suggestedAdjustmentPercent >= 0 ? '+' : ''}${suggestion.suggestedAdjustmentPercent}%): ${suggestion.roomType?.name || 'Room'}`,
    kind: 'Override',
    description: suggestion.rationale,
    startDate: suggestion.startDate,
    endDate: suggestion.endDate,
    overrideRateMinor: targetRateMinor,
    multiplierPercent: 100,
    priority: 30,
    sourceSuggestion: suggestion._id,
    isActive: true,
  });

  suggestion.status = 'Approved';
  suggestion.decidedBy = req.user.id;
  suggestion.decidedAt = new Date();
  suggestion.decisionNote = note;
  suggestion.createdRuleType = 'SeasonalRate';
  suggestion.createdRuleId = rule._id;
  await suggestion.save();

  await audit(
    req,
    'pricing_suggestion.approve',
    'PricingSuggestion',
    before,
    { suggestion: suggestion.toObject(), createdRule: rule.toObject() },
    String(suggestion._id)
  );

  return { suggestion, createdRule: rule };
}

export async function rejectSuggestion(req, id, { note = '' } = {}) {
  const suggestion = await PricingSuggestion.findById(id);
  if (!suggestion) throw new NotFoundError('Pricing suggestion not found');
  ensureBranchAccess(req, suggestion.branch);

  if (suggestion.status !== 'Pending') {
    throw new ConflictError(`Suggestion has already been ${suggestion.status.toLowerCase()}`);
  }

  const before = suggestion.toObject();
  suggestion.status = 'Rejected';
  suggestion.decidedBy = req.user.id;
  suggestion.decidedAt = new Date();
  suggestion.decisionNote = note;
  await suggestion.save();

  await audit(
    req,
    'pricing_suggestion.reject',
    'PricingSuggestion',
    before,
    suggestion.toObject(),
    String(suggestion._id)
  );

  return { suggestion };
}
