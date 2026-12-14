import { sendMail } from './mail.service.js';
import { buildReservationIcs } from '../utils/ics.js';
import {
  renderBookingCancellationEmail,
  renderBookingConfirmationEmail,
  renderBookingModificationEmail,
  renderNoShowEmail,
  renderPreArrivalReminderEmail,
} from '../utils/emailTemplates.js';
import { formatMoney } from '../utils/money.js';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

function formatBranchDate(date, timeZone = 'UTC') {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(date));
}

function summarizeLines(booking) {
  return (booking.lines || [])
    .map((l) => `${l.quantity}× ${l.roomType?.name || 'Suite'}`)
    .join(', ');
}

function summarizeExtras(booking) {
  if (!Array.isArray(booking.extras) || booking.extras.length === 0) return '';
  return booking.extras.map((e) => `${e.name} (×${e.quantity})`).join(', ');
}

function resolveRecipient(booking) {
  return booking.contact?.email || booking.guest?.email || '';
}

function resolveFirstName(booking) {
  return booking.contact?.firstName || booking.guest?.firstName || 'Guest';
}

function formatAddress(branch) {
  const a = branch?.address;
  if (!a) return branch?.name || 'LuxuryStay Hospitality';
  return [a.line1, a.city, a.country].filter(Boolean).join(', ');
}

export async function sendBookingConfirmationEmail(booking, branch) {
  const to = resolveRecipient(booking);
  if (!to) return null;

  const tz = branch?.timezone || 'UTC';
  const currency = booking.priceSnapshot?.currency || branch?.currency || 'USD';
  const guestName =
    `${resolveFirstName(booking)} ${booking.contact?.lastName || booking.guest?.lastName || ''}`.trim();

  const icsContent = buildReservationIcs({
    reference: booking.reference,
    branchName: branch?.name || 'LuxuryStay Hospitality',
    branchAddress: formatAddress(branch),
    checkIn: booking.checkIn,
    checkOut: booking.checkOut,
    checkInTime: branch?.checkInTime || '14:00',
    checkOutTime: branch?.checkOutTime || '12:00',
    guestName,
    status: 'CONFIRMED',
    sequence: 0,
  });

  const depositMinor = booking.priceSnapshot?.depositRequiredMinor || 0;
  const depositLabel =
    booking.paidAmountMinor > 0
      ? `${formatMoney(booking.paidAmountMinor, currency)} paid`
      : depositMinor > 0
        ? formatMoney(depositMinor, currency)
        : 'Pay at hotel guarantee';

  try {
    return await sendMail({
      to,
      subject: `Reservation Confirmed — ${booking.reference} (${branch?.name || 'LuxuryStay'})`,
      html: renderBookingConfirmationEmail({
        firstName: resolveFirstName(booking),
        reference: booking.reference,
        branchName: branch?.name || 'LuxuryStay Hospitality',
        checkInLabel: formatBranchDate(booking.checkIn, tz),
        checkOutLabel: formatBranchDate(booking.checkOut, tz),
        nights: booking.nights,
        roomSummary: summarizeLines(booking),
        extrasSummary: summarizeExtras(booking),
        totalFormatted: formatMoney(booking.priceSnapshot?.grandTotalMinor || 0, currency),
        depositFormatted: depositLabel,
        cancellationPolicy:
          booking.priceSnapshot?.snapshot?.cancellationPolicy?.summary ||
          'Standard property cancellation policy applies.',
        portalUrl: `${env.CLIENT_URL}/portal/stays`,
      }),
      attachments: [
        {
          filename: `${booking.reference}.ics`,
          content: icsContent,
          contentType: 'text/calendar; charset=utf-8; method=REQUEST',
        },
      ],
    });
  } catch (err) {
    logger.warn('Failed to send booking confirmation email', {
      reference: booking.reference,
      error: err.message,
    });
    return null;
  }
}

