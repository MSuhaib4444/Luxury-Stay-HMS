import {
  Booking,
  Charge,
  Feedback,
  HousekeepingTask,
  MaintenanceTicket,
  SavedReport,
} from '../models/index.js';
import { audit } from '../utils/audit.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors.js';
import {
  getAnalyticsSummary,
  resolveAnalyticsBranchScope,
  resolveDateWindow,
} from './analytics.service.js';

export const REPORT_CATALOG = {
  occupancy_adr_revpar: {
    key: 'occupancy_adr_revpar',
    label: 'Occupancy, ADR & RevPAR',
    category: 'Performance',
    description: 'Daily or monthly room utilization, Average Daily Rate, and RevPAR.',
    groupByOptions: ['day', 'month'],
    filtersSupported: [],
    columns: [
      { key: 'date', label: 'Period', type: 'string' },
      { key: 'availableRooms', label: 'Sellable Rooms', type: 'number' },
      { key: 'occupiedRooms', label: 'Rooms Sold', type: 'number' },
      { key: 'occupancyPercent', label: 'Occupancy %', type: 'percent' },
      { key: 'adrMinor', label: 'ADR', type: 'currency' },
      { key: 'revparMinor', label: 'RevPAR', type: 'currency' },
      { key: 'roomRevenueMinor', label: 'Room Revenue', type: 'currency' },
      { key: 'ancillaryRevenueMinor', label: 'Ancillary Revenue', type: 'currency' },
      { key: 'totalRevenueMinor', label: 'Net Revenue', type: 'currency' },
    ],
  },
  revenue_breakdown: {
    key: 'revenue_breakdown',
    label: 'Revenue Breakdown',
    category: 'Finance',
    description: 'Revenue sliced by day, booking source, room type, or service category.',
    groupByOptions: ['category', 'source', 'roomType', 'day'],
    filtersSupported: ['category'],
    columns: [
      { key: 'groupLabel', label: 'Segment', type: 'string' },
      { key: 'secondaryLabel', label: 'Detail', type: 'string' },
      { key: 'count', label: 'Volume / Nights', type: 'number' },
      { key: 'revenueMinor', label: 'Revenue', type: 'currency' },
      { key: 'sharePercent', label: 'Share %', type: 'percent' },
    ],
  },
  bookings_pace: {
    key: 'bookings_pace',
    label: 'Reservations & Booking Pace',
    category: 'Reservations',
    description: 'Detailed reservations ledger with channel, lead time, nights, and status.',
    groupByOptions: ['', 'source', 'status'],
    filtersSupported: ['status', 'source'],
    columns: [
      { key: 'reference', label: 'Booking Ref', type: 'string' },
      { key: 'guestName', label: 'Guest', type: 'string' },
      { key: 'branchName', label: 'Property', type: 'string' },
      { key: 'source', label: 'Channel', type: 'string' },
      { key: 'status', label: 'Status', type: 'string' },
      { key: 'checkIn', label: 'Check-In', type: 'date' },
      { key: 'checkOut', label: 'Check-Out', type: 'date' },
      { key: 'nights', label: 'Nights', type: 'number' },
      { key: 'leadTimeDays', label: 'Lead Days', type: 'number' },
      { key: 'grandTotalMinor', label: 'Total Amount', type: 'currency' },
    ],
  },
  cancellations_noshow: {
    key: 'cancellations_noshow',
    label: 'Cancellations & No-Shows',
    category: 'Reservations',
    description: 'Lost stay audit detailing cancellation fees, timestamps, and guest reasons.',
    groupByOptions: ['', 'source', 'status'],
    filtersSupported: ['source', 'status'],
    columns: [
      { key: 'reference', label: 'Booking Ref', type: 'string' },
      { key: 'guestName', label: 'Guest', type: 'string' },
      { key: 'status', label: 'Outcome', type: 'string' },
      { key: 'source', label: 'Channel', type: 'string' },
      { key: 'checkIn', label: 'Scheduled Arrival', type: 'date' },
      { key: 'eventDate', label: 'Cancelled / Marked Date', type: 'date' },
      { key: 'cancellationFeeMinor', label: 'Penalty Fee', type: 'currency' },
      { key: 'cancellationReason', label: 'Reason', type: 'string' },
    ],
  },
  guest_demographics: {
    key: 'guest_demographics',
    label: 'Guest Nationality & Loyalty Mix',
    category: 'Guests',
    description: 'Visitor origin breakdown, repeat stays, and VIP/tier engagement.',
    groupByOptions: ['nationality', 'vipTier'],
    filtersSupported: [],
    columns: [
      { key: 'segment', label: 'Nationality / Segment', type: 'string' },
      { key: 'guestCount', label: 'Guests', type: 'number' },
      { key: 'bookingsCount', label: 'Stays', type: 'number' },
      { key: 'repeatGuests', label: 'Repeat Guests', type: 'number' },
      { key: 'totalSpendMinor', label: 'Total Stay Value', type: 'currency' },
    ],
  },
  operations_performance: {
    key: 'operations_performance',
    label: 'Housekeeping & Maintenance SLAs',
    category: 'Operations',
    description:
      'Department task turnaround, inspection rejections, SLA compliance & repair costs.',
    groupByOptions: ['department'],
    filtersSupported: [],
    columns: [
      { key: 'department', label: 'Department', type: 'string' },
      { key: 'workType', label: 'Work Stream / Category', type: 'string' },
      { key: 'totalCount', label: 'Total Items', type: 'number' },
      { key: 'completedCount', label: 'Completed / Resolved', type: 'number' },
      { key: 'avgMinutes', label: 'Avg Minutes', type: 'number' },
      { key: 'costMinor', label: 'Parts / Work Cost', type: 'currency' },
    ],
  },
  feedback_summary: {
    key: 'feedback_summary',
    label: 'Guest Feedback & Reputation',
    category: 'Experience',
    description:
      'Verified guest review scores, NPS category, manager response timing & complaints.',
    groupByOptions: ['', 'sourceType', 'sentimentLabel'],
    filtersSupported: [],
    columns: [
      { key: 'createdAt', label: 'Submitted', type: 'date' },
      { key: 'guestName', label: 'Guest', type: 'string' },
      { key: 'sourceType', label: 'Channel', type: 'string' },
      { key: 'overallRating', label: 'Rating / 5', type: 'number' },
      { key: 'recommendScore', label: 'NPS (0-10)', type: 'number' },
      { key: 'sentimentLabel', label: 'Sentiment', type: 'string' },
      { key: 'responseMinutes', label: 'Response Min', type: 'number' },
      { key: 'complaintStatus', label: 'Complaint Status', type: 'string' },
    ],
  },
  tax_summary: {
    key: 'tax_summary',
    label: 'Tax & Service Charge Ledger',
    category: 'Finance',
    description: 'Inclusive and exclusive folio tax breakdown plus hospitality service charges.',
    groupByOptions: ['', 'category'],
    filtersSupported: ['category'],
    columns: [
      { key: 'serviceDate', label: 'Posting Date', type: 'date' },
      { key: 'category', label: 'Charge Category', type: 'string' },
      { key: 'entries', label: 'Line Items', type: 'number' },
      { key: 'netBaseMinor', label: 'Net Base', type: 'currency' },
      { key: 'serviceChargeMinor', label: 'Service Charge', type: 'currency' },
      { key: 'inclusiveTaxMinor', label: 'Inclusive Tax', type: 'currency' },
      { key: 'exclusiveTaxMinor', label: 'Exclusive Tax', type: 'currency' },
      { key: 'taxMinor', label: 'Total Tax', type: 'currency' },
    ],
  },
  night_audit_summary: {
    key: 'night_audit_summary',
    label: 'Night Audit Closeout Summary',
    category: 'Finance',
    description: 'Closed business dates, room & ancillary postings, collections, and unpaid flags.',
    groupByOptions: [''],
    filtersSupported: [],
    columns: [
      { key: 'businessDate', label: 'Business Date', type: 'date' },
      { key: 'auditNumber', label: 'Audit Ref', type: 'string' },
      { key: 'branchName', label: 'Property', type: 'string' },
      { key: 'status', label: 'Status', type: 'string' },
      { key: 'occupiedRooms', label: 'Occupied / Total', type: 'string' },
      { key: 'netRevenueMinor', label: 'Net Revenue', type: 'currency' },
      { key: 'flaggedUnpaid', label: 'Unpaid Flags', type: 'number' },
    ],
  },
};

