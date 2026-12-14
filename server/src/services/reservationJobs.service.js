import mongoose from 'mongoose';
import { Booking, Branch, InventoryHold, RoomAllocation } from '../models/index.js';
import { calculateCancellationFeeMinor } from './reservation.service.js';
import {
  sendNoShowNotificationEmail,
  sendPreArrivalReminderEmail,
} from './reservationEmail.service.js';
import { getEffectiveSettings } from './settings.service.js';
import { getCalendarPartsInTz, getNightDates } from '../utils/dates.js';
import { DOMAIN_EVENTS, emitDomainEvent } from '../events/domainEvents.js';
import { audit } from '../utils/audit.js';
import { logger } from '../utils/logger.js';

function computeBranchArrivalCutoffUtc(
  checkInDate,
  checkInTimeStr = '14:00',
  cutoffHours = 6,
  timeZone = 'UTC'
) {
  const { year, month, day } = getCalendarPartsInTz(checkInDate, timeZone);
  const [hh, mm] = String(checkInTimeStr || '14:00')
    .split(':')
    .map((x) => Number.parseInt(x, 10) || 0);
  const naiveUtc = new Date(Date.UTC(year, month - 1, day, hh, mm, 0));
  const tzParts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(naiveUtc);
  const map = Object.fromEntries(tzParts.map((p) => [p.type, p.value]));
  const renderedAsUtc = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    Number(map.hour) % 24,
    Number(map.minute),
    0
  );
  const offsetMs = renderedAsUtc - naiveUtc.getTime();
  const checkInInstantMs = naiveUtc.getTime() - offsetMs;
  return new Date(checkInInstantMs + cutoffHours * 3_600_000);
}

export async function releaseExpiredHolds({ now = new Date() } = {}) {
  const expiredBookings = await Booking.find({
    status: 'Pending',
    isDeleted: false,
    holdExpiresAt: { $ne: null, $lte: now },
  })
    .select('_id reference branch lines checkIn checkOut status')
    .lean();

  let releasedCount = 0;

  for (const b of expiredBookings) {
    const branch = await Branch.findById(b.branch).select('timezone').lean();
    const nightDates = getNightDates(b.checkIn, b.checkOut, branch?.timezone || 'UTC');

    const session = await mongoose.startSession();
    try {
      let didRelease = false;
      await session.withTransaction(async () => {
        const booking = await Booking.findOne({
          _id: b._id,
          status: 'Pending',
          holdExpiresAt: { $lte: now },
        }).session(session);
        if (!booking) return;

        const qtyByType = new Map();
        for (const line of booking.lines) {
          const key = String(line.roomType);
          qtyByType.set(key, (qtyByType.get(key) || 0) + (line.quantity || 1));
        }

        for (const [rtId, qty] of qtyByType.entries()) {
          await RoomAllocation.updateMany(
            {
              branch: booking.branch,
              roomType: rtId,
              date: { $in: nightDates },
              held: { $gte: qty },
            },
            { $inc: { held: -qty } },
            { session }
          );
        }

        booking.status = 'Cancelled';
        booking.cancelledAt = now;
        booking.holdExpiresAt = null;
        booking.cancellationReason = 'Inventory hold expired';
        booking.statusHistory.push({
          fromStatus: 'Pending',
          toStatus: 'Cancelled',
          changedBy: null,
          reason: 'Inventory hold expired automatically',
          changedAt: now,
        });
        await booking.save({ session });

        await InventoryHold.updateMany(
          { booking: booking._id, status: 'Active' },
          { $set: { status: 'Expired' } },
          { session }
        );
        didRelease = true;
      });

      if (didRelease) {
        releasedCount += 1;
        await audit(
          null,
          'booking.hold_expired',
          'Booking',
          { status: 'Pending' },
          { status: 'Cancelled', reference: b.reference },
          String(b._id)
        );
      }
    } catch (err) {
      logger.warn('Failed to release expired hold', {
        bookingId: String(b._id),
        error: err.message,
      });
    } finally {
      await session.endSession();
    }
  }

  const standaloneHolds = await InventoryHold.find({
    booking: null,
    status: 'Active',
    expiresAt: { $lte: now },
  }).lean();

  for (const h of standaloneHolds) {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const holdDoc = await InventoryHold.findOneAndUpdate(
          { _id: h._id, status: 'Active', booking: null, expiresAt: { $lte: now } },
          { $set: { status: 'Expired' } },
          { session, new: true }
        );
        if (!holdDoc) return;

        await RoomAllocation.updateMany(
          {
            branch: holdDoc.branch,
            roomType: holdDoc.roomType,
            date: { $in: holdDoc.dates || [] },
            held: { $gte: holdDoc.quantity },
          },
          { $inc: { held: -holdDoc.quantity } },
          { session }
        );
        releasedCount += 1;
      });
    } catch (err) {
      logger.warn('Failed to release standalone expired hold', {
        holdId: String(h._id),
        error: err.message,
      });
    } finally {
      await session.endSession();
    }
  }

  return { releasedCount };
}