export async function sendBookingModificationEmail(booking, branch, priceDeltaMinor = 0) {
  const to = resolveRecipient(booking);
  if (!to) return null;

  const tz = branch?.timezone || 'UTC';
  const currency = booking.priceSnapshot?.currency || branch?.currency || 'USD';
  const guestName =
    `${resolveFirstName(booking)} ${booking.contact?.lastName || booking.guest?.lastName || ''}`.trim();

  const icsContent = buildReservationIcs({
    reference: booking.reference,
    branchName: branch?.name || 'LuxuryStay Hospitality',
    branchAddress: formatAddress(branch),
    checkIn: booking.checkIn,
    checkOut: booking.checkOut,
    checkInTime: branch?.checkInTime || '14:00',
    checkOutTime: branch?.checkOutTime || '12:00',
    guestName,
    status: 'CONFIRMED',
    sequence: 1,
  });

  const deltaLabel =
    priceDeltaMinor === 0
      ? 'No price change'
      : priceDeltaMinor > 0
        ? `+${formatMoney(priceDeltaMinor, currency)} additional balance`
        : `${formatMoney(Math.abs(priceDeltaMinor), currency)} reduction`;

  try {
    return await sendMail({
      to,
      subject: `Reservation Modified — ${booking.reference}`,
      html: renderBookingModificationEmail({
        firstName: resolveFirstName(booking),
        reference: booking.reference,
        branchName: branch?.name || 'LuxuryStay Hospitality',
        checkInLabel: formatBranchDate(booking.checkIn, tz),
        checkOutLabel: formatBranchDate(booking.checkOut, tz),
        nights: booking.nights,
        roomSummary: summarizeLines(booking),
        extrasSummary: summarizeExtras(booking),
        totalFormatted: formatMoney(booking.priceSnapshot?.grandTotalMinor || 0, currency),
        priceDeltaLabel: deltaLabel,
        portalUrl: `${env.CLIENT_URL}/portal/stays`,
      }),
      attachments: [
        {
          filename: `${booking.reference}.ics`,
          content: icsContent,
          contentType: 'text/calendar; charset=utf-8; method=REQUEST',
        },
      ],
    });
  } catch (err) {
    logger.warn('Failed to send booking modification email', {
      reference: booking.reference,
      error: err.message,
    });
    return null;
  }
}

export async function sendBookingCancellationEmail(booking, branch) {
  const to = resolveRecipient(booking);
  if (!to) return null;

  const currency = booking.priceSnapshot?.currency || branch?.currency || 'USD';
  try {
    return await sendMail({
      to,
      subject: `Reservation Cancelled — ${booking.reference}`,
      html: renderBookingCancellationEmail({
        firstName: resolveFirstName(booking),
        reference: booking.reference,
        branchName: branch?.name || 'LuxuryStay Hospitality',
        feeFormatted: formatMoney(booking.cancellationFeeMinor || 0, currency),
        refundFormatted: formatMoney(booking.refundRequestPendingMinor || 0, currency),
        reason: booking.cancellationReason || '',
      }),
    });
  } catch (err) {
    logger.warn('Failed to send cancellation email', {
      reference: booking.reference,
      error: err.message,
    });
    return null;
  }
}

export async function sendPreArrivalReminderEmail(booking, branch) {
  const to = resolveRecipient(booking);
  if (!to) return null;

  const tz = branch?.timezone || 'UTC';
  try {
    return await sendMail({
      to,
      subject: `Your Upcoming Stay at ${branch?.name || 'LuxuryStay'} — ${booking.reference}`,
      html: renderPreArrivalReminderEmail({
        firstName: resolveFirstName(booking),
        reference: booking.reference,
        branchName: branch?.name || 'LuxuryStay Hospitality',
        checkInLabel: formatBranchDate(booking.checkIn, tz),
        checkInTime: branch?.checkInTime || '14:00',
        roomSummary: summarizeLines(booking),
        portalUrl: `${env.CLIENT_URL}/portal/stays`,
      }),
    });
  } catch (err) {
    logger.warn('Failed to send pre-arrival reminder email', {
      reference: booking.reference,
      error: err.message,
    });
    return null;
  }
}

export async function sendNoShowNotificationEmail(booking, branch) {
  const to = resolveRecipient(booking);
  if (!to) return null;

  const currency = booking.priceSnapshot?.currency || branch?.currency || 'USD';
  try {
    return await sendMail({
      to,
      subject: `No-Show Notice — ${booking.reference}`,
      html: renderNoShowEmail({
        firstName: resolveFirstName(booking),
        reference: booking.reference,
        branchName: branch?.name || 'LuxuryStay Hospitality',
        feeFormatted: formatMoney(booking.cancellationFeeMinor || 0, currency),
      }),
    });
  } catch (err) {
    logger.warn('Failed to send no-show notification email', {
      reference: booking.reference,
      error: err.message,
    });
    return null;
  }
}
