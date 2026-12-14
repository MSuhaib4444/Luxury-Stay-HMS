import mongoose from 'mongoose';
import {
  Booking,
  Branch,
  Charge,
  Feedback,
  Folio,
  HousekeepingTask,
  MaintenanceTicket,
  NightAudit,
  Payment,
  Refund,
  Room,
  RoomAllocation,
} from '../models/index.js';
import { getNightDates, toBranchCalendarDay } from '../utils/dates.js';
import { ensureBranchAccess } from './roomType.service.js';
import { ForbiddenError, NotFoundError } from '../utils/errors.js';

const MS_PER_DAY = 86_400_000;
const ANALYTICS_CACHE_TTL_MS = 60_000;
const ACTIVE_BOOKING_STATUSES = ['Confirmed', 'Checked-in', 'Checked-out'];
const ANCILLARY_CATEGORIES = [
  'RoomService',
  'FoodBeverage',
  'Laundry',
  'Spa',
  'Minibar',
  'Transport',
  'Fee',
  'Damage',
  'Penalty',
  'Other',
];

const analyticsCache = new Map();

export function clearAnalyticsCache() {
  analyticsCache.clear();
}

function getCachedOrCompute(cacheKey, { bypass = false } = {}, computeFn) {
  const now = Date.now();
  if (!bypass) {
    const hit = analyticsCache.get(cacheKey);
    if (hit && hit.expiresAt > now) {
      return Promise.resolve({
        ...hit.value,
        meta: { ...(hit.value.meta || {}), cacheHit: true },
      });
    }
  }
  return Promise.resolve(computeFn()).then((result) => {
    analyticsCache.set(cacheKey, {
      value: result,
      expiresAt: now + ANALYTICS_CACHE_TTL_MS,
    });
    return {
      ...result,
      meta: { ...(result.meta || {}), cacheHit: false },
    };
  });
}

function roundTo(num, decimals = 1) {
  const factor = 10 ** decimals;
  return Math.round((Number(num) || 0) * factor) / factor;
}

export async function resolveAnalyticsBranchScope(req, requestedBranchId = null) {
  const raw = requestedBranchId && requestedBranchId !== 'all' ? String(requestedBranchId) : null;
  if (req.user?.roleName === 'Super Admin') {
    if (raw) {
      const b = await Branch.findOne({ _id: raw, isDeleted: false }).lean();
      if (!b) throw new NotFoundError('Branch not found');
      return { branchIds: [b._id], branches: [b], isChainWide: false, primaryBranch: b };
    }
    const allBranches = await Branch.find({ isDeleted: false, isActive: true })
      .sort({ name: 1 })
      .lean();
    return {
      branchIds: allBranches.map((b) => b._id),
      branches: allBranches,
      isChainWide: true,
      primaryBranch: allBranches[0] || null,
    };
  }

  const assignedIds = (req.user?.branches || []).map(String);
  if (!assignedIds.length) {
    throw new ForbiddenError('No branch assigned to your account');
  }

  let targetIds = assignedIds;
  if (raw) {
    ensureBranchAccess(req, raw);
    targetIds = [raw];
  } else if (req.branchId && assignedIds.includes(String(req.branchId))) {
    targetIds = [String(req.branchId)];
  }

  const branches = await Branch.find({
    _id: { $in: targetIds },
    isDeleted: false,
  })
    .sort({ name: 1 })
    .lean();

  if (!branches.length) {
    throw new NotFoundError('Branch not found');
  }

  return {
    branchIds: branches.map((b) => b._id),
    branches,
    isChainWide: branches.length > 1,
    primaryBranch: branches[0],
  };
}

export function resolveDateWindow({
  from,
  to,
  datePreset,
  timeZone = 'UTC',
  now = new Date(),
} = {}) {
  const today = toBranchCalendarDay(now, timeZone);

  if (from && to) {
    const start = toBranchCalendarDay(from, timeZone);
    const endInclusive = toBranchCalendarDay(to, timeZone);
    const endExclusive = new Date(endInclusive.getTime() + MS_PER_DAY);
    const days = Math.max(1, Math.round((endExclusive.getTime() - start.getTime()) / MS_PER_DAY));
    return {
      startDate: start,
      endInclusive,
      endExclusive,
      days,
      preset: datePreset || 'custom',
    };
  }

  let spanDays = 30;
  let preset = datePreset || 'last_30d';
  if (preset === 'last_7d') spanDays = 7;
  else if (preset === 'last_14d') spanDays = 14;
  else if (preset === 'last_90d') spanDays = 90;
  else if (preset === 'mtd') {
    const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
    const endExclusive = new Date(today.getTime() + MS_PER_DAY);
    const days = Math.max(
      1,
      Math.round((endExclusive.getTime() - monthStart.getTime()) / MS_PER_DAY)
    );
    return { startDate: monthStart, endInclusive: today, endExclusive, days, preset };
  } else {
    preset = 'last_30d';
    spanDays = 30;
  }

  const endExclusive = new Date(today.getTime() + MS_PER_DAY);
  const startDate = new Date(endExclusive.getTime() - spanDays * MS_PER_DAY);
  return {
    startDate,
    endInclusive: today,
    endExclusive,
    days: spanDays,
    preset,
  };
}

function isoDate(d) {
  return new Date(d).toISOString().slice(0, 10);
}

