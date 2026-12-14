export const TEST_CARDS = [
  {
    number: '4242 4242 4242 4242',
    brand: 'Visa',
    outcome: 'Succeeds',
    badge: 'success',
    expiry: '12/29',
    cvc: '424',
  },
  {
    number: '5555 5555 5555 4444',
    brand: 'Mastercard',
    outcome: 'Succeeds',
    badge: 'success',
    expiry: '11/28',
    cvc: '555',
  },
  {
    number: '4000 0000 0000 0002',
    brand: 'Visa',
    outcome: 'Declined',
    badge: 'danger',
    expiry: '12/29',
    cvc: '123',
  },
  {
    number: '4000 0000 0000 9995',
    brand: 'Visa',
    outcome: 'Insufficient funds',
    badge: 'warning',
    expiry: '12/29',
    cvc: '123',
  },
  {
    number: '4000 0000 0000 0069',
    brand: 'Visa',
    outcome: 'Expired card',
    badge: 'danger',
    expiry: '12/29',
    cvc: '123',
  },
  {
    number: '4000 0000 0000 3220',
    brand: 'Visa',
    outcome: '3-D Secure (code 123456)',
    badge: 'info',
    expiry: '12/29',
    cvc: '322',
  },
];

export function passesLuhnCheck(rawDigits) {
  const digits = String(rawDigits || '').replace(/\D/g, '');
  if (!/^\d{13,19}$/.test(digits)) return false;
  let sum = 0;
  let doubleDigit = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let d = Number(digits[i]);
    if (doubleDigit) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    doubleDigit = !doubleDigit;
  }
  return sum % 10 === 0;
}

export function detectCardBrand(rawDigits) {
  const digits = String(rawDigits || '').replace(/\D/g, '');
  if (/^4/.test(digits)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
  if (/^3[47]/.test(digits)) return 'Amex';
  if (/^6(?:011|5)/.test(digits)) return 'Discover';
  return 'Card';
}

export function formatCardNumber(rawValue) {
  const digits = String(rawValue || '')
    .replace(/\D/g, '')
    .slice(0, 19);
  const brand = detectCardBrand(digits);
  if (brand === 'Amex') {
    const p1 = digits.slice(0, 4);
    const p2 = digits.slice(4, 10);
    const p3 = digits.slice(10, 15);
    return [p1, p2, p3].filter(Boolean).join(' ');
  }
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function formatExpiryInput(rawValue) {
  const digits = String(rawValue || '')
    .replace(/\D/g, '')
    .slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}
