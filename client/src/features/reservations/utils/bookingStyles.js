export const BOOKING_STATUSES = [
  'Pending',
  'Confirmed',
  'Checked-in',
  'Checked-out',
  'Cancelled',
  'No-show',
];

export const CALENDAR_BAR_STYLES = {
  Pending: {
    bar: 'bg-warning/20 border-warning text-ink hover:bg-warning/30',
    dot: 'bg-warning',
  },
  Confirmed: {
    bar: 'bg-success/15 border-success text-ink hover:bg-success/25',
    dot: 'bg-success',
  },
  'Checked-in': {
    bar: 'bg-navy border-gold text-ivory hover:bg-ink',
    dot: 'bg-navy',
  },
  'Checked-out': {
    bar: 'bg-sand border-line text-slate hover:bg-sand/80',
    dot: 'bg-muted',
  },
  Cancelled: {
    bar: 'bg-danger/15 border-danger text-danger',
    dot: 'bg-danger',
  },
  'No-show': {
    bar: 'bg-muted/20 border-muted text-slate',
    dot: 'bg-muted',
  },
};

export function shiftIsoDay(iso, deltaDays) {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function diffIsoDays(startIso, endIso) {
  const [y1, m1, d1] = String(startIso).slice(0, 10).split('-').map(Number);
  const [y2, m2, d2] = String(endIso).slice(0, 10).split('-').map(Number);
  const ms = Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1);
  return Math.round(ms / 86_400_000);
}

export function formatIsoShort(iso) {
  if (!iso) return '—';
  const dt = new Date(`${String(iso).slice(0, 10)}T00:00:00.000Z`);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatIsoRange(checkIn, checkOut) {
  return `${formatIsoShort(checkIn)} – ${formatIsoShort(checkOut)}`;
}