export function detectMetricAnomalies({ dailySeries = [], metricLabel = 'Hotel' } = {}) {
  if (!Array.isArray(dailySeries) || dailySeries.length < 7) {
    return [];
  }

  const anomalies = [];

  const analyze = ({ field, mode, minThreshold, zCutoff }) => {
    const values = dailySeries.map((d) => Number(d[field] || 0));
    const n = values.length;
    const mean = values.reduce((a, b) => a + b, 0) / n;
    const variance = values.reduce((a, v) => a + (v - mean) ** 2, 0) / n;
    const std = Math.sqrt(variance);
    if (std <= 0) return;

    const inspectFrom = Math.max(0, n - 14);
    for (let i = inspectFrom; i < n; i += 1) {
      const val = values[i];
      const z = (val - mean) / std;

      if (mode === 'high' && val >= minThreshold && z >= zCutoff) {
        anomalies.push({
          id: `anomaly-${field}-${dailySeries[i].date}`,
          metric: field,
          severity: z >= 3 ? 'Critical' : 'Warning',
          date: dailySeries[i].date,
          observedValue: val,
          baselineMean: roundTo(mean, 2),
          baselineStd: roundTo(std, 2),
          zScore: roundTo(z, 2),
          explanation: `${metricLabel}: ${val} cancellations on ${dailySeries[i].date} vs trailing baseline ${roundTo(mean, 1)}/day (z = +${roundTo(z, 2)}).`,
        });
      }

      if (mode === 'low' && mean > 0 && z <= -zCutoff && val < mean * 0.6) {
        anomalies.push({
          id: `anomaly-${field}-${dailySeries[i].date}`,
          metric: field,
          severity: z <= -2.8 ? 'Critical' : 'Warning',
          date: dailySeries[i].date,
          observedValue: val,
          baselineMean: Math.round(mean),
          baselineStd: Math.round(std),
          zScore: roundTo(z, 2),
          explanation: `${metricLabel}: revenue fell to ${Math.round(val / 100)} on ${dailySeries[i].date} vs trailing mean ${Math.round(mean / 100)}/day (z = ${roundTo(z, 2)}).`,
        });
      }
    }
  };

  analyze({ field: 'cancellations', mode: 'high', minThreshold: 2, zCutoff: 2.0 });
  analyze({ field: 'totalRevenueMinor', mode: 'low', minThreshold: 0, zCutoff: 1.9 });

  return anomalies.sort((a, b) => Math.abs(b.zScore) - Math.abs(a.zScore)).slice(0, 10);
}