export function getReportCatalog() {
  return Object.values(REPORT_CATALOG);
}

function isoDate(d) {
  return d ? new Date(d).toISOString().slice(0, 10) : '';
}

function projectColumns(meta, requestedColumns) {
  const allCols = meta.columns;
  if (!Array.isArray(requestedColumns) || requestedColumns.length === 0) {
    return allCols;
  }
  const byKey = new Map(allCols.map((c) => [c.key, c]));
  const selected = requestedColumns.map((k) => byKey.get(k)).filter(Boolean);
  return selected.length > 0 ? selected : allCols;
}

export async function runCustomReport(req, payload = {}) {
  const reportKey = payload.baseReport;
  const meta = REPORT_CATALOG[reportKey];
  if (!meta) {
    throw new BadRequestError(`Unsupported base report "${reportKey}"`);
  }

  const scope = await resolveAnalyticsBranchScope(req, payload.branchId);
  const tz = scope.primaryBranch?.timezone || 'UTC';
  const window = resolveDateWindow({
    from: payload.from || payload.filters?.from,
    to: payload.to || payload.filters?.to,
    datePreset: payload.datePreset || 'last_30d',
    timeZone: tz,
  });

  const columns = projectColumns(meta, payload.columns);
  const groupBy = payload.groupBy || '';
  const filters = payload.filters || {};
  const page = Math.max(1, Number(payload.page || 1));
  const limit = Math.min(200, Math.max(1, Number(payload.limit || 25)));

  let allRows = [];
  let summary = {};

  if (reportKey === 'occupancy_adr_revpar') {
    const analytics = await getAnalyticsSummary(req, {
      branchId: payload.branchId,
      from: isoDate(window.startDate),
      to: isoDate(window.endInclusive),
      refresh: 'true',
    });

    if (groupBy === 'month') {
      const monthMap = new Map();
      for (const d of analytics.dailySeries) {
        const mKey = d.date.slice(0, 7);
        const cur = monthMap.get(mKey) || {
          date: mKey,
          availableRooms: 0,
          occupiedRooms: 0,
          roomRevenueMinor: 0,
          ancillaryRevenueMinor: 0,
          totalRevenueMinor: 0,
        };
        cur.availableRooms += d.availableRooms;
        cur.occupiedRooms += d.occupiedRooms;
        cur.roomRevenueMinor += d.roomRevenueMinor;
        cur.ancillaryRevenueMinor += d.ancillaryRevenueMinor;
        cur.totalRevenueMinor += d.totalRevenueMinor;
        monthMap.set(mKey, cur);
      }
      allRows = Array.from(monthMap.values()).map((m) => ({
        ...m,
        occupancyPercent:
          m.availableRooms > 0 ? Math.round((m.occupiedRooms / m.availableRooms) * 1000) / 10 : 0,
        adrMinor: m.occupiedRooms > 0 ? Math.round(m.roomRevenueMinor / m.occupiedRooms) : 0,
        revparMinor: m.availableRooms > 0 ? Math.round(m.roomRevenueMinor / m.availableRooms) : 0,
      }));
    } else {
      allRows = analytics.dailySeries;
    }

    summary = {
      occupancyPercent: analytics.kpis.occupancyPercent,
      adrMinor: analytics.kpis.adrMinor,
      revparMinor: analytics.kpis.revparMinor,
      totalRevenueMinor: analytics.kpis.totalRevenueMinor,
    };
  } else if (reportKey === 'revenue_breakdown') {
    const analytics = await getAnalyticsSummary(req, {
      branchId: payload.branchId,
      from: isoDate(window.startDate),
      to: isoDate(window.endInclusive),
      refresh: 'true',
    });

    const mode = groupBy || 'category';
    let raw = [];
    if (mode === 'source') {
      raw = analytics.revenueBySource.map((s) => ({
        groupLabel: s.source,
        secondaryLabel: 'Booking Source',
        count: 1,
        revenueMinor: s.revenueMinor,
      }));
    } else if (mode === 'roomType') {
      raw = analytics.revenueByRoomType.map((r) => ({
        groupLabel: r.roomType,
        secondaryLabel: r.code || 'Suite',
        count: r.roomNights,
        revenueMinor: r.revenueMinor,
      }));
    } else if (mode === 'day') {
      raw = analytics.dailySeries.map((d) => ({
        groupLabel: d.date,
        secondaryLabel: `${d.occupancyPercent}% occ`,
        count: d.occupiedRooms,
        revenueMinor: d.totalRevenueMinor,
      }));
    } else {
      raw = analytics.revenueByService
        .filter((s) => !filters.category || s.category === filters.category)
        .map((s) => ({
          groupLabel: s.category,
          secondaryLabel: s.category === 'Room' ? 'Accommodation' : 'Guest Service / Ancillary',
          count: 1,
          revenueMinor: s.revenueMinor,
        }));
    }

    const sumTotal = raw.reduce((acc, r) => acc + Math.max(0, r.revenueMinor || 0), 0) || 1;
    allRows = raw.map((r) => ({
      ...r,
      sharePercent: Math.round(((r.revenueMinor || 0) / sumTotal) * 1000) / 10,
    }));
    summary = { totalRevenueMinor: raw.reduce((a, r) => a + (r.revenueMinor || 0), 0) };
  } else if (reportKey === 'bookings_pace' || reportKey === 'cancellations_noshow') {
    const q = {
      branch: { $in: scope.branchIds },
      isDeleted: false,
      createdAt: { $gte: window.startDate, $lt: window.endExclusive },
    };
    if (reportKey === 'cancellations_noshow') {
      q.status = filters.status ? filters.status : { $in: ['Cancelled', 'No-show'] };
      delete q.createdAt;
      q.$or = [
        { cancelledAt: { $gte: window.startDate, $lt: window.endExclusive } },
        { noShowAt: { $gte: window.startDate, $lt: window.endExclusive } },
        { createdAt: { $gte: window.startDate, $lt: window.endExclusive } },
      ];
    } else if (filters.status) {
      q.status = filters.status;
    }
    if (filters.source) {
      q.source = filters.source;
    }

    const docs = await Booking.find(q)
      .populate('guest', 'firstName lastName')
      .populate('branch', 'name code')
      .sort({ createdAt: -1 })
      .lean();

    if (groupBy && reportKey === 'bookings_pace') {
      const grpMap = new Map();
      for (const b of docs) {
        const key = b[groupBy] || 'Other';
        const cur = grpMap.get(key) || {
          reference: `${key} Group`,
          guestName: `${key} Aggregate`,
          branchName: scope.primaryBranch?.name || '',
          source: groupBy === 'source' ? key : 'Mixed',
          status: groupBy === 'status' ? key : 'Mixed',
          checkIn: '',
          checkOut: '',
          nights: 0,
          leadTimeDays: 0,
          grandTotalMinor: 0,
          _n: 0,
        };
        cur.nights += b.nights || 1;
        cur.leadTimeDays += Math.max(
          0,
          Math.round((new Date(b.checkIn).getTime() - new Date(b.createdAt).getTime()) / 86_400_000)
        );
        cur.grandTotalMinor += b.priceSnapshot?.grandTotalMinor || 0;
        cur._n += 1;
        grpMap.set(key, cur);
      }
      allRows = Array.from(grpMap.values()).map((g) => ({
        ...g,
        leadTimeDays: g._n > 0 ? Math.round(g.leadTimeDays / g._n) : 0,
      }));
    } else {
      allRows = docs.map((b) => ({
        reference: b.reference,
        guestName: b.guest ? `${b.guest.firstName} ${b.guest.lastName}` : 'Guest',
        branchName: b.branch?.name || '',
        source: b.source,
        status: b.status,
        checkIn: isoDate(b.checkIn),
        checkOut: isoDate(b.checkOut),
        eventDate: isoDate(b.cancelledAt || b.noShowAt || b.updatedAt),
        nights: b.nights || 1,
        leadTimeDays: Math.max(
          0,
          Math.round((new Date(b.checkIn).getTime() - new Date(b.createdAt).getTime()) / 86_400_000)
        ),
        grandTotalMinor: b.priceSnapshot?.grandTotalMinor || 0,
        cancellationFeeMinor: b.cancellationFeeMinor || 0,
        cancellationReason: b.cancellationReason || '—',
      }));
    }

    summary = {
      totalBookings: docs.length,
      totalValueMinor: docs.reduce((s, d) => s + (d.priceSnapshot?.grandTotalMinor || 0), 0),
    };
  } else if (reportKey === 'guest_demographics') {
    const stays = await Booking.find({
      branch: { $in: scope.branchIds },
      isDeleted: false,
      status: { $in: ['Confirmed', 'Checked-in', 'Checked-out'] },
      checkIn: { $lt: window.endExclusive },
      checkOut: { $gt: window.startDate },
    })
      .populate('guest', 'nationality idDocument.country vipTier')
      .lean();

    const priorCounts = await Booking.aggregate([
      {
        $match: {
          branch: { $in: scope.branchIds },
          isDeleted: false,
          status: { $in: ['Confirmed', 'Checked-in', 'Checked-out'] },
        },
      },
      { $group: { _id: '$guest', count: { $sum: 1 } } },
    ]);
    const stayCountsByGuest = new Map(priorCounts.map((p) => [String(p._id), p.count]));

    const segMap = new Map();
    for (const s of stays) {
      const seg =
        groupBy === 'vipTier'
          ? s.guest?.vipTier || 'None'
          : s.guest?.nationality || s.guest?.idDocument?.country || 'Unspecified';
      const cur = segMap.get(seg) || {
        segment: seg,
        guestIds: new Set(),
        repeatIds: new Set(),
        bookingsCount: 0,
        totalSpendMinor: 0,
      };
      const gid = String(s.guest?._id || s.guest);
      cur.guestIds.add(gid);
      if ((stayCountsByGuest.get(gid) || 0) >= 2) cur.repeatIds.add(gid);
      cur.bookingsCount += 1;
      cur.totalSpendMinor += s.priceSnapshot?.grandTotalMinor || 0;
      segMap.set(seg, cur);
    }

    allRows = Array.from(segMap.values())
      .map((r) => ({
        segment: r.segment,
        guestCount: r.guestIds.size,
        bookingsCount: r.bookingsCount,
        repeatGuests: r.repeatIds.size,
        totalSpendMinor: r.totalSpendMinor,
      }))
      .sort((a, b) => b.bookingsCount - a.bookingsCount);

    summary = { segments: allRows.length, staysCount: stays.length };
  } else if (reportKey === 'operations_performance') {
    const [hkRows, maintRows] = await Promise.all([
      HousekeepingTask.aggregate([
        {
          $match: {
            branch: { $in: scope.branchIds },
            createdAt: { $gte: window.startDate, $lt: window.endExclusive },
          },
        },
        {
          $group: {
            _id: '$taskType',
            totalCount: { $sum: 1 },
            completedCount: {
              $sum: { $cond: [{ $in: ['$status', ['Completed', 'Inspected']] }, 1, 0] },
            },
            avgMinutes: { $avg: '$actualMinutes' },
          },
        },
      ]),
      MaintenanceTicket.aggregate([
        {
          $match: {
            branch: { $in: scope.branchIds },
            createdAt: { $gte: window.startDate, $lt: window.endExclusive },
          },
        },
        {
          $group: {
            _id: '$category',
            totalCount: { $sum: 1 },
            completedCount: {
              $sum: { $cond: [{ $in: ['$status', ['Resolved', 'Verified', 'Closed']] }, 1, 0] },
            },
            avgMinutes: { $avg: '$totalMinutesSpent' },
            costMinor: { $sum: '$totalCostMinor' },
          },
        },
      ]),
    ]);

    allRows = [
      ...hkRows.map((r) => ({
        department: 'Housekeeping',
        workType: r._id,
        totalCount: r.totalCount,
        completedCount: r.completedCount,
        avgMinutes: Math.round((r.avgMinutes || 0) * 10) / 10,
        costMinor: 0,
      })),
      ...maintRows.map((r) => ({
        department: 'Engineering & Maintenance',
        workType: r._id,
        totalCount: r.totalCount,
        completedCount: r.completedCount,
        avgMinutes: Math.round((r.avgMinutes || 0) * 10) / 10,
        costMinor: r.costMinor || 0,
      })),
    ];
    summary = { totalWorkStreams: allRows.length };
  } else if (reportKey === 'feedback_summary') {
    const docs = await Feedback.find({
      branch: { $in: scope.branchIds },
      createdAt: { $gte: window.startDate, $lt: window.endExclusive },
    })
      .populate('guest', 'firstName lastName')
      .sort({ createdAt: -1 })
      .lean();

    allRows = docs.map((f) => ({
      createdAt: isoDate(f.createdAt),
      guestName: f.guest ? `${f.guest.firstName} ${f.guest.lastName}` : 'Guest',
      sourceType: f.sourceType,
      overallRating: f.overallRating,
      recommendScore: f.recommendScore ?? '—',
      sentimentLabel: f.sentimentLabel,
      responseMinutes: f.responseMinutes ?? '—',
      complaintStatus: f.complaintTask?.isComplaint ? f.complaintTask.status : 'None',
    }));
    summary = {
      totalReviews: docs.length,
      avgRating:
        docs.length > 0
          ? Math.round((docs.reduce((s, d) => s + d.overallRating, 0) / docs.length) * 100) / 100
          : 0,
    };
  } else if (reportKey === 'tax_summary') {
    const docs = await Charge.find({
      branch: { $in: scope.branchIds },
      voided: { $ne: true },
      serviceDate: { $gte: window.startDate, $lt: window.endExclusive },
      ...(filters.category ? { category: filters.category } : {}),
    })
      .sort({ serviceDate: -1 })
      .lean();

    if (groupBy === 'category') {
      const byCat = new Map();
      for (const c of docs) {
        const cur = byCat.get(c.category) || {
          serviceDate: `${isoDate(window.startDate)}..${isoDate(window.endInclusive)}`,
          category: c.category,
          entries: 0,
          netBaseMinor: 0,
          serviceChargeMinor: 0,
          inclusiveTaxMinor: 0,
          exclusiveTaxMinor: 0,
          taxMinor: 0,
        };
        cur.entries += 1;
        cur.netBaseMinor += (c.totalMinor || 0) - (c.taxMinor || 0) - (c.serviceChargeMinor || 0);
        cur.serviceChargeMinor += c.serviceChargeMinor || 0;
        cur.inclusiveTaxMinor += c.inclusiveTaxMinor || 0;
        cur.exclusiveTaxMinor += c.exclusiveTaxMinor || 0;
        cur.taxMinor += c.taxMinor || 0;
        byCat.set(c.category, cur);
      }
      allRows = Array.from(byCat.values());
    } else {
      allRows = docs.map((c) => ({
        serviceDate: isoDate(c.serviceDate || c.createdAt),
        category: c.category,
        entries: 1,
        netBaseMinor: (c.totalMinor || 0) - (c.taxMinor || 0) - (c.serviceChargeMinor || 0),
        serviceChargeMinor: c.serviceChargeMinor || 0,
        inclusiveTaxMinor: c.inclusiveTaxMinor || 0,
        exclusiveTaxMinor: c.exclusiveTaxMinor || 0,
        taxMinor: c.taxMinor || 0,
      }));
    }

    summary = {
      taxTotalMinor: docs.reduce((s, d) => s + (d.taxMinor || 0), 0),
      serviceChargeTotalMinor: docs.reduce((s, d) => s + (d.serviceChargeMinor || 0), 0),
    };
  } else if (reportKey === 'night_audit_summary') {
    const analytics = await getAnalyticsSummary(req, {
      branchId: payload.branchId,
      from: isoDate(window.startDate),
      to: isoDate(window.endInclusive),
      refresh: 'true',
    });
    allRows = analytics.nightAuditSummary.records.map((r) => ({
      businessDate: r.businessDate,
      auditNumber: r.auditNumber,
      branchName: r.branchName,
      status: r.status,
      occupiedRooms: `${r.occupiedRooms}/${r.totalRooms}`,
      netRevenueMinor: r.netRevenueMinor,
      flaggedUnpaid: r.flaggedUnpaid,
    }));
    summary = {
      daysClosed: analytics.nightAuditSummary.daysClosed,
      netRevenueMinor: analytics.nightAuditSummary.netRevenueMinor,
    };
  }

  const total = allRows.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * limit;
  const items = allRows.slice(startIdx, startIdx + limit);

  return {
    reportKey,
    title: meta.label,
    branch: scope.isChainWide
      ? { _id: 'all', name: 'All Properties (Chain)', code: 'ALL', currency: 'USD' }
      : scope.primaryBranch,
    window: {
      from: isoDate(window.startDate),
      to: isoDate(window.endInclusive),
      days: window.days,
      preset: window.preset,
    },
    groupBy,
    columns,
    items,
    allRows: payload.includeAllRows ? allRows : undefined,
    page: safePage,
    limit,
    total,
    totalPages,
    summary,
  };
}

