import { format as formatDateFns } from 'date-fns';

export function formatMoney(minorUnits, currency = 'USD', locale = 'en-US') {
  const safeMinor = Number.isFinite(minorUnits) ? minorUnits : 0;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safeMinor / 100);
}

export function formatDateInBranchTz(dateInput, timeZone = 'UTC', options = {}) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '—';

  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...options,
  }).format(date);
}

export function formatDate(dateInput, pattern = 'MMM d, yyyy') {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '—';
  return formatDateFns(date, pattern);
}

export function formatNumber(value, locale = 'en-US') {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat(locale).format(safe);
}

export function formatPercent(value, decimals = 1, isRatio = true) {
  const safe = Number.isFinite(value) ? value : 0;
  const pct = isRatio ? safe * 100 : safe;
  return `${pct.toFixed(decimals)}%`;
}
