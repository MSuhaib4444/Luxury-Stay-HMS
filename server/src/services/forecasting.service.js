import mongoose from 'mongoose';
import { Booking, PricingSuggestion, Room, RoomAllocation, RoomType } from '../models/index.js';
import { getNightDates, toBranchCalendarDay } from '../utils/dates.js';
import { calcPercent } from '../utils/money.js';
import { resolveAnalyticsBranchScope, detectMetricAnomalies } from './analytics.service.js';
import { getEffectiveSettings } from './settings.service.js';
import { DOMAIN_EVENTS, emitDomainEvent } from '../events/domainEvents.js';
import { audit } from '../utils/audit.js';
import { BadRequestError } from '../utils/errors.js';

const MS_PER_DAY = 86_400_000;
const ACTIVE_STAY_STATUSES = ['Pending', 'Confirmed', 'Checked-in', 'Checked-out'];

const PRIOR_DOW_FACTORS = [0.92, 0.88, 0.9, 0.95, 1.05, 1.18, 1.12];

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function roundTo(v, decimals = 1) {
  const f = 10 ** decimals;
  return Math.round((Number(v) || 0) * f) / f;
}

function dayOfWeekUtc(dateStr) {
  return new Date(`${dateStr}T00:00:00.000Z`).getUTCDay();
}

function monthUtc(dateStr) {
  return new Date(`${dateStr}T00:00:00.000Z`).getUTCMonth();
}