async function computeAnalyticsBundle({ branchIds, branches, startDate, endExclusive, timeZone }) {
  const objectIds = branchIds.map((id) => new mongoose.Types.ObjectId(String(id)));
  const nights = getNightDates(startDate, endExclusive, timeZone);

  const [
    activeRooms,
    allocations,
    bookingsInPeriod,
    createdBookingsInPeriod,
    chargesInPeriod,
    paymentsInPeriod,
    refundsInPeriod,
    hkAgg,
    hkTypeAgg,
    maintAgg,
    maintCatAgg,
    feedbackAgg,
    taxAgg,
    nightAuditDocs,
    foliosWithRoomCharge,
    repeatGuestsAgg,
    openFoliosAgg,
    pendingRefundCount,
    openHkCount,
    openMaintCount,
  ] = await Promise.all([
    Room.find({
      branch: { $in: objectIds },
      isActive: true,
      isArchived: { $ne: true },
    })
      .populate('roomType', 'name code')
      .lean(),
    RoomAllocation.find({
      branch: { $in: objectIds },
      date: { $gte: startDate, $lt: endExclusive },
    }).lean(),
    Booking.find({
      branch: { $in: objectIds },
      isDeleted: false,
      checkIn: { $lt: endExclusive },
      checkOut: { $gt: startDate },
    })
      .populate('guest', 'firstName lastName nationality idDocument.country vipTier isVip')
      .populate('lines.roomType', 'name code')
      .lean(),
    Booking.find({
      branch: { $in: objectIds },
      isDeleted: false,
      createdAt: { $gte: startDate, $lt: endExclusive },
    })
      .select('status source checkIn createdAt cancelledAt noShowAt nights priceSnapshot')
      .lean(),
    Charge.aggregate([
      {
        $match: {
          branch: { $in: objectIds },
          voided: { $ne: true },
          $or: [
            { serviceDate: { $gte: startDate, $lt: endExclusive } },
            {
              serviceDate: { $exists: false },
              createdAt: { $gte: startDate, $lt: endExclusive },
            },
          ],
        },
      },
      {
        $group: {
          _id: {
            category: '$category',
            day: {
              $dateToString: {
                format: '%Y-%m-%d',
                date: { $ifNull: ['$serviceDate', '$createdAt'] },
                timezone: timeZone,
              },
            },
          },
          totalMinor: { $sum: '$totalMinor' },
          taxMinor: { $sum: '$taxMinor' },
          inclusiveTaxMinor: { $sum: '$inclusiveTaxMinor' },
          exclusiveTaxMinor: { $sum: '$exclusiveTaxMinor' },
          serviceChargeMinor: { $sum: '$serviceChargeMinor' },
          count: { $sum: 1 },
        },
      },
    ]),
    Payment.aggregate([
      {
        $match: {
          branch: { $in: objectIds },
          status: 'Succeeded',
          createdAt: { $gte: startDate, $lt: endExclusive },
        },
      },
      {
        $group: {
          _id: { method: '$method', isRefund: '$isRefund' },
          totalMinor: { $sum: '$amountMinor' },
          count: { $sum: 1 },
        },
      },
    ]),
    Refund.aggregate([
      {
        $match: {
          branch: { $in: objectIds },
          createdAt: { $gte: startDate, $lt: endExclusive },
        },
      },
      {
        $group: {
          _id: '$status',
          totalMinor: { $sum: '$amountMinor' },
          count: { $sum: 1 },
        },
      },
    ]),
    HousekeepingTask.aggregate([
      {
        $match: {
          branch: { $in: objectIds },
          createdAt: { $gte: startDate, $lt: endExclusive },
        },
      },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          completed: {
            $sum: { $cond: [{ $in: ['$status', ['Completed', 'Inspected']] }, 1, 0] },
          },
          inspected: { $sum: { $cond: [{ $eq: ['$status', 'Inspected'] }, 1, 0] } },
          rejectedAny: { $sum: { $cond: [{ $gt: ['$rejectionCount', 0] }, 1, 0] } },
          dndSkipped: { $sum: { $cond: ['$dndSkipped', 1, 0] } },
          avgActualMinutes: { $avg: '$actualMinutes' },
        },
      },
    ]),
    HousekeepingTask.aggregate([
      {
        $match: {
          branch: { $in: objectIds },
          createdAt: { $gte: startDate, $lt: endExclusive },
        },
      },
      {
        $group: {
          _id: '$taskType',
          count: { $sum: 1 },
          avgMinutes: { $avg: '$actualMinutes' },
          completed: {
            $sum: { $cond: [{ $in: ['$status', ['Completed', 'Inspected']] }, 1, 0] },
          },
        },
      },
      { $sort: { count: -1 } },
    ]),
    MaintenanceTicket.aggregate([
      {
        $match: {
          branch: { $in: objectIds },
          createdAt: { $gte: startDate, $lt: endExclusive },
        },
      },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          resolved: {
            $sum: { $cond: [{ $in: ['$status', ['Resolved', 'Verified', 'Closed']] }, 1, 0] },
          },
          slaBreached: { $sum: { $cond: ['$slaResolutionBreached', 1, 0] } },
          totalCostMinor: { $sum: '$totalCostMinor' },
          totalMinutes: { $sum: '$totalMinutesSpent' },
          avgResolutionMinutes: {
            $avg: {
              $cond: [
                { $ne: ['$resolvedAt', null] },
                { $divide: [{ $subtract: ['$resolvedAt', '$createdAt'] }, 60000] },
                null,
              ],
            },
          },
        },
      },
    ]),
    MaintenanceTicket.aggregate([
      {
        $match: {
          branch: { $in: objectIds },
          createdAt: { $gte: startDate, $lt: endExclusive },
        },
      },
      {
        $group: {
          _id: '$category',
          count: { $sum: 1 },
          costMinor: { $sum: '$totalCostMinor' },
        },
      },
      { $sort: { count: -1 } },
    ]),
    Feedback.aggregate([
      {
        $match: {
          branch: { $in: objectIds },
          createdAt: { $gte: startDate, $lt: endExclusive },
        },
      },
      {
        $group: {
          _id: null,
          totalReviews: { $sum: 1 },
          avgRating: { $avg: '$overallRating' },
          avgCleanliness: { $avg: '$categoryRatings.cleanliness' },
          avgStaff: { $avg: '$categoryRatings.staff' },
          avgComfort: { $avg: '$categoryRatings.comfort' },
          avgFood: { $avg: '$categoryRatings.food' },
          avgValue: { $avg: '$categoryRatings.value' },
          avgLocation: { $avg: '$categoryRatings.location' },
          avgResponseMinutes: { $avg: '$responseMinutes' },
          promoters: { $sum: { $cond: [{ $eq: ['$npsCategory', 'Promoter'] }, 1, 0] } },
          detractors: { $sum: { $cond: [{ $eq: ['$npsCategory', 'Detractor'] }, 1, 0] } },
          npsRespondents: { $sum: { $cond: [{ $ne: ['$recommendScore', null] }, 1, 0] } },
          complaintsOpen: {
            $sum: {
              $cond: [
                {
                  $and: [
                    '$complaintTask.isComplaint',
                    { $in: ['$complaintTask.status', ['Open', 'InProgress']] },
                  ],
                },
                1,
                0,
              ],
            },
          },
          complaintsResolved: {
            $sum: {
              $cond: [
                {
                  $and: [
                    '$complaintTask.isComplaint',
                    { $eq: ['$complaintTask.status', 'Resolved'] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ]),
    Charge.aggregate([
      {
        $match: {
          branch: { $in: objectIds },
          voided: { $ne: true },
          serviceDate: { $gte: startDate, $lt: endExclusive },
        },
      },
      {
        $unwind: {
          path: '$taxBreakdown',
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $group: {
          _id: { code: '$taxBreakdown.code', name: '$taxBreakdown.name' },
          taxAmountMinor: { $sum: '$taxBreakdown.amountMinor' },
          count: { $sum: 1 },
        },
      },
      { $sort: { taxAmountMinor: -1 } },
    ]),
    NightAudit.find({
      branch: { $in: objectIds },
      businessDate: { $gte: startDate, $lt: endExclusive },
    })
      .sort({ businessDate: 1 })
      .populate('branch', 'name code')
      .lean(),
    Charge.distinct('folio', {
      branch: { $in: objectIds },
      voided: { $ne: true },
      category: 'Room',
      serviceDate: { $gte: startDate, $lt: endExclusive },
    }),
    Booking.aggregate([
      {
        $match: {
          branch: { $in: objectIds },
          isDeleted: false,
          status: { $in: ACTIVE_BOOKING_STATUSES },
        },
      },
      { $group: { _id: '$guest', bookingCount: { $sum: 1 } } },
    ]),
    Folio.aggregate([
      {
        $match: {
          branch: { $in: objectIds },
        },
      },
      {
        $group: {
          _id: null,
          totalReceivableMinor: {
            $sum: { $cond: [{ $gt: ['$balanceMinor', 0] }, '$balanceMinor', 0] },
          },
          openFoliosCount: {
            $sum: { $cond: [{ $eq: ['$status', 'Open'] }, 1, 0] },
          },
          cityLedgerBalanceMinor: {
            $sum: {
              $cond: [
                { $in: ['$cityLedgerStatus', ['Open', 'PartiallyPaid']] },
                { $max: [0, '$balanceMinor'] },
                0,
              ],
            },
          },
          flaggedUnpaidCount: { $sum: { $cond: ['$flaggedUnpaid', 1, 0] } },
        },
      },
    ]),
    Refund.countDocuments({ branch: { $in: objectIds }, status: 'Pending' }),
    HousekeepingTask.countDocuments({
      branch: { $in: objectIds },
      status: { $in: ['Pending', 'Assigned', 'In Progress'] },
    }),
    MaintenanceTicket.countDocuments({
      branch: { $in: objectIds },
      status: { $in: ['New', 'Assigned', 'In Progress', 'Waiting for Parts', 'Reopened'] },
    }),
  ]);

  const bookingsWithRoomCharges = new Set();
  if (foliosWithRoomCharge.length > 0) {
    const folios = await Folio.find({ _id: { $in: foliosWithRoomCharge } })
      .select('booking')
      .lean();
    for (const f of folios) {
      if (f.booking) bookingsWithRoomCharges.add(String(f.booking));
    }
  }

  const physicalCountTotal = activeRooms.length;
  const oooRoomCountNow = activeRooms.filter(
    (r) => r.status === 'Out of Order' || r.status === 'Maintenance'
  ).length;
  const allocByDate = new Map();
  for (const a of allocations) {
    const dKey = isoDate(a.date);
    const cur = allocByDate.get(dKey) || { sellable: 0, ooo: 0 };
    cur.sellable += a.totalSellable || 0;
    cur.ooo += a.outOfOrder || 0;
    allocByDate.set(dKey, cur);
  }

  const dailyMap = new Map();
  for (const night of nights) {
    const dKey = isoDate(night);
    const alloc = allocByDate.get(dKey);
    const availableRooms =
      alloc && alloc.sellable > 0
        ? Math.max(0, alloc.sellable - alloc.ooo)
        : Math.max(0, physicalCountTotal - oooRoomCountNow);
    dailyMap.set(dKey, {
      date: dKey,
      availableRooms,
      occupiedRooms: 0,
      occupancyPercent: 0,
      roomRevenueMinor: 0,
      ancillaryRevenueMinor: 0,
      taxRevenueMinor: 0,
      totalRevenueMinor: 0,
      cancellations: 0,
      bookingsCreated: 0,
      adrMinor: 0,
      revparMinor: 0,
    });
  }

  const serviceCategoryMap = new Map();
  let postedRoomRevenueMinor = 0;
  let ancillaryRevenueMinor = 0;
  let taxTotalMinor = 0;
  let inclusiveTaxTotalMinor = 0;
  let exclusiveTaxTotalMinor = 0;
  let serviceChargeTotalMinor = 0;
  let discountsMinor = 0;

  for (const row of chargesInPeriod) {
    const cat = row._id.category;
    const dKey = row._id.day;
    const amt = Number(row.totalMinor || 0);
    const taxAmt = Number(row.taxMinor || 0);

    taxTotalMinor += taxAmt;
    inclusiveTaxTotalMinor += Number(row.inclusiveTaxMinor || 0);
    exclusiveTaxTotalMinor += Number(row.exclusiveTaxMinor || 0);
    serviceChargeTotalMinor += Number(row.serviceChargeMinor || 0);

    if (cat === 'Room') {
      postedRoomRevenueMinor += amt - taxAmt;
      if (dailyMap.has(dKey)) {
        dailyMap.get(dKey).roomRevenueMinor += Math.max(0, amt - taxAmt);
      }
    } else if (cat === 'Discount') {
      discountsMinor += Math.abs(amt);
      postedRoomRevenueMinor -= Math.abs(amt);
      if (dailyMap.has(dKey)) {
        dailyMap.get(dKey).roomRevenueMinor = Math.max(
          0,
          dailyMap.get(dKey).roomRevenueMinor - Math.abs(amt)
        );
      }
    } else if (ANCILLARY_CATEGORIES.includes(cat)) {
      ancillaryRevenueMinor += amt - taxAmt;
      serviceCategoryMap.set(cat, (serviceCategoryMap.get(cat) || 0) + (amt - taxAmt));
      if (dailyMap.has(dKey)) {
        dailyMap.get(dKey).ancillaryRevenueMinor += Math.max(0, amt - taxAmt);
      }
    }

    if (dailyMap.has(dKey)) {
      dailyMap.get(dKey).taxRevenueMinor += taxAmt;
    }
  }

  if (postedRoomRevenueMinor > 0) {
    serviceCategoryMap.set('Room', postedRoomRevenueMinor);
  }

  const sourceRevenueMap = new Map();
  const roomTypeRevenueMap = new Map();
  const nationalityCountMap = new Map();
  const stayGuestIds = new Set();

  let unpostedRoomRevenueMinor = 0;
  let leadTimeSum = 0;
  let leadTimeCount = 0;
  let alosSum = 0;
  let alosCount = 0;

  for (const b of bookingsInPeriod) {
    const isStayBooking = ACTIVE_BOOKING_STATUSES.includes(b.status);
    const hasPostedRoomCharges = bookingsWithRoomCharges.has(String(b._id));

    if (!isStayBooking) continue;

    if (b.guest) {
      stayGuestIds.add(String(b.guest._id || b.guest));
      const nat = b.guest.nationality || b.guest.idDocument?.country || 'Unspecified';
      nationalityCountMap.set(nat, (nationalityCountMap.get(nat) || 0) + 1);
    }

    if (b.createdAt && b.checkIn) {
      const lead = Math.max(
        0,
        Math.round((new Date(b.checkIn).getTime() - new Date(b.createdAt).getTime()) / MS_PER_DAY)
      );
      leadTimeSum += lead;
      leadTimeCount += 1;
    }
    alosSum += Number(b.nights || 1);
    alosCount += 1;

    const totalRoomsInBooking = (b.lines || []).reduce((acc, l) => acc + (l.quantity || 1), 0);
    const bookingNetRoomMinor = Math.max(
      0,
      Number(b.priceSnapshot?.roomSubtotalMinor || 0) -
        Number(b.priceSnapshot?.discountTotalMinor || 0)
    );
    const perNightTotalMinor = Math.round(bookingNetRoomMinor / Math.max(1, b.nights || 1));

    const bCheckIn = toBranchCalendarDay(b.checkIn, timeZone);
    const bCheckOut = toBranchCalendarDay(b.checkOut, timeZone);

    let nightsInRange = 0;
    for (const night of nights) {
      if (night >= bCheckIn && night < bCheckOut) {
        nightsInRange += 1;
        const dKey = isoDate(night);
        if (dailyMap.has(dKey)) {
          const dayEntry = dailyMap.get(dKey);
          dayEntry.occupiedRooms += totalRoomsInBooking;
          if (!hasPostedRoomCharges) {
            dayEntry.roomRevenueMinor += perNightTotalMinor;
          }
        }
      }
    }

    const recognizedStayRoomMinor =
      nightsInRange > 0
        ? Math.round((bookingNetRoomMinor * nightsInRange) / Math.max(1, b.nights))
        : 0;

    if (!hasPostedRoomCharges && nightsInRange > 0) {
      unpostedRoomRevenueMinor += recognizedStayRoomMinor;
    }

    const src = b.source || 'Web';
    sourceRevenueMap.set(src, (sourceRevenueMap.get(src) || 0) + recognizedStayRoomMinor);

    const totalLineSubtotal = (b.lines || []).reduce((s, l) => s + (l.lineSubtotalMinor || 0), 0);
    for (const l of b.lines || []) {
      const rtName = l.roomType?.name || 'Suite Category';
      const rtCode = l.roomType?.code || 'RM';
      const share =
        totalLineSubtotal > 0
          ? Math.round((recognizedStayRoomMinor * (l.lineSubtotalMinor || 0)) / totalLineSubtotal)
          : Math.round(recognizedStayRoomMinor / Math.max(1, (b.lines || []).length));
      const prev = roomTypeRevenueMap.get(rtName) || {
        roomType: rtName,
        code: rtCode,
        revenueMinor: 0,
        roomNights: 0,
      };
      prev.revenueMinor += share;
      prev.roomNights += nightsInRange * (l.quantity || 1);
      roomTypeRevenueMap.set(rtName, prev);
    }
  }

  const totalRoomRevenueMinor = postedRoomRevenueMinor + unpostedRoomRevenueMinor;
  if (unpostedRoomRevenueMinor > 0 && !serviceCategoryMap.has('Room')) {
    serviceCategoryMap.set('Room', unpostedRoomRevenueMinor);
  } else if (unpostedRoomRevenueMinor > 0) {
    serviceCategoryMap.set('Room', totalRoomRevenueMinor);
  }

  let createdTotal = 0;
  let createdConfirmed = 0;
  let createdCheckedInOrOut = 0;
  let createdCancelled = 0;
  let createdNoShow = 0;
  const paceMap = new Map();

  for (const b of createdBookingsInPeriod) {
    createdTotal += 1;
    if (['Confirmed', 'Checked-in', 'Checked-out'].includes(b.status)) createdConfirmed += 1;
    if (['Checked-in', 'Checked-out'].includes(b.status)) createdCheckedInOrOut += 1;
    if (b.status === 'Cancelled') createdCancelled += 1;
    if (b.status === 'No-show') createdNoShow += 1;

    const cDay = isoDate(toBranchCalendarDay(b.createdAt, timeZone));
    const curPace = paceMap.get(cDay) || { date: cDay, bookings: 0, projectedMinor: 0 };
    curPace.bookings += 1;
    curPace.projectedMinor += Number(b.priceSnapshot?.grandTotalMinor || 0);
    paceMap.set(cDay, curPace);

    if (dailyMap.has(cDay)) {
      dailyMap.get(cDay).bookingsCreated += 1;
    }
    if (b.status === 'Cancelled') {
      const cancelDay = isoDate(toBranchCalendarDay(b.cancelledAt || b.createdAt, timeZone));
      if (dailyMap.has(cancelDay)) {
        dailyMap.get(cancelDay).cancellations += 1;
      }
    }
  }

  for (const b of bookingsInPeriod) {
    if (b.status === 'Cancelled' && b.cancelledAt) {
      const cAt = new Date(b.cancelledAt);
      if (cAt >= startDate && cAt < endExclusive && new Date(b.createdAt) < startDate) {
        createdCancelled += 1;
        createdTotal += 1;
        const cancelDay = isoDate(toBranchCalendarDay(cAt, timeZone));
        if (dailyMap.has(cancelDay)) {
          dailyMap.get(cancelDay).cancellations += 1;
        }
      }
    }
  }

  let availableRoomNights = 0;
  let occupiedRoomNights = 0;
  const dailySeries = [];

  for (const d of dailyMap.values()) {
    d.totalRevenueMinor = d.roomRevenueMinor + d.ancillaryRevenueMinor;
    d.occupancyPercent =
      d.availableRooms > 0
        ? Math.min(100, roundTo((d.occupiedRooms / d.availableRooms) * 100, 1))
        : 0;
    d.adrMinor = d.occupiedRooms > 0 ? Math.round(d.roomRevenueMinor / d.occupiedRooms) : 0;
    d.revparMinor = d.availableRooms > 0 ? Math.round(d.roomRevenueMinor / d.availableRooms) : 0;
    availableRoomNights += d.availableRooms;
    occupiedRoomNights += d.occupiedRooms;
    dailySeries.push(d);
  }

  const totalNetRevenueMinor = totalRoomRevenueMinor + ancillaryRevenueMinor;
  const occupancyPercent =
    availableRoomNights > 0
      ? Math.min(100, roundTo((occupiedRoomNights / availableRoomNights) * 100, 1))
      : 0;
  const adrMinor =
    occupiedRoomNights > 0 ? Math.round(totalRoomRevenueMinor / occupiedRoomNights) : 0;
  const revparMinor =
    availableRoomNights > 0 ? Math.round(totalRoomRevenueMinor / availableRoomNights) : 0;

  const bookingCountByGuest = new Map(repeatGuestsAgg.map((r) => [String(r._id), r.bookingCount]));
  let repeatGuestsCount = 0;
  let firstTimeGuestsCount = 0;
  for (const gid of stayGuestIds) {
    if ((bookingCountByGuest.get(gid) || 0) >= 2) repeatGuestsCount += 1;
    else firstTimeGuestsCount += 1;
  }
  const uniqueGuestCount = stayGuestIds.size;

  const paymentMix = [];
  let collectedPaymentsMinor = 0;
  let refundedPaymentsMinor = 0;
  for (const p of paymentsInPeriod) {
    if (p._id.isRefund) {
      refundedPaymentsMinor += Math.abs(p.totalMinor || 0);
    } else {
      collectedPaymentsMinor += p.totalMinor || 0;
      paymentMix.push({
        method: p._id.method,
        totalMinor: p.totalMinor || 0,
        count: p.count || 0,
      });
    }
  }

  const hkSummary = hkAgg[0] || {};
  const maintSummary = maintAgg[0] || {};
  const fbSummary = feedbackAgg[0] || {};
  const npsDenom = fbSummary.npsRespondents || 0;
  const npsScore =
    npsDenom > 0
      ? Math.round((((fbSummary.promoters || 0) - (fbSummary.detractors || 0)) / npsDenom) * 100)
      : null;

  const nightAuditSummary = {
    daysClosed: nightAuditDocs.length,
    roomRevenueMinor: nightAuditDocs.reduce((s, d) => s + (d.summary?.roomRevenueMinor || 0), 0),
    ancillaryRevenueMinor: nightAuditDocs.reduce(
      (s, d) => s + (d.summary?.ancillaryRevenueMinor || 0),
      0
    ),
    taxMinor: nightAuditDocs.reduce((s, d) => s + (d.summary?.taxMinor || 0), 0),
    paymentsCollectedMinor: nightAuditDocs.reduce(
      (s, d) => s + (d.summary?.paymentsCollectedMinor || 0),
      0
    ),
    refundsMinor: nightAuditDocs.reduce((s, d) => s + (d.summary?.refundsMinor || 0), 0),
    netRevenueMinor: nightAuditDocs.reduce((s, d) => s + (d.summary?.netRevenueMinor || 0), 0),
    flaggedUnpaidCount: nightAuditDocs.reduce(
      (s, d) => s + (d.steps?.unpaidFolios?.flaggedCount || 0),
      0
    ),
    records: nightAuditDocs.map((d) => ({
      _id: d._id,
      auditNumber: d.auditNumber,
      branchName: d.branch?.name || '',
      businessDate: isoDate(d.businessDate),
      status: d.status,
      occupiedRooms: d.summary?.occupiedRooms || 0,
      totalRooms: d.summary?.totalRooms || 0,
      netRevenueMinor: d.summary?.netRevenueMinor || 0,
      flaggedUnpaid: d.steps?.unpaidFolios?.flaggedCount || 0,
    })),
  };

  const openFolioStats = openFoliosAgg[0] || {
    totalReceivableMinor: 0,
    openFoliosCount: 0,
    cityLedgerBalanceMinor: 0,
    flaggedUnpaidCount: 0,
  };

  const anomalies = detectMetricAnomalies({
    dailySeries,
    metricLabel: branches.length === 1 ? branches[0].name : 'Portfolio',
  });

  return {
    kpis: {
      occupancyPercent,
      occupiedRoomNights,
      availableRoomNights,
      adrMinor,
      revparMinor,
      roomRevenueMinor: totalRoomRevenueMinor,
      ancillaryRevenueMinor,
      totalRevenueMinor: totalNetRevenueMinor,
      taxTotalMinor,
      serviceChargeTotalMinor,
      discountsMinor,
      collectedPaymentsMinor,
      refundedPaymentsMinor,
      cancellationRatePercent:
        createdTotal > 0 ? roundTo((createdCancelled / createdTotal) * 100, 1) : 0,
      noShowRatePercent: createdTotal > 0 ? roundTo((createdNoShow / createdTotal) * 100, 1) : 0,
      avgLeadTimeDays: leadTimeCount > 0 ? roundTo(leadTimeSum / leadTimeCount, 1) : 0,
      avgLengthOfStay: alosCount > 0 ? roundTo(alosSum / alosCount, 1) : 0,
      repeatGuestRatePercent:
        uniqueGuestCount > 0 ? roundTo((repeatGuestsCount / uniqueGuestCount) * 100, 1) : 0,
    },
    dailySeries,
    revenueBySource: Array.from(sourceRevenueMap.entries())
      .map(([source, revenueMinor]) => ({ source, revenueMinor }))
      .sort((a, b) => b.revenueMinor - a.revenueMinor),
    revenueByRoomType: Array.from(roomTypeRevenueMap.values()).sort(
      (a, b) => b.revenueMinor - a.revenueMinor
    ),
    revenueByService: Array.from(serviceCategoryMap.entries())
      .map(([category, revenueMinor]) => ({ category, revenueMinor }))
      .sort((a, b) => b.revenueMinor - a.revenueMinor),
    bookingPace: Array.from(paceMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
    bookingFunnel: [
      { stage: 'Created', count: createdTotal, ratePercent: createdTotal > 0 ? 100 : 0 },
      {
        stage: 'Confirmed',
        count: createdConfirmed,
        ratePercent: createdTotal > 0 ? roundTo((createdConfirmed / createdTotal) * 100, 1) : 0,
      },
      {
        stage: 'Checked-in / Stayed',
        count: createdCheckedInOrOut,
        ratePercent:
          createdTotal > 0 ? roundTo((createdCheckedInOrOut / createdTotal) * 100, 1) : 0,
      },
      {
        stage: 'Cancelled',
        count: createdCancelled,
        ratePercent: createdTotal > 0 ? roundTo((createdCancelled / createdTotal) * 100, 1) : 0,
      },
      {
        stage: 'No-show',
        count: createdNoShow,
        ratePercent: createdTotal > 0 ? roundTo((createdNoShow / createdTotal) * 100, 1) : 0,
      },
    ],
    guestDemographics: {
      uniqueGuests: uniqueGuestCount,
      repeatGuests: repeatGuestsCount,
      firstTimeGuests: firstTimeGuestsCount,
      repeatRatePercent:
        uniqueGuestCount > 0 ? roundTo((repeatGuestsCount / uniqueGuestCount) * 100, 1) : 0,
      nationalityMix: Array.from(nationalityCountMap.entries())
        .map(([nationality, guests]) => ({ nationality, guests }))
        .sort((a, b) => b.guests - a.guests),
    },
    housekeepingPerformance: {
      totalTasks: hkSummary.total || 0,
      completedTasks: hkSummary.completed || 0,
      inspectedTasks: hkSummary.inspected || 0,
      completionRatePercent:
        hkSummary.total > 0 ? roundTo((hkSummary.completed / hkSummary.total) * 100, 1) : 0,
      rejectionRatePercent:
        hkSummary.total > 0 ? roundTo((hkSummary.rejectedAny / hkSummary.total) * 100, 1) : 0,
      dndSkippedCount: hkSummary.dndSkipped || 0,
      avgDurationMinutes: roundTo(hkSummary.avgActualMinutes || 0, 1),
      openTasksCount: openHkCount,
      byTaskType: hkTypeAgg.map((t) => ({
        taskType: t._id,
        count: t.count,
        completed: t.completed,
        avgMinutes: roundTo(t.avgMinutes || 0, 1),
      })),
    },
    maintenancePerformance: {
      totalTickets: maintSummary.total || 0,
      resolvedTickets: maintSummary.resolved || 0,
      openTicketsCount: openMaintCount,
      slaBreachedCount: maintSummary.slaBreached || 0,
      slaCompliancePercent:
        maintSummary.total > 0
          ? roundTo(
              ((maintSummary.total - (maintSummary.slaBreached || 0)) / maintSummary.total) * 100,
              1
            )
          : 100,
      totalCostMinor: maintSummary.totalCostMinor || 0,
      avgResolutionMinutes: roundTo(maintSummary.avgResolutionMinutes || 0, 1),
      byCategory: maintCatAgg.map((c) => ({
        category: c._id,
        count: c.count,
        costMinor: c.costMinor || 0,
      })),
    },
    feedbackSummary: {
      totalReviews: fbSummary.totalReviews || 0,
      avgOverallRating: roundTo(fbSummary.avgRating || 0, 2),
      npsScore,
      avgResponseMinutes: roundTo(fbSummary.avgResponseMinutes || 0, 1),
      complaintsOpen: fbSummary.complaintsOpen || 0,
      complaintsResolved: fbSummary.complaintsResolved || 0,
      categoryAverages: [
        { category: 'Cleanliness', avgScore: roundTo(fbSummary.avgCleanliness || 0, 2) },
        { category: 'Staff', avgScore: roundTo(fbSummary.avgStaff || 0, 2) },
        { category: 'Comfort', avgScore: roundTo(fbSummary.avgComfort || 0, 2) },
        { category: 'Dining', avgScore: roundTo(fbSummary.avgFood || 0, 2) },
        { category: 'Value', avgScore: roundTo(fbSummary.avgValue || 0, 2) },
        { category: 'Location', avgScore: roundTo(fbSummary.avgLocation || 0, 2) },
      ],
    },
    taxSummary: {
      totalTaxMinor: taxTotalMinor,
      inclusiveTaxTotalMinor,
      exclusiveTaxTotalMinor,
      serviceChargeTotalMinor,
      byTaxCode: taxAgg.map((t) => ({
        code: t._id.code || 'TAX',
        name: t._id.name || t._id.code || 'Tax',
        taxAmountMinor: t.taxAmountMinor || 0,
        entries: t.count || 0,
      })),
    },
    nightAuditSummary,
    financeSnapshot: {
      paymentMix,
      collectedPaymentsMinor,
      refundedPaymentsMinor,
      pendingRefundsCount: pendingRefundCount,
      pendingRefundsMinor: refundsInPeriod
        .filter((r) => r._id === 'Pending')
        .reduce((s, r) => s + (r.totalMinor || 0), 0),
      receivables: openFolioStats,
    },
    anomalies,
  };
}

export async function getAnalyticsSummary(req, query = {}) {
  const scope = await resolveAnalyticsBranchScope(req, query.branchId);
  const tz = scope.primaryBranch?.timezone || 'UTC';
  const window = resolveDateWindow({
    from: query.from,
    to: query.to,
    datePreset: query.datePreset,
    timeZone: tz,
  });

  const cacheKey = [
    'analytics',
    scope.branchIds.map(String).sort().join(','),
    isoDate(window.startDate),
    isoDate(window.endInclusive),
  ].join(':');

  return getCachedOrCompute(
    cacheKey,
    { bypass: query.refresh === 'true' || process.env.NODE_ENV === 'test' },
    async () => {
      const bundle = await computeAnalyticsBundle({
        branchIds: scope.branchIds,
        branches: scope.branches,
        startDate: window.startDate,
        endExclusive: window.endExclusive,
        timeZone: tz,
      });

      return {
        branch: scope.isChainWide
          ? { _id: 'all', name: 'All Properties (Chain)', code: 'ALL', currency: 'USD' }
          : scope.primaryBranch,
        branchesCount: scope.branches.length,
        window: {
          from: isoDate(window.startDate),
          to: isoDate(window.endInclusive),
          days: window.days,
          preset: window.preset,
          timezone: tz,
        },
        ...bundle,
      };
    }
  );
}

export async function getRoleDashboard(req, query = {}) {
  const roleName = req.user?.roleName || 'Branch Manager';
  const requestedView =
    query.view ||
    (roleName === 'Super Admin'
      ? 'super_admin'
      : roleName === 'Accountant'
        ? 'accountant'
        : 'manager');

  const scope = await resolveAnalyticsBranchScope(
    req,
    requestedView === 'super_admin' && roleName === 'Super Admin' && !query.branchId
      ? 'all'
      : query.branchId
  );
  const tz = scope.primaryBranch?.timezone || 'UTC';
  const window = resolveDateWindow({
    from: query.from,
    to: query.to,
    datePreset: query.datePreset || 'last_30d',
    timeZone: tz,
  });

  const today = toBranchCalendarDay(new Date(), tz);
  const tomorrow = new Date(today.getTime() + MS_PER_DAY);
  const branchObjectIds = scope.branchIds.map((id) => new mongoose.Types.ObjectId(String(id)));

  const cacheKey = [
    'dashboard',
    requestedView,
    scope.branchIds.map(String).sort().join(','),
    isoDate(window.startDate),
    isoDate(window.endInclusive),
    isoDate(today),
  ].join(':');

  return getCachedOrCompute(
    cacheKey,
    { bypass: query.refresh === 'true' || process.env.NODE_ENV === 'test' },
    async () => {
      const [analytics, arrivalsDue, departuresDue, inHouseBookings, allRooms, revenueTodayAgg] =
        await Promise.all([
          computeAnalyticsBundle({
            branchIds: scope.branchIds,
            branches: scope.branches,
            startDate: window.startDate,
            endExclusive: window.endExclusive,
            timeZone: tz,
          }),
          Booking.countDocuments({
            branch: { $in: branchObjectIds },
            isDeleted: false,
            status: { $in: ['Confirmed', 'Pending'] },
            checkIn: { $gte: today, $lt: tomorrow },
          }),
          Booking.countDocuments({
            branch: { $in: branchObjectIds },
            isDeleted: false,
            status: 'Checked-in',
            checkOut: { $lte: tomorrow },
          }),
          Booking.countDocuments({
            branch: { $in: branchObjectIds },
            isDeleted: false,
            status: 'Checked-in',
          }),
          Room.find({
            branch: { $in: branchObjectIds },
            isActive: true,
            isArchived: { $ne: true },
          })
            .populate('roomType', 'name code')
            .lean(),
          Charge.aggregate([
            {
              $match: {
                branch: { $in: branchObjectIds },
                voided: { $ne: true },
                category: { $nin: ['Tax', 'ServiceCharge'] },
                serviceDate: { $gte: today, $lt: tomorrow },
              },
            },
            { $group: { _id: null, totalMinor: { $sum: '$totalMinor' } } },
          ]),
        ]);

      const availTypeMap = new Map();
      let occupiedRoomsNow = 0;
      const sellableRoomsNow = allRooms.filter(
        (r) => r.status !== 'Out of Order' && r.status !== 'Maintenance'
      ).length;

      for (const r of allRooms) {
        if (r.status === 'Occupied') occupiedRoomsNow += 1;
        const typeName = r.roomType?.name || 'Suite';
        const row = availTypeMap.get(typeName) || {
          roomType: typeName,
          total: 0,
          availableNow: 0,
          occupiedNow: 0,
          oooNow: 0,
        };
        row.total += 1;
        if (['Available', 'Ready'].includes(r.status)) row.availableNow += 1;
        else if (r.status === 'Occupied') row.occupiedNow += 1;
        else if (['Out of Order', 'Maintenance'].includes(r.status)) row.oooNow += 1;
        availTypeMap.set(typeName, row);
      }

      const occupancyNowPercent =
        sellableRoomsNow > 0 ? roundTo((occupiedRoomsNow / sellableRoomsNow) * 100, 1) : 0;

      let branchComparison = [];
      if (scope.branches.length > 1) {
        branchComparison = await Promise.all(
          scope.branches.map(async (br) => {
            const bBundle = await computeAnalyticsBundle({
              branchIds: [br._id],
              branches: [br],
              startDate: window.startDate,
              endExclusive: window.endExclusive,
              timeZone: br.timezone || 'UTC',
            });
            return {
              branchId: String(br._id),
              name: br.name,
              code: br.code,
              currency: br.currency || 'USD',
              occupancyPercent: bBundle.kpis.occupancyPercent,
              adrMinor: bBundle.kpis.adrMinor,
              revparMinor: bBundle.kpis.revparMinor,
              totalRevenueMinor: bBundle.kpis.totalRevenueMinor,
              openTickets: bBundle.maintenancePerformance.openTicketsCount,
              avgRating: bBundle.feedbackSummary.avgOverallRating,
            };
          })
        );
        branchComparison.sort((a, b) => b.totalRevenueMinor - a.totalRevenueMinor);
      }

      const revenueTodayMinor = revenueTodayAgg[0]?.totalMinor || 0;

      return {
        view: requestedView,
        branch: scope.isChainWide
          ? { _id: 'all', name: 'All Properties (Chain)', code: 'ALL', currency: 'USD' }
          : scope.primaryBranch,
        branches: scope.branches.map((b) => ({
          _id: b._id,
          name: b.name,
          code: b.code,
          currency: b.currency || 'USD',
        })),
        window: {
          from: isoDate(window.startDate),
          to: isoDate(window.endInclusive),
          days: window.days,
          preset: window.preset,
        },
        liveOperations: {
          arrivalsDue,
          departuresDue,
          inHouseCount: inHouseBookings,
          occupancyNowPercent,
          occupiedRoomsNow,
          sellableRoomsNow,
          availableByType: Array.from(availTypeMap.values()),
          openTicketsCount: analytics.maintenancePerformance.openTicketsCount,
          pendingHousekeepingTasks: analytics.housekeepingPerformance.openTasksCount,
          revenueTodayMinor,
        },
        branchComparison,
        ...analytics,
      };
    }
  );
}
