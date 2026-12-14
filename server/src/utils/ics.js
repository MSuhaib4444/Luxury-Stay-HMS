function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatIcsUtc(date) {
  const d = date instanceof Date ? date : new Date(date);
  return (
    `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}` +
    `T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`
  );
}

function escapeIcsText(val) {
  return String(val || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function combineDateAndTime(dateInput, timeStr = '14:00') {
  const d = new Date(dateInput);
  const [hh, mm] = String(timeStr || '14:00')
    .split(':')
    .map((x) => Number.parseInt(x, 10) || 0);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hh, mm, 0));
}

export function buildReservationIcs({
  reference,
  branchName,
  branchAddress,
  checkIn,
  checkOut,
  checkInTime = '14:00',
  checkOutTime = '12:00',
  guestName,
  summaryText,
  status = 'CONFIRMED',
  sequence = 0,
}) {
  const dtStart = combineDateAndTime(checkIn, checkInTime);
  const dtEnd = combineDateAndTime(checkOut, checkOutTime);
  const dtStamp = formatIcsUtc(new Date());

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//LuxuryStay Hospitality//HMS Reservation Engine//EN',
    'CALSCALE:GREGORIAN',
    status === 'CANCELLED' ? 'METHOD:CANCEL' : 'METHOD:REQUEST',
    'BEGIN:VEVENT',
    `UID:${reference}@luxurystay.example`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${formatIcsUtc(dtStart)}`,
    `DTEND:${formatIcsUtc(dtEnd)}`,
    `SEQUENCE:${sequence}`,
    `STATUS:${status}`,
    `SUMMARY:${escapeIcsText(summaryText || `Stay at ${branchName} (${reference})`)}`,
    `LOCATION:${escapeIcsText(branchAddress || branchName)}`,
    `DESCRIPTION:${escapeIcsText(`Reservation ${reference} for ${guestName || 'Guest'} at ${branchName}. Check-in ${checkInTime}, Check-out ${checkOutTime}.`)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return lines.join('\r\n');
}