export function fitOccupancyModel(historySeries = []) {
  const n = historySeries.length;
  const activeDays = historySeries.filter((d) => Number(d.occupancyPercent || 0) > 0);
  const distinctMonths = new Set(historySeries.map((d) => monthUtc(d.date)));

  let regime = 'sufficient';
  if (activeDays.length < 7 || n < 14) regime = 'sparse';
  else if (activeDays.length < 28 || n < 28) regime = 'limited';

  const meanOcc =
    n > 0 ? historySeries.reduce((s, d) => s + Number(d.occupancyPercent || 0), 0) / n : 0;

  if (regime === 'sparse') {
    const activeMean =
      activeDays.length > 0
        ? activeDays.reduce((s, d) => s + Number(d.occupancyPercent || 0), 0) / activeDays.length
        : 0;
    const baseLevel = activeDays.length >= 3 ? activeMean * 0.75 + meanOcc * 0.25 : meanOcc;
    return {
      regime,
      isSparseHistory: true,
      baseLevel: clamp(baseLevel, 0, 100),
      slopePerDay: 0,
      dowFactors: [...PRIOR_DOW_FACTORS],
      monthFactors: Array(12).fill(1.0),
      residualStdPp: 12.0,
      fallbackNotice:
        activeDays.length === 0
          ? 'No historical occupancy stays found yet: blending prior hospitality seasonality with on-the-books reservations.'
          : `Sparse occupancy history (${activeDays.length} active day(s)): using weekday/weekend priors blended with on-the-books pace and wider uncertainty bounds.`,
    };
  }

  const cma = historySeries.map((_, idx) => {
    let sum = 0;
    let count = 0;
    for (let offset = -3; offset <= 3; offset += 1) {
      const k = idx + offset;
      if (k >= 0 && k < n) {
        sum += Number(historySeries[k].occupancyPercent || 0);
        count += 1;
      }
    }
    return count > 0 ? sum / count : meanOcc;
  });

  const dowSums = Array(7).fill(0);
  const dowCounts = Array(7).fill(0);
  for (let i = 0; i < n; i += 1) {
    const d = dayOfWeekUtc(historySeries[i].date);
    const localBase = Math.max(2.0, cma[i]);
    const ratio = Number(historySeries[i].occupancyPercent || 0) / localBase;
    dowSums[d] += clamp(ratio, 0.3, 2.2);
    dowCounts[d] += 1;
  }

  let dowRaw = dowSums.map((sum, d) =>
    dowCounts[d] > 0 ? sum / dowCounts[d] : PRIOR_DOW_FACTORS[d]
  );
  const dowMean = dowRaw.reduce((a, b) => a + b, 0) / 7 || 1;
  dowRaw = dowRaw.map((f) => clamp(f / dowMean, 0.45, 1.85));

  const dowAlpha = regime === 'limited' ? Math.min(1, activeDays.length / 28) : 1;
  let dowFactors = dowRaw.map((f, idx) => dowAlpha * f + (1 - dowAlpha) * PRIOR_DOW_FACTORS[idx]);
  const normDowMean = dowFactors.reduce((a, b) => a + b, 0) / 7 || 1;
  dowFactors = dowFactors.map((f) => roundTo(f / normDowMean, 4));

  const monthSums = Array(12).fill(0);
  const monthCounts = Array(12).fill(0);
  const deseasonalizedDow = historySeries.map((pt) => {
    const d = dayOfWeekUtc(pt.date);
    return Number(pt.occupancyPercent || 0) / Math.max(0.1, dowFactors[d]);
  });
  const globalDesMean =
    deseasonalizedDow.reduce((a, b) => a + b, 0) / Math.max(1, deseasonalizedDow.length);

  for (let i = 0; i < n; i += 1) {
    const m = monthUtc(historySeries[i].date);
    monthSums[m] += deseasonalizedDow[i];
    monthCounts[m] += 1;
  }

  let monthFactors = Array(12).fill(1.0);
  if (regime === 'sufficient' && distinctMonths.size >= 2 && globalDesMean > 1) {
    monthFactors = monthSums.map((sum, m) => {
      if (monthCounts[m] < 5) return 1.0;
      const rawRatio = clamp(sum / monthCounts[m] / globalDesMean, 0.65, 1.5);
      const shrink = Math.min(1, monthCounts[m] / 45);
      return roundTo(shrink * rawRatio + (1 - shrink) * 1.0, 4);
    });
  }

  const deseasonalized = historySeries.map((pt, i) => {
    const m = monthUtc(pt.date);
    return deseasonalizedDow[i] / Math.max(0.2, monthFactors[m]);
  });

  const wLen = Math.min(14, n);
  let weightSum = 0;
  let weightedSum = 0;
  for (let k = 0; k < wLen; k += 1) {
    const weight = k + 1;
    weightedSum += weight * deseasonalized[n - wLen + k];
    weightSum += weight;
  }
  const baseLevel = clamp(weightedSum / Math.max(1, weightSum), 0, 100);

  let slopePerDay = 0;
  if (n >= 14) {
    const recentWma = deseasonalized.slice(n - 7).reduce((s, v, idx) => s + v * (idx + 1), 0) / 28;
    const prevWma =
      deseasonalized.slice(n - 14, n - 7).reduce((s, v, idx) => s + v * (idx + 1), 0) / 28;
    slopePerDay = clamp((recentWma - prevWma) / 7, -0.9, 0.9);
  }

  let sqErr = 0;
  for (let i = 0; i < n; i += 1) {
    const fitted = clamp(
      cma[i] *
        dowFactors[dayOfWeekUtc(historySeries[i].date)] *
        monthFactors[monthUtc(historySeries[i].date)],
      0,
      100
    );
    const diff = Number(historySeries[i].occupancyPercent || 0) - fitted;
    sqErr += diff * diff;
  }
  const residualStdPp = Math.max(4.5, Math.sqrt(sqErr / Math.max(1, n)));

  return {
    regime,
    isSparseHistory: false,
    baseLevel: roundTo(baseLevel, 2),
    slopePerDay: roundTo(slopePerDay, 3),
    dowFactors,
    monthFactors,
    residualStdPp: roundTo(residualStdPp, 2),
    fallbackNotice:
      regime === 'limited'
        ? `Limited occupancy history (${activeDays.length} active days): seasonal weights are partially smoothed toward baseline priors.`
        : '',
  };
}

function predictModelPoint(model, dateStr, stepH) {
  const damp = 0.85;
  const dampedTrendDelta =
    model.slopePerDay !== 0 ? model.slopePerDay * ((1 - damp ** stepH) / (1 - damp)) : 0;
  const deseasonalizedLevel = clamp(model.baseLevel + dampedTrendDelta, 0, 100);
  const sDow = model.dowFactors[dayOfWeekUtc(dateStr)] ?? 1;
  const sMon = model.monthFactors[monthUtc(dateStr)] ?? 1;
  return clamp(deseasonalizedLevel * sDow * sMon, 0, 100);
}