export async function listSavedReports(req, query = {}) {
  const scope = await resolveAnalyticsBranchScope(req, query.branchId);
  const branchFilter =
    req.user.roleName === 'Super Admin' && (!query.branchId || query.branchId === 'all')
      ? {}
      : { $or: [{ branch: { $in: scope.branchIds } }, { branch: null, isShared: true }] };

  const items = await SavedReport.find(branchFilter)
    .populate('branch', 'name code currency')
    .populate('createdBy', 'firstName lastName')
    .sort({ updatedAt: -1 })
    .lean();

  return { items };
}

export async function createSavedReport(req, body = {}) {
  let targetBranchId = null;
  if (body.branchId && body.branchId !== 'all') {
    const scope = await resolveAnalyticsBranchScope(req, body.branchId);
    targetBranchId = scope.primaryBranch._id;
  } else if (req.user.roleName !== 'Super Admin') {
    const scope = await resolveAnalyticsBranchScope(req, null);
    targetBranchId = scope.primaryBranch._id;
  }

  const doc = await SavedReport.create({
    name: body.name,
    description: body.description || '',
    branch: targetBranchId,
    baseReport: body.baseReport,
    columns: body.columns || [],
    filters: body.filters || {},
    groupBy: body.groupBy || '',
    datePreset: body.datePreset || 'last_30d',
    customStartDate: body.customStartDate ? new Date(body.customStartDate) : null,
    customEndDate: body.customEndDate ? new Date(body.customEndDate) : null,
    isShared: body.isShared !== false,
    schedule: body.schedule || { enabled: false, frequency: 'None', format: 'csv', recipients: [] },
    createdBy: req.user.id,
  });

  await audit(req, 'report.saved_create', 'SavedReport', String(doc._id), {
    name: doc.name,
    baseReport: doc.baseReport,
  });

  return doc;
}

