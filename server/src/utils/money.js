export function toMinorUnits(majorAmount) {
  if (!Number.isFinite(majorAmount)) {
    throw new TypeError('Amount must be a finite number');
  }
  return Math.round(majorAmount * 100);
}

export function toMajorUnits(minorUnits) {
  assertInteger(minorUnits);
  return minorUnits / 100;
}

export function roundMinor(value) {
  if (!Number.isFinite(value)) {
    throw new TypeError('Value must be a finite number');
  }
  return Math.round(value);
}

export function roundByMode(value, mode = 'HalfUp') {
  if (!Number.isFinite(value)) {
    throw new TypeError('Value must be a finite number');
  }
  const clean = Number(value.toFixed(8));
  if (mode === 'Floor') return Math.floor(clean);
  if (mode === 'Ceil') return Math.ceil(clean);
  return clean >= 0 ? Math.floor(clean + 0.5) : -Math.floor(-clean + 0.5);
}

export function calcPercent(minorUnits, percent, mode = 'HalfUp') {
  assertInteger(minorUnits);
  if (!Number.isFinite(percent)) {
    throw new TypeError('Percent must be a finite number');
  }
  return roundByMode((minorUnits * percent) / 100, mode);
}

export function sumMinor(...amounts) {
  return amounts.reduce((acc, n) => {
    assertInteger(n);
    return acc + n;
  }, 0);
}

export function formatMoney(minorUnits, currency = 'USD', locale = 'en-US') {
  assertInteger(minorUnits);
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(minorUnits / 100);
}

function assertInteger(value) {
  if (!Number.isInteger(value)) {
    throw new TypeError(`Money amount must be an integer in minor units, received: ${value}`);
  }
}