export function computeForecastFromSeries({
  historySeries = [],
  otbSeries = [],
  horizonDays = 30,
  backtestDays = 14,
} = {}) {
  const safeHorizon = [30, 60, 90].includes(Number(horizonDays)) ? Number(horizonDays) : 30;
  const n = historySeries.length;

  const evalDays = n >= 21 ? Math.min(Number(backtestDays) || 14, Math.floor(n / 3)) : 0;
  let maePp = null;
  let rmsePp = null;
  let mapePercent = null;
  let biasPp = null;
  let nonZeroCount = 0;

  if (evalDays >= 5) {
    const trainSlice = historySeries.slice(0, n - evalDays);
    const holdoutSlice = historySeries.slice(n - evalDays);
    const btModel = fitOccupancyModel(trainSlice);

    let absErrSum = 0;
    let sqErrSum = 0;
    let biasSum = 0;
    let pctErrSum = 0;

    for (let h = 0; h < holdoutSlice.length; h += 1) {
      const actual = Number(holdoutSlice[h].occupancyPercent || 0);
      const pred = predictModelPoint(btModel, holdoutSlice[h].date, h + 1);
      const err = pred - actual;
      absErrSum += Math.abs(err);
      sqErrSum += err * err;
      biasSum += err;
      if (actual > 1e-6) {
        pctErrSum += Math.abs(err) / actual;
        nonZeroCount += 1;
      }
    }

    maePp = roundTo(absErrSum / evalDays, 2);
    rmsePp = roundTo(Math.sqrt(sqErrSum / evalDays), 2);
    biasPp = roundTo(biasSum / evalDays, 2);
    mapePercent = nonZeroCount > 0 ? roundTo((pctErrSum / nonZeroCount) * 100, 1) : null;
  }

  const model = fitOccupancyModel(historySeries);
  const sigmaE = Math.max(4.5, rmsePp || model.residualStdPp || 8.0);

  const projections = [];
  for (let i = 0; i < Math.min(safeHorizon, otbSeries.length); i += 1) {
    const stepH = i + 1;
    const futureDay = otbSeries[i];
    const otbOcc = clamp(Number(futureDay.otbOccupancyPercent || 0), 0, 100);
    const modelOcc = predictModelPoint(model, futureDay.date, stepH);

    const lambdaH = Math.exp(-stepH / 21);
    let blended =
      model.isSparseHistory && otbOcc > 0 && model.baseLevel === 0
        ? otbOcc +
          (1 - otbOcc / 100) * (12 * PRIOR_DOW_FACTORS[dayOfWeekUtc(futureDay.date)]) * lambdaH
        : Math.max(otbOcc, lambdaH * Math.max(otbOcc, modelOcc) + (1 - lambdaH) * modelOcc);

    const expectedOtbAtHorizon = modelOcc * Math.exp(-stepH / 21);
    if (otbOcc > expectedOtbAtHorizon && !model.isSparseHistory) {
      blended += Math.min(18, (otbOcc - expectedOtbAtHorizon) * 0.45);
    }

    const predictedOccupancyPercent = roundTo(clamp(Math.max(otbOcc, blended), 0, 100), 1);
    const halfWidth = 1.2816 * sigmaE * Math.sqrt(1 + stepH / 30);
    const lowerBoundPercent = roundTo(
      clamp(Math.max(otbOcc, predictedOccupancyPercent - halfWidth), 0, predictedOccupancyPercent),
      1
    );
    const upperBoundPercent = roundTo(
      clamp(predictedOccupancyPercent + halfWidth, predictedOccupancyPercent, 100),
      1
    );

    projections.push({
      date: futureDay.date,
      stepDay: stepH,
      sellableRooms: futureDay.sellableRooms || 0,
      otbOccupiedRooms: futureDay.otbOccupiedRooms || 0,
      otbOccupancyPercent: roundTo(otbOcc, 1),
      modelBaselinePercent: roundTo(modelOcc, 1),
      predictedOccupancyPercent,
      lowerBoundPercent,
      upperBoundPercent,
    });
  }

  return {
    horizonDays: safeHorizon,
    model: {
      method: 'Seasonal Decomposition (DoW + Month) + Weighted Moving Average + OTB Pace',
      regime: model.regime,
      isSparseHistory: model.isSparseHistory,
      fallbackNotice: model.fallbackNotice,
      baseLevelPercent: model.baseLevel,
      trendSlopePerDay: model.slopePerDay,
      dayOfWeekFactors: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((label, idx) => ({
        day: label,
        factor: roundTo(model.dowFactors[idx], 3),
      })),
      monthFactors: model.monthFactors.map((factor, idx) => ({ monthIndex: idx + 1, factor })),
    },
    accuracy: {
      backtestWindowDays: evalDays,
      evaluatedNonZeroDays: nonZeroCount,
      maePp,
      rmsePp,
      mapePercent,
      biasPp,
      confidenceLevel: '80% Prediction Interval',
      ratingLabel:
        mapePercent == null
          ? 'Calibrating (Sparse History)'
          : mapePercent <= 10
            ? 'High Precision'
            : mapePercent <= 20
              ? 'Moderate Precision'
              : 'Wide Variance',
    },
    history: historySeries,
    projections,
  };
}

