const MS_PER_DAY = 86_400_000;

export function getCalendarPartsInTz(dateInput, timeZone = 'UTC') {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Invalid date: ${dateInput}`);
  }

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));

  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
  };
}

export function toBranchCalendarDay(dateInput, timeZone = 'UTC') {
  const { year, month, day } = getCalendarPartsInTz(dateInput, timeZone);
  return new Date(Date.UTC(year, month - 1, day));
}

export function countNights(checkIn, checkOut, timeZone = 'UTC') {
  const start = toBranchCalendarDay(checkIn, timeZone);
  const end = toBranchCalendarDay(checkOut, timeZone);
  const diff = Math.round((end.getTime() - start.getTime()) / MS_PER_DAY);
  return Math.max(0, diff);
}

export function rangesOverlap(startA, endA, startB, endB) {
  const a1 = new Date(startA).getTime();
  const a2 = new Date(endA).getTime();
  const b1 = new Date(startB).getTime();
  const b2 = new Date(endB).getTime();

  if ([a1, a2, b1, b2].some(Number.isNaN)) {
    throw new RangeError('Invalid date passed to rangesOverlap');
  }

  return a1 < b2 && b1 < a2;
}

export function getNightDates(checkIn, checkOut, timeZone = 'UTC') {
  const nights = countNights(checkIn, checkOut, timeZone);
  const start = toBranchCalendarDay(checkIn, timeZone);
  const result = [];

  for (let i = 0; i < nights; i += 1) {
    result.push(new Date(start.getTime() + i * MS_PER_DAY));
  }
  return result;
}