export async function processNoShows({ now = new Date(), branchId = null } = {}) {
  const branchFilter = { isDeleted: false, isActive: true };
  if (branchId) branchFilter._id = branchId;
  const branches = await Branch.find(branchFilter).lean();
  let markedCount = 0;
  const bookingIds = [];

  for (const branch of branches) {
    const tz = branch.timezone || 'UTC';
    const settingsRes = await getEffectiveSettings(branch._id);
    const cutoffHours = settingsRes.resolved?.['booking.noShowCutoffHours'] ?? 6;

    const candidates = await Booking.find({
      branch: branch._id,
      status: 'Confirmed',
      isDeleted: false,
      checkIn: { $lte: now },
    })
      .populate('guest', 'firstName lastName email')
      .populate('lines.roomType', 'name code');

    for (const candidate of candidates) {
      const cutoffInstant = computeBranchArrivalCutoffUtc(
        candidate.checkIn,
        branch.checkInTime || '14:00',
        cutoffHours,
        tz
      );
      if (now.getTime() < cutoffInstant.getTime()) continue;

      const nightDates = getNightDates(candidate.checkIn, candidate.checkOut, tz);
      const feeMinor = calculateCancellationFeeMinor(candidate, now);

      const session = await mongoose.startSession();
      let marked = false;
      try {
        await session.withTransaction(async () => {
          const b = await Booking.findOne({ _id: candidate._id, status: 'Confirmed' }).session(
            session
          );
          if (!b) return;

          const qtyByType = new Map();
          for (const line of b.lines) {
            const key = String(line.roomType);
            qtyByType.set(key, (qtyByType.get(key) || 0) + (line.quantity || 1));
            line.assignedRooms = [];
          }

          for (const [rtId, qty] of qtyByType.entries()) {
            await RoomAllocation.updateMany(
              {
                branch: b.branch,
                roomType: rtId,
                date: { $in: nightDates },
                booked: { $gte: qty },
              },
              { $inc: { booked: -qty } },
              { session }
            );
          }

          b.status = 'No-show';
          b.noShowAt = now;
          b.cancellationFeeMinor = feeMinor;
          b.statusHistory.push({
            fromStatus: 'Confirmed',
            toStatus: 'No-show',
            changedBy: null,
            reason: 'Arrival cut-off elapsed without check-in',
            changedAt: now,
          });
          await b.save({ session });
          marked = true;
        });
      } finally {
        await session.endSession();
      }

      if (marked) {
        markedCount += 1;
        bookingIds.push(candidate._id);
        candidate.cancellationFeeMinor = feeMinor;
        await audit(
          null,
          'booking.no_show',
          'Booking',
          { status: 'Confirmed' },
          { status: 'No-show', cancellationFeeMinor: feeMinor, reference: candidate.reference },
          String(candidate._id)
        );
        await sendNoShowNotificationEmail(candidate, branch);
      }
    }
  }

  return { markedCount, bookingIds };
}

export async function sendPreArrivalReminders({ now = new Date() } = {}) {
  const windowStart = new Date(now.getTime() + 24 * 3_600_000);
  const windowEnd = new Date(now.getTime() + 52 * 3_600_000);

  const dueBookings = await Booking.find({
    status: 'Confirmed',
    isDeleted: false,
    preArrivalReminderSentAt: null,
    checkIn: { $gte: windowStart, $lte: windowEnd },
  })
    .populate('branch', 'name timezone checkInTime')
    .populate('guest', 'firstName lastName email')
    .populate('lines.roomType', 'name code');

  let sentCount = 0;

  for (const booking of dueBookings) {
    const claimed = await Booking.findOneAndUpdate(
      { _id: booking._id, preArrivalReminderSentAt: null },
      { $set: { preArrivalReminderSentAt: now } },
      { new: true }
    );
    if (!claimed) continue;

    await sendPreArrivalReminderEmail(booking, booking.branch);
    await emitDomainEvent(DOMAIN_EVENTS.BOOKING_REMINDER_DUE, {
      branchId: String(booking.branch?._id || booking.branch),
      bookingId: String(booking._id),
      guestId: String(booking.guest?._id || booking.guest),
      reference: booking.reference,
    });
    sentCount += 1;
  }

  return { sentCount };
}