async function buildBranchDailySeries(
  branch,
  { historyDays = 180, horizonDays = 90, now = new Date() }
) {
  const tz = branch.timezone || 'UTC';
  const today = toBranchCalendarDay(now, tz);
  const histStart = new Date(today.getTime() - historyDays * MS_PER_DAY);
  const futureEndExclusive = new Date(today.getTime() + horizonDays * MS_PER_DAY);

  const histDates = getNightDates(histStart, today, tz);
  const futureDates = getNightDates(today, futureEndExclusive, tz);

  const [rooms, allocations, bookings] = await Promise.all([
    Room.find({ branch: branch._id, isActive: true, isArchived: { $ne: true } })
      .select('status roomType')
      .lean(),
    RoomAllocation.find({
      branch: branch._id,
      date: { $gte: histStart, $lt: futureEndExclusive },
    }).lean(),
    Booking.find({
      branch: branch._id,
      isDeleted: false,
      status: { $in: ACTIVE_STAY_STATUSES },
      checkIn: { $lt: futureEndExclusive },
      checkOut: { $gt: histStart },
    })
      .select('checkIn checkOut status lines')
      .lean(),
  ]);

  const defaultSellable = rooms.filter(
    (r) => r.status !== 'Out of Order' && r.status !== 'Maintenance'
  ).length;

  const allocByDate = new Map();
  for (const a of allocations) {
    const dk = a.date.toISOString().slice(0, 10);
    const cur = allocByDate.get(dk) || { sellable: 0, ooo: 0, otb: 0 };
    cur.sellable += a.totalSellable || 0;
    cur.ooo += a.outOfOrder || 0;
    cur.otb += (a.booked || 0) + (a.held || 0);
    allocByDate.set(dk, cur);
  }

  const bookingCountByDate = new Map();
  for (const b of bookings) {
    if (b.status === 'Pending') continue; // historical confirmed/in-house/out only unless future OTB
    const roomsQty = (b.lines || []).reduce((s, l) => s + (l.quantity || 1), 0);
    const ci = toBranchCalendarDay(b.checkIn, tz);
    const co = toBranchCalendarDay(b.checkOut, tz);
    for (let t = ci.getTime(); t < co.getTime(); t += MS_PER_DAY) {
      if (t < histStart.getTime() || t >= futureEndExclusive.getTime()) continue;
      const dk = new Date(t).toISOString().slice(0, 10);
      bookingCountByDate.set(dk, (bookingCountByDate.get(dk) || 0) + roomsQty);
    }
  }

  const historySeries = histDates.map((d) => {
    const dk = d.toISOString().slice(0, 10);
    const alloc = allocByDate.get(dk);
    const sellableRooms =
      alloc && alloc.sellable > 0 ? Math.max(0, alloc.sellable - alloc.ooo) : defaultSellable;
    const occupiedRooms = bookingCountByDate.get(dk) || 0;
    const occupancyPercent =
      sellableRooms > 0 ? roundTo(clamp((occupiedRooms / sellableRooms) * 100, 0, 100), 1) : 0;
    return { date: dk, sellableRooms, occupiedRooms, occupancyPercent };
  });

  const otbSeries = futureDates.map((d) => {
    const dk = d.toISOString().slice(0, 10);
    const alloc = allocByDate.get(dk);
    const sellableRooms =
      alloc && alloc.sellable > 0 ? Math.max(0, alloc.sellable - alloc.ooo) : defaultSellable;
    const bookingOtb = bookingCountByDate.get(dk) || 0;
    const otbOccupiedRooms = alloc ? Math.max(bookingOtb, alloc.otb) : bookingOtb;
    const otbOccupancyPercent =
      sellableRooms > 0 ? roundTo(clamp((otbOccupiedRooms / sellableRooms) * 100, 0, 100), 1) : 0;
    return { date: dk, sellableRooms, otbOccupiedRooms, otbOccupancyPercent };
  });

  return { historySeries, otbSeries };
}

