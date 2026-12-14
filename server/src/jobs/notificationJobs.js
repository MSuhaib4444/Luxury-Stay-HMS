import { Booking, Branch } from '../models/index.js';
import { DOMAIN_EVENTS, emitDomainEvent } from '../events/domainEvents.js';
import { toBranchCalendarDay } from '../utils/dates.js';
import { registerJob } from './index.js';

export async function processDailyOperationalReminders({ now = new Date(), branchId = null } = {}) {
  const branchFilter = { isDeleted: false, isActive: true, ...(branchId ? { _id: branchId } : {}) };
  const branches = await Branch.find(branchFilter)
    .select('_id name timezone checkInTime checkOutTime')
    .lean();

  let arrivalsNotified = 0;
  let checkoutsNotified = 0;

  for (const branch of branches) {
    const tz = branch.timezone || 'UTC';
    const dayStart = toBranchCalendarDay(now, tz);
    const dayEnd = new Date(dayStart.getTime() + 86_400_000);
    const dateKey = dayStart.toISOString().slice(0, 10);

    const [dueArrivals, dueCheckouts] = await Promise.all([
      Booking.find({
        branch: branch._id,
        status: 'Confirmed',
        isDeleted: false,
        checkIn: { $gte: dayStart, $lt: dayEnd },
      })
        .populate('guest', 'firstName lastName')
        .lean(),
      Booking.find({
        branch: branch._id,
        status: 'Checked-in',
        isDeleted: false,
        checkOut: { $gte: dayStart, $lt: dayEnd },
      })
        .populate('guest', 'firstName lastName')
        .lean(),
    ]);

    for (const b of dueArrivals) {
      await emitDomainEvent(DOMAIN_EVENTS.ARRIVAL_DUE, {
        branchId: String(branch._id),
        bookingId: String(b._id),
        reference: b.reference,
        guestName: b.guest ? `${b.guest.firstName} ${b.guest.lastName}`.trim() : 'Guest',
        dateKey,
      });
      arrivalsNotified += 1;
    }

    for (const b of dueCheckouts) {
      await emitDomainEvent(DOMAIN_EVENTS.CHECKOUT_REMINDER_DUE, {
        branchId: String(branch._id),
        bookingId: String(b._id),
        guestId: String(b.guest?._id || b.guest),
        reference: b.reference,
        guestName: b.guest ? `${b.guest.firstName} ${b.guest.lastName}`.trim() : 'Guest',
        checkOutTime: branch.checkOutTime || '12:00',
        dateKey,
      });
      checkoutsNotified += 1;
    }
  }

  return { arrivalsNotified, checkoutsNotified };
}

registerJob('notifications.daily_reminders', '0 8 * * *', async () => {
  await processDailyOperationalReminders();
});