function assertSavedReportAccess(req, report) {
  if (req.user.roleName === 'Super Admin') return;
  const userBranches = (req.user.branches || []).map(String);
  if (report.branch && !userBranches.includes(String(report.branch))) {
    throw new ForbiddenError('Cannot access saved report from another branch');
  }
  if (!report.branch && String(report.createdBy) !== String(req.user.id) && !report.isShared) {
    throw new ForbiddenError('Access denied for this saved report');
  }
}

export async function updateSavedReport(req, id, body = {}) {
  const report = await SavedReport.findById(id);
  if (!report) throw new NotFoundError('Saved report not found');
  assertSavedReportAccess(req, report);

  const before = { name: report.name, groupBy: report.groupBy };
  if (body.name !== undefined) report.name = body.name;
  if (body.description !== undefined) report.description = body.description;
  if (body.columns !== undefined) report.columns = body.columns;
  if (body.filters !== undefined) report.filters = body.filters;
  if (body.groupBy !== undefined) report.groupBy = body.groupBy;
  if (body.datePreset !== undefined) report.datePreset = body.datePreset;
  if (body.customStartDate !== undefined) {
    report.customStartDate = body.customStartDate ? new Date(body.customStartDate) : null;
  }
  if (body.customEndDate !== undefined) {
    report.customEndDate = body.customEndDate ? new Date(body.customEndDate) : null;
  }
  if (body.schedule !== undefined)
    report.schedule = { ...report.schedule.toObject(), ...body.schedule };

  await report.save();
  await audit(req, 'report.saved_update', 'SavedReport', String(report._id), before, {
    name: report.name,
    groupBy: report.groupBy,
  });

  return report;
}

export async function deleteSavedReport(req, id) {
  const report = await SavedReport.findById(id);
  if (!report) throw new NotFoundError('Saved report not found');
  assertSavedReportAccess(req, report);

  await SavedReport.deleteOne({ _id: report._id });
  await audit(req, 'report.saved_delete', 'SavedReport', String(report._id), { name: report.name });
  return { deletedId: String(report._id) };
}

export async function runSavedReportById(req, id, queryOverride = {}) {
  const report = await SavedReport.findById(id).lean();
  if (!report) throw new NotFoundError('Saved report not found');
  assertSavedReportAccess(req, report);

  return runCustomReport(req, {
    baseReport: report.baseReport,
    branchId: queryOverride.branchId || (report.branch ? String(report.branch) : 'all'),
    columns: report.columns,
    filters: report.filters,
    groupBy: report.groupBy,
    datePreset: report.datePreset,
    from:
      queryOverride.from || (report.customStartDate ? isoDate(report.customStartDate) : undefined),
    to: queryOverride.to || (report.customEndDate ? isoDate(report.customEndDate) : undefined),
    page: queryOverride.page || 1,
    limit: queryOverride.limit || 25,
    includeAllRows: queryOverride.includeAllRows,
  });
}