export async function buildForecastPricingSignals({
  branch,
  forecastResult,
  persist = false,
  highThresholdPercent = 80,
  lowThresholdPercent = 40,
}) {
  const [roomTypes, existingPending, settingsRes] = await Promise.all([
    RoomType.find({ branch: branch._id, isActive: true, isArchived: { $ne: true } })
      .sort({ baseRateMinor: 1 })
      .lean(),
    PricingSuggestion.find({ branch: branch._id, status: 'Pending' })
      .populate('roomType', 'name code baseRateMinor')
      .sort({ startDate: 1 })
      .lean(),
    getEffectiveSettings(branch._id),
  ]);

  const roundingRule = settingsRes.resolved?.['finance.roundingRule'] || 'HalfUp';
  const targetDays = forecastResult.projections.slice(0, 30);

  const runs = [];
  let curRun = null;

  for (let i = 0; i < targetDays.length; i += 1) {
    const p = targetDays[i];
    let signal = 0;
    if (p.predictedOccupancyPercent >= 92) signal = 15;
    else if (p.predictedOccupancyPercent >= highThresholdPercent) signal = 10;
    else if (i < 14 && p.predictedOccupancyPercent <= lowThresholdPercent && p.sellableRooms > 0) {
      signal = -10;
    }

    if (signal !== 0 && curRun && curRun.signal === signal) {
      curRun.endDate = p.date;
      curRun.peakOcc = Math.max(curRun.peakOcc, p.predictedOccupancyPercent);
      curRun.minOcc = Math.min(curRun.minOcc, p.predictedOccupancyPercent);
      curRun.days += 1;
    } else {
      if (curRun) runs.push(curRun);
      curRun =
        signal !== 0
          ? {
              signal,
              startDate: p.date,
              endDate: p.date,
              peakOcc: p.predictedOccupancyPercent,
              minOcc: p.predictedOccupancyPercent,
              days: 1,
            }
          : null;
    }
  }
  if (curRun) runs.push(curRun);

  const generatedSuggestions = [];
  const candidateSignals = [];
  const primaryRoomType = roomTypes[0] || null;

  const mapeNote =
    forecastResult.accuracy.mapePercent != null
      ? `backtest MAPE ${forecastResult.accuracy.mapePercent}%`
      : forecastResult.model.regime;

  for (const run of runs) {
    const startObj = new Date(`${run.startDate}T00:00:00.000Z`);
    const endObj = new Date(`${run.endDate}T00:00:00.000Z`);
    const occMetric = run.signal > 0 ? run.peakOcc : run.minOcc;
    const rationale =
      run.signal > 0
        ? `Forecast occupancy reaches ${occMetric}% across ${run.startDate} to ${run.endDate} (${mapeNote}; exceeds ${highThresholdPercent}% threshold) — recommend +${run.signal}% yield adjustment.`
        : `Near-term forecast softens to ${occMetric}% across ${run.startDate} to ${run.endDate} (${mapeNote}; below ${lowThresholdPercent}% threshold) — recommend ${run.signal}% promotional offer.`;

    for (const rt of roomTypes) {
      const existingMatch = existingPending.find(
        (e) =>
          String(e.roomType?._id || e.roomType) === String(rt._id) &&
          new Date(e.startDate) <= endObj &&
          new Date(e.endDate) >= startObj
      );

      const suggestedRateMinor = Math.max(
        0,
        rt.baseRateMinor + calcPercent(rt.baseRateMinor, run.signal, roundingRule)
      );

      candidateSignals.push({
        suggestionId: existingMatch?._id ? String(existingMatch._id) : null,
        status: existingMatch?.status || 'ForecastSignal',
        roomTypeId: String(rt._id),
        roomTypeName: rt.name,
        roomTypeCode: rt.code,
        startDate: run.startDate,
        endDate: run.endDate,
        forecastOccupancyPercent: occMetric,
        suggestedAdjustmentPercent: run.signal,
        currentRateMinor: rt.baseRateMinor,
        suggestedRateMinor,
        rationale,
      });

      if (persist && !existingMatch && primaryRoomType) {
        const doc = await PricingSuggestion.create({
          branch: branch._id,
          roomType: rt._id,
          startDate: startObj,
          endDate: endObj,
          occupancyPercent: occMetric,
          pickupRooms7d: 0,
          currentRateMinor: rt.baseRateMinor,
          suggestedAdjustmentPercent: run.signal,
          suggestedRateMinor,
          rationale,
          status: 'Pending',
        });
        generatedSuggestions.push(doc);

        if (run.signal > 0) {
          await emitDomainEvent(DOMAIN_EVENTS.OCCUPANCY_THRESHOLD_REACHED, {
            branchId: String(branch._id),
            roomTypeId: String(rt._id),
            roomTypeName: rt.name,
            occupancyPercent: occMetric,
            startDate: run.startDate,
          });
        }
      }
    }
  }

  return {
    pendingSuggestions: existingPending,
    candidateSignals: candidateSignals.slice(0, 12),
    newlyCreatedCount: generatedSuggestions.length,
    thresholds: { highThresholdPercent, lowThresholdPercent },
  };
}

