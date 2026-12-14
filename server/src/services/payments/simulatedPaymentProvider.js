import { env } from '../../config/env.js';
import { ValidationError } from '../../utils/errors.js';

// Standard test card numbers mapped to deterministic gateway responses for local/staging flows
// TODO: swap behind PaymentProvider once we wire up a real processor
const CARD_OUTCOMES = {
  4242424242424242: { outcome: 'succeeded' },
  5555555555554444: { outcome: 'succeeded' },
  4000000000000002: {
    outcome: 'failed',
    failureCode: 'CARD_DECLINED',
    failureMessage: 'Your card was declined by the issuing bank.',
  },
  4000000000009995: {
    outcome: 'failed',
    failureCode: 'INSUFFICIENT_FUNDS',
    failureMessage: 'Insufficient funds on this card.',
  },
  4000000000000069: {
    outcome: 'failed',
    failureCode: 'EXPIRED_CARD',
    failureMessage: 'This card has expired.',
  },
  4000000000003220: {
    outcome: 'three_ds',
  },
};

export function passesLuhn(digits) {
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

export function detectCardBrand(digits) {
  if (/^4/.test(digits)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
  if (/^3[47]/.test(digits)) return 'Amex';
  if (/^6(?:011|5)/.test(digits)) return 'Discover';
  return 'Card';
}

function normalizeYear(rawYear) {
  const y = Number(rawYear);
  if (!Number.isInteger(y)) return NaN;
  return y < 100 ? 2000 + y : y;
}

function generateAuthCode() {
  return `SIM-${Math.floor(100000 + Math.random() * 900000)}`;
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export const simulatedPaymentProvider = {
  name: 'simulated',

  async createIntent({ amountMinor, currency }) {
    return {
      provider: 'simulated',
      amountMinor,
      currency,
      status: 'RequiresPaymentMethod',
    };
  },

  async confirmIntent({
    cardholderName,
    cardNumber,
    expMonth,
    expYear,
    cvc,
    billingEmail = '',
    threeDSCode = '',
    now = new Date(),
  }) {
    const pan = String(cardNumber || '').replace(/\D/g, '');
    const cvcDigits = String(cvc || '').replace(/\D/g, '');
    const monthNum = Number(expMonth);
    const yearNum = normalizeYear(expYear);

    const validationErrors = [];
    if (!cardholderName || !String(cardholderName).trim()) {
      validationErrors.push({ field: 'cardholderName', message: 'Cardholder name is required' });
    }
    if (!passesLuhn(pan)) {
      validationErrors.push({ field: 'cardNumber', message: 'Enter a valid card number' });
    }
    if (!Number.isInteger(monthNum) || monthNum < 1 || monthNum > 12) {
      validationErrors.push({ field: 'expMonth', message: 'Invalid expiry month' });
    }
    if (!Number.isInteger(yearNum) || yearNum < 2020 || yearNum > 2100) {
      validationErrors.push({ field: 'expYear', message: 'Invalid expiry year' });
    }
    if (!/^\d{3,4}$/.test(cvcDigits)) {
      validationErrors.push({ field: 'cvc', message: 'CVC must be 3 or 4 digits' });
    }

    if (validationErrors.length > 0) {
      throw new ValidationError(validationErrors[0].message, validationErrors);
    }

    const brand = detectCardBrand(pan);
    const last4 = pan.slice(-4);
    const cardSummary = {
      brand,
      last4,
      expMonth: monthNum,
      expYear: yearNum,
      cardholderName: String(cardholderName).trim(),
      billingEmail: String(billingEmail || '')
        .trim()
        .toLowerCase(),
    };

    if (process.env.SEED_FAST_PAYMENTS !== 'true') {
      const configuredLatency = Number(env.PAYMENT_SIM_LATENCY_MS ?? 1500);
      const latencyMs = Math.min(Math.max(configuredLatency, 1000), 2000);
      await sleep(latencyMs);
    }

    const mapped = CARD_OUTCOMES[pan];
    if (mapped?.outcome === 'failed') {
      return {
        outcome: 'failed',
        cardSummary,
        authCode: '',
        threeDSRequired: false,
        failureCode: mapped.failureCode,
        failureMessage: mapped.failureMessage,
      };
    }

    const curYear = now.getUTCFullYear();
    const curMonth = now.getUTCMonth() + 1;
    if (yearNum < curYear || (yearNum === curYear && monthNum < curMonth)) {
      return {
        outcome: 'failed',
        cardSummary,
        authCode: '',
        threeDSRequired: false,
        failureCode: 'EXPIRED_CARD',
        failureMessage: 'This card has expired.',
      };
    }

    if (mapped?.outcome === 'three_ds') {
      const clean3ds = String(threeDSCode || '').trim();
      if (!clean3ds) {
        return {
          outcome: 'requires_action',
          cardSummary,
          authCode: '',
          threeDSRequired: true,
          failureCode: '',
          failureMessage: '3-D Secure verification code required',
        };
      }
      if (clean3ds !== env.PAYMENT_3DS_CODE) {
        return {
          outcome: 'failed',
          cardSummary,
          authCode: '',
          threeDSRequired: true,
          failureCode: 'THREE_DS_FAILED',
          failureMessage: '3-D Secure verification code was incorrect.',
        };
      }
    }

    return {
      outcome: 'succeeded',
      cardSummary,
      authCode: generateAuthCode(),
      threeDSRequired: Boolean(mapped?.outcome === 'three_ds'),
      failureCode: '',
      failureMessage: '',
    };
  },

  async cancelIntent() {
    return { cancelled: true };
  },

  async refundIntent({ amountMinor }) {
    if (process.env.SEED_FAST_PAYMENTS !== 'true') {
      const latencyMs = Math.min(Math.max(Number(env.PAYMENT_SIM_LATENCY_MS ?? 1200), 1000), 2000);
      await sleep(latencyMs);
    }
    return {
      outcome: 'succeeded',
      refundRef: `RFND-${Math.floor(100000 + Math.random() * 900000)}`,
      amountMinor,
    };
  },
};
