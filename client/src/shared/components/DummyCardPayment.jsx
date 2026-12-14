import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CreditCard,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { cn } from '../utils/cn.js';
import { formatMoney } from '../utils/format.js';
import {
  TEST_CARDS,
  detectCardBrand,
  formatCardNumber,
  formatExpiryInput,
  passesLuhnCheck,
} from '../utils/cardUtils.js';
import { Badge } from './Badges.jsx';
import { Button } from './Button.jsx';
import { Input } from './FormControls.jsx';

function parseExpiry(expiryStr) {
  const match = /^(\d{2})\/(\d{2})$/.exec(String(expiryStr || '').trim());
  if (!match) return null;
  const month = Number(match[1]);
  const year = 2000 + Number(match[2]);
  if (month < 1 || month > 12) return null;
  return { month, year };
}

function isPastExpiry({ month, year }) {
  const now = new Date();
  const curYear = now.getFullYear();
  const curMonth = now.getMonth() + 1;
  return year < curYear || (year === curYear && month < curMonth);
}

function formatRemainingMs(ms) {
  const clamped = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function createIdempotencyKey(prefix = 'sim') {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

export function DummyCardPayment({
  amountMinor,
  currency = 'USD',
  bookingId,
  mode = 'deposit',
  defaultEmail = '',
  defaultName = '',
  holdExpiresAt = null,
  onCreateIntent,
  onConfirmIntent,
  onSuccess,
  onHoldExpired,
  disabled = false,
  submitLabel,
  extraPayload,
  className,
}) {
  const [cardholderName, setCardholderName] = useState(defaultName);
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvc, setCvc] = useState('');
  const [billingEmail, setBillingEmail] = useState(defaultEmail);
  const [threeDSCode, setThreeDSCode] = useState('');

  const [showTestCards, setShowTestCards] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [phase, setPhase] = useState('idle'); // idle | processing | three_ds | succeeded | failed
  const [failureMessage, setFailureMessage] = useState('');
  const [activeIntentId, setActiveIntentId] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!holdExpiresAt) return undefined;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [holdExpiresAt]);

  useEffect(() => {
    if (defaultName && !cardholderName) setCardholderName(defaultName);
  }, [defaultName, cardholderName]);

  useEffect(() => {
    if (defaultEmail && !billingEmail) setBillingEmail(defaultEmail);
  }, [defaultEmail, billingEmail]);

  const holdRemainingMs = holdExpiresAt ? new Date(holdExpiresAt).getTime() - nowMs : null;
  const isHoldExpired = holdRemainingMs !== null && holdRemainingMs <= 0;

  useEffect(() => {
    if (isHoldExpired) {
      onHoldExpired?.();
    }
  }, [isHoldExpired, onHoldExpired]);

  const cardDigits = useMemo(() => cardNumber.replace(/\D/g, ''), [cardNumber]);
  const brand = useMemo(() => detectCardBrand(cardDigits), [cardDigits]);

  const validateFields = () => {
    const errors = {};
    if (!cardholderName.trim()) {
      errors.cardholderName = 'Cardholder name is required';
    }
    if (!passesLuhnCheck(cardDigits)) {
      errors.cardNumber = 'Enter a valid card number';
    }
    const parsedExp = parseExpiry(expiry);
    if (!parsedExp) {
      errors.expiry = 'Enter expiry as MM/YY';
    } else if (isPastExpiry(parsedExp)) {
      errors.expiry = 'Card expiry cannot be in the past';
    }
    const expectedCvcLen = brand === 'Amex' ? 4 : 3;
    if (!/^\d{3,4}$/.test(cvc.trim()) || (brand === 'Amex' && cvc.trim().length !== 4)) {
      errors.cvc = `Enter a ${expectedCvcLen}-digit CVC`;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(billingEmail.trim())) {
      errors.billingEmail = 'Enter a valid billing email address';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const applyTestCard = (preset) => {
    setCardNumber(formatCardNumber(preset.number));
    setExpiry(preset.expiry);
    setCvc(preset.cvc);
    if (!cardholderName.trim()) setCardholderName('Hamza Qureshi');
    if (!billingEmail.trim()) setBillingEmail('guest@luxurystay.example');
    setFieldErrors({});
    setFailureMessage('');
    if (phase === 'failed') setPhase('idle');
  };

  const submitConfirmation = async ({ withThreeDS = false } = {}) => {
    if (disabled || isHoldExpired) return;
    if (!withThreeDS && !validateFields()) return;
    if (withThreeDS && !threeDSCode.trim()) {
      setFieldErrors((prev) => ({ ...prev, threeDSCode: 'Enter the 3-D Secure code' }));
      return;
    }

    const parsedExp = parseExpiry(expiry);
    setFailureMessage('');
    setFieldErrors({});
    setPhase('processing');

    try {
      let intentId = activeIntentId;
      if (!intentId) {
        const intentRes = await onCreateIntent({
          bookingId,
          mode,
          method: 'Card',
          idempotencyKey: createIdempotencyKey('pi'),
          ...(extraPayload || {}),
        });
        intentId = intentRes?.intent?._id;
        setActiveIntentId(intentId);
      }

      const confirmRes = await onConfirmIntent(intentId, {
        method: 'Card',
        idempotencyKey: createIdempotencyKey('cf'),
        cardholderName: cardholderName.trim(),
        cardNumber: cardDigits,
        expMonth: parsedExp.month,
        expYear: parsedExp.year,
        cvc: cvc.trim(),
        billingEmail: billingEmail.trim(),
        ...(withThreeDS ? { threeDSCode: threeDSCode.trim() } : {}),
        ...(extraPayload || {}),
      });

      if (confirmRes?.requiresAction || confirmRes?.intent?.status === 'RequiresAction') {
        setPhase('three_ds');
        return;
      }

      if (confirmRes?.intent?.status === 'Failed') {
        setCvc('');
        setThreeDSCode('');
        setFailureMessage(
          confirmRes.intent.failureMessage || 'Payment could not be authorised. Please try again.'
        );
        setPhase('failed');
        return;
      }

      setReceipt(confirmRes.intent);
      setCvc('');
      setCardNumber('');
      setThreeDSCode('');
      setPhase('succeeded');
      onSuccess?.(confirmRes);
    } catch (err) {
      setCvc('');
      setThreeDSCode('');
      setFailureMessage(
        err?.response?.data?.message || err?.message || 'Unable to process simulated card payment.'
      );
      setPhase('failed');
    }
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    submitConfirmation({ withThreeDS: false });
  };

  const handleThreeDSSubmit = (e) => {
    e.preventDefault();
    submitConfirmation({ withThreeDS: true });
  };

  const handleRetry = () => {
    setCvc('');
    setThreeDSCode('');
    setFailureMessage('');
    setPhase('idle');
  };

  return (
    <div
      data-testid="dummy-card-payment"
      className={cn(
        'rounded-[var(--radius-card)] border border-line bg-white p-5 shadow-[var(--shadow-soft)] sm:p-6',
        className
      )}
    >
      <div className="mb-5 flex flex-col gap-3 border-b border-line pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sand text-ink">
            <Lock className="h-4 w-4 text-gold" strokeWidth={1.5} aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-semibold text-ink">Simulated Card Terminal</p>
            <p className="text-xs font-medium text-slate" data-testid="demo-payment-notice">
              Demo payment - no real money is charged
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {holdRemainingMs !== null && (
            <Badge
              variant={isHoldExpired ? 'danger' : holdRemainingMs < 180_000 ? 'warning' : 'gold'}
              data-testid="payment-hold-countdown"
            >
              <Clock className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span className="tabular-nums">
                {isHoldExpired ? 'Hold expired' : `Hold ${formatRemainingMs(holdRemainingMs)}`}
              </span>
            </Badge>
          )}
          <Badge variant="navy" className="tabular-nums">
            {formatMoney(amountMinor, currency)}
          </Badge>
        </div>
      </div>

      <div className="mb-5 rounded-[var(--radius-control)] border border-line bg-ivory/80">
        <button
          type="button"
          aria-expanded={showTestCards}
          onClick={() => setShowTestCards((prev) => !prev)}
          data-testid="toggle-test-cards"
          className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-[0.12em] text-ink hover:bg-sand/50"
        >
          <span>Test cards</span>
          {showTestCards ? (
            <ChevronUp className="h-4 w-4 text-slate" strokeWidth={1.5} />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate" strokeWidth={1.5} />
          )}
        </button>
        {showTestCards && (
          <div className="grid grid-cols-1 gap-2 border-t border-line p-3 sm:grid-cols-2">
            {TEST_CARDS.map((tc) => (
              <button
                key={tc.number}
                type="button"
                onClick={() => applyTestCard(tc)}
                data-testid={`test-card-${tc.number.replace(/\s+/g, '').slice(-4)}`}
                className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-line bg-white px-3 py-2 text-left text-xs transition-colors hover:border-gold"
              >
                <div>
                  <p className="tabular-nums font-medium text-ink">{tc.number}</p>
                  <p className="text-[11px] text-slate">{tc.brand}</p>
                </div>
                <Badge variant={tc.badge}>{tc.outcome}</Badge>
              </button>
            ))}
          </div>
        )}
      </div>

      {isHoldExpired && phase !== 'succeeded' && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 rounded-[var(--radius-control)] border border-danger/35 bg-danger/10 p-4 text-sm text-danger"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
          <span>
            Your reservation hold has expired. Please return to search to place a new hold before
            paying.
          </span>
        </div>
      )}

      {phase === 'succeeded' && receipt && (
        <div
          data-testid="payment-success-receipt"
          className="rounded-[var(--radius-card)] border border-success/35 bg-success/10 p-5"
        >
          <div className="flex items-center gap-2.5 text-success">
            <CheckCircle2 className="h-5 w-5" strokeWidth={1.5} />
            <h3 className="font-serif text-xl font-medium text-ink">Payment Authorised</h3>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-2 text-sm text-ink sm:grid-cols-2">
            <div>
              <span className="block text-xs text-slate">Amount Charged</span>
              <strong className="tabular-nums font-semibold">
                {formatMoney(receipt.amountMinor, receipt.currency || currency)}
              </strong>
            </div>
            <div>
              <span className="block text-xs text-slate">Authorisation Code</span>
              <strong className="tabular-nums font-semibold">{receipt.authCode}</strong>
            </div>
            <div>
              <span className="block text-xs text-slate">Card</span>
              <strong className="font-semibold">
                {receipt.cardSummary?.brand} •••• {receipt.cardSummary?.last4}
              </strong>
            </div>
            <div>
              <span className="block text-xs text-slate">Payment Reference</span>
              <strong className="tabular-nums font-semibold">{receipt.intentNumber}</strong>
            </div>
          </div>
        </div>
      )}

      {phase === 'processing' && (
        <div
          data-testid="payment-processing"
          role="status"
          aria-live="polite"
          className="flex flex-col items-center justify-center rounded-[var(--radius-card)] border border-gold/40 bg-ivory px-6 py-10 text-center"
        >
          <div className="mb-3 h-10 w-10 animate-spin rounded-full border-2 border-gold/30 border-t-gold" />
          <p className="font-serif text-xl font-medium text-ink">
            Authorising with simulated card issuer…
          </p>
          <p className="mt-1 text-xs text-slate">
            Validating card details and confirming reservation inventory.
          </p>
        </div>
      )}

      {phase === 'three_ds' && (
        <form
          onSubmit={handleThreeDSSubmit}
          noValidate
          data-testid="payment-3ds-step"
          className="space-y-4 rounded-[var(--radius-card)] border border-info/35 bg-ivory p-5"
        >
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-info" strokeWidth={1.5} />
            <div>
              <h3 className="font-serif text-xl font-medium text-ink">3-D Secure Verification</h3>
              <p className="mt-1 text-xs text-slate">
                Your bank requested a one-time security code to verify{' '}
                <strong>
                  {brand} •••• {cardDigits.slice(-4)}
                </strong>
                . Use demo code <strong className="tabular-nums text-ink">123456</strong> to
                approve.
              </p>
            </div>
          </div>

          <Input
            label="Verification Code"
            placeholder="123456"
            inputMode="numeric"
            maxLength={12}
            value={threeDSCode}
            onChange={(e) => setThreeDSCode(e.target.value)}
            error={fieldErrors.threeDSCode}
            data-testid="payment-3ds-code"
          />

          <div className="flex flex-wrap gap-3">
            <Button
              type="submit"
              disabled={disabled || isHoldExpired}
              data-testid="payment-3ds-submit"
            >
              Verify &amp; Complete Payment
            </Button>
            <Button type="button" variant="secondary" onClick={handleRetry}>
              Use Another Card
            </Button>
          </div>
        </form>
      )}

      {phase === 'failed' && (
        <div className="space-y-4">
          <div
            role="alert"
            data-testid="payment-failure-alert"
            className="flex items-start gap-3 rounded-[var(--radius-control)] border border-danger/35 bg-danger/10 p-4 text-sm text-danger"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={1.5} />
            <div>
              <p className="font-semibold text-ink">Payment not completed</p>
              <p className="mt-0.5 text-danger">{failureMessage}</p>
            </div>
          </div>
          <Button type="button" onClick={handleRetry} data-testid="payment-retry-btn">
            Retry Payment
          </Button>
        </div>
      )}

      {phase === 'idle' && (
        <form onSubmit={handleFormSubmit} noValidate className="space-y-4">
          <Input
            label="Cardholder Name"
            autoComplete="cc-name"
            placeholder="Hamza Qureshi"
            required
            value={cardholderName}
            onChange={(e) => setCardholderName(e.target.value)}
            error={fieldErrors.cardholderName}
            data-testid="card-holder-input"
          />

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="dummy-card-number" className="text-sm font-medium text-ink">
                Card Number <span className="text-danger">*</span>
              </label>
              <span
                data-testid="detected-card-brand"
                className="inline-flex items-center gap-1 rounded-full border border-line bg-ivory px-2.5 py-0.5 text-[11px] font-semibold text-ink"
              >
                <CreditCard className="h-3 w-3 text-gold" strokeWidth={1.5} aria-hidden="true" />
                {brand}
              </span>
            </div>
            <Input
              id="dummy-card-number"
              inputMode="numeric"
              autoComplete="cc-number"
              placeholder="4242 4242 4242 4242"
              value={cardNumber}
              onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
              error={fieldErrors.cardNumber}
              data-testid="card-number-input"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Expiry (MM/YY)"
              inputMode="numeric"
              autoComplete="cc-exp"
              placeholder="12/29"
              maxLength={5}
              required
              value={expiry}
              onChange={(e) => setExpiry(formatExpiryInput(e.target.value))}
              error={fieldErrors.expiry}
              data-testid="card-expiry-input"
            />
            <Input
              label="CVC"
              type="password"
              inputMode="numeric"
              autoComplete="cc-csc"
              placeholder={brand === 'Amex' ? '4 digits' : '3 digits'}
              maxLength={4}
              required
              value={cvc}
              onChange={(e) => setCvc(e.target.value.replace(/\D/g, '').slice(0, 4))}
              error={fieldErrors.cvc}
              data-testid="card-cvc-input"
            />
          </div>

          <Input
            label="Billing Email"
            type="email"
            autoComplete="email"
            placeholder="guest@example.com"
            required
            value={billingEmail}
            onChange={(e) => setBillingEmail(e.target.value)}
            error={fieldErrors.billingEmail}
            data-testid="card-email-input"
          />

          <Button
            type="submit"
            size="lg"
            disabled={disabled || isHoldExpired}
            className="w-full"
            data-testid="card-submit-btn"
          >
            {submitLabel || `Pay ${formatMoney(amountMinor, currency)}`}
          </Button>
        </form>
      )}
    </div>
  );
}