export async function getOccupancyForecast(req, query = {}) {
  const scope = await resolveAnalyticsBranchScope(req, query.branchId);
  const branch = scope.primaryBranch;
  if (!branch) throw new BadRequestError('Active branch required for occupancy forecasting');

  const horizonDays = [30, 60, 90].includes(Number(query.horizonDays))
    ? Number(query.horizonDays)
    : 30;
  const historyDays = Math.min(365, Math.max(30, Number(query.historyDays || 180)));

  const { historySeries, otbSeries } = await buildBranchDailySeries(branch, {
    historyDays,
    horizonDays,
  });

  const forecastResult = computeForecastFromSeries({
    historySeries,
    otbSeries,
    horizonDays,
    backtestDays: Math.min(28, Number(query.backtestDays || 14)),
  });

  const pricing = await buildForecastPricingSignals({
    branch,
    forecastResult,
    persist: false,
    highThresholdPercent: Number(query.highThreshold || 80),
    lowThresholdPercent: Number(query.lowThreshold || 40),
  });

  const tz = branch.timezone || 'UTC';
  const today = toBranchCalendarDay(new Date(), tz);
  const recentCancelWindow = new Date(today.getTime() - 30 * MS_PER_DAY);
  const cancelledCounts = await Booking.aggregate([
    {
      $match: {
        branch: new mongoose.Types.ObjectId(String(branch._id)),
        status: 'Cancelled',
        cancelledAt: { $gte: recentCancelWindow, $lte: new Date() },
      },
    },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$cancelledAt', timezone: tz } },
        count: { $sum: 1 },
      },
    },
  ]);
  const cancelMap = new Map(cancelledCounts.map((c) => [c._id, c.count]));
  const anomalySeries = historySeries.slice(-30).map((h) => ({
    date: h.date,
    cancellations: cancelMap.get(h.date) || 0,
    totalRevenueMinor: Math.round(h.occupiedRooms * 25000),
  }));
  const anomalies = detectMetricAnomalies({
    dailySeries: anomalySeries,
    metricLabel: branch.name,
  }).filter((a) => a.metric === 'cancellations');

  return {
    branch: {
      _id: branch._id,
      name: branch.name,
      code: branch.code,
      currency: branch.currency || 'USD',
      timezone: tz,
    },
    ...forecastResult,
    history: forecastResult.history.slice(-60), // Send trailing 60 days for readable dual-series chart
    pricing,
    anomalies,
  };
}

export async function generateForecastDrivenPricing(req, body = {}) {
  const scope = await resolveAnalyticsBranchScope(req, body.branchId);
  const branch = scope.primaryBranch;
  if (!branch) throw new BadRequestError('Branch is required');

  const { historySeries, otbSeries } = await buildBranchDailySeries(branch, {
    historyDays: 180,
    horizonDays: 30,
  });
  const forecastResult = computeForecastFromSeries({
    historySeries,
    otbSeries,
    horizonDays: 30,
    backtestDays: 14,
  });

  const pricing = await buildForecastPricingSignals({
    branch,
    forecastResult,
    persist: true,
    highThresholdPercent: Number(body.highThreshold || 80),
    lowThresholdPercent: Number(body.lowThreshold || 40),
  });

  await audit(
    req,
    'forecast.generate_pricing_suggestions',
    'PricingSuggestion',
    String(branch._id),
    {
      newlyCreatedCount: pricing.newlyCreatedCount,
      mapePercent: forecastResult.accuracy.mapePercent,
    }
  );

  return {
    branchId: branch._id,
    generatedCount: pricing.newlyCreatedCount,
    ...pricing,
  };
}
