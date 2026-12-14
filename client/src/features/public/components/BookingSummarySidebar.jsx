import { Calendar, Users } from 'lucide-react';
import { AnimatedNumber } from '../../../shared/motion/index.js';
import { formatDate, formatMoney } from '../../../shared/utils/format.js';
import { Card, CardBody, CardHeader, Skeleton } from '../../../shared/components/index.js';
import { HoldCountdownBadge } from './HoldCountdownBadge.jsx';

export function BookingSummarySidebar({
  branch,
  roomType,
  ratePlan,
  checkIn,
  checkOut,
  nights = 1,
  adults = 2,
  childrenCount = 0,
  quantity = 1,
  quote,
  loadingQuote = false,
  holdExpiresAt,
  onHoldExpire,
}) {
  const currency = quote?.currency || branch?.currency || 'USD';
  const totals = quote?.totals || {};
  const extras = quote?.extras || [];

  return (
    <Card className="sticky top-24">
      <CardHeader
        title="Stay Summary"
        subtitle={branch?.name || 'LuxuryStay Hospitality'}
        action={<HoldCountdownBadge expiresAt={holdExpiresAt} onExpire={onHoldExpire} />}
      />
      <CardBody className="space-y-4">
        <div className="space-y-2 border-b border-line pb-4 text-sm">
          <div className="flex items-start gap-2.5 text-ink">
            <Calendar
              className="mt-0.5 h-4 w-4 shrink-0 text-gold"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <div>
              <p className="font-medium">
                {checkIn ? formatDate(checkIn, 'EEE, MMM d') : '—'} —{' '}
                {checkOut ? formatDate(checkOut, 'EEE, MMM d, yyyy') : '—'}
              </p>
              <p className="text-xs text-slate">
                {nights} night{nights === 1 ? '' : 's'} · {quantity} suite{quantity > 1 ? 's' : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 text-ink">
            <Users className="h-4 w-4 shrink-0 text-gold" strokeWidth={1.5} aria-hidden="true" />
            <span>
              {adults} Adult{adults > 1 ? 's' : ''}
              {childrenCount > 0 ? `, ${childrenCount} Child${childrenCount > 1 ? 'ren' : ''}` : ''}
            </span>
          </div>
          {roomType && (
            <div className="pt-1">
              <p className="font-serif text-lg font-medium text-ink">{roomType.name}</p>
              <p className="text-xs text-slate">{ratePlan?.name || 'Standard Flexible Rate'}</p>
            </div>
          )}
        </div>

        {loadingQuote ? (
          <div className="space-y-2.5">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-6 w-full" />
          </div>
        ) : quote ? (
          <div className="space-y-2.5 text-sm">
            <div className="flex justify-between text-slate">
              <span>Accommodation ({nights} nights)</span>
              <span className="tabular-nums font-medium text-ink">
                {formatMoney(
                  (totals.roomSubtotalMinor || 0) +
                    (totals.extraGuestSubtotalMinor || 0) +
                    (totals.mealSubtotalMinor || 0),
                  currency
                )}
              </span>
            </div>

            {totals.discountTotalMinor > 0 && (
              <div className="flex justify-between text-success">
                <span>Offers &amp; Promo Savings</span>
                <span className="tabular-nums font-medium">
                  −{formatMoney(totals.discountTotalMinor, currency)}
                </span>
              </div>
            )}

            {extras.map((ex) => (
              <div key={ex.code} className="flex justify-between text-slate">
                <span>
                  {ex.name} (×{ex.quantity})
                </span>
                <span className="tabular-nums font-medium text-ink">
                  {formatMoney(ex.totalMinor, currency)}
                </span>
              </div>
            ))}

            {(totals.serviceChargeMinor > 0 || totals.tourismFeeMinor > 0) && (
              <div className="flex justify-between text-slate">
                <span>Service &amp; City Levies</span>
                <span className="tabular-nums text-ink">
                  {formatMoney(
                    (totals.serviceChargeMinor || 0) + (totals.tourismFeeMinor || 0),
                    currency
                  )}
                </span>
              </div>
            )}

            {totals.taxTotalMinor > 0 && (
              <div className="flex justify-between text-slate">
                <span>Taxes ({totals.inclusiveTaxMinor > 0 ? 'incl./excl.' : 'excl.'})</span>
                <span className="tabular-nums text-ink">
                  {formatMoney(totals.taxTotalMinor, currency)}
                </span>
              </div>
            )}

            <div className="border-t border-line pt-3">
              <div className="flex items-baseline justify-between">
                <span className="font-serif text-lg font-medium text-ink">Total Stay</span>
                <span
                  data-testid="sidebar-grand-total"
                  className="font-serif text-2xl font-semibold text-ink"
                >
                  <AnimatedNumber
                    value={totals.grandTotalMinor || 0}
                    formatter={(v) => formatMoney(v, currency)}
                  />
                </span>
              </div>

              <div className="mt-2 flex justify-between text-xs text-slate">
                <span>Due Now (Deposit / Prepay)</span>
                <span
                  className="tabular-nums font-semibold text-ink"
                  data-testid="sidebar-deposit-due"
                >
                  <AnimatedNumber
                    value={quote.depositDueMinor || 0}
                    formatter={(v) => formatMoney(v, currency)}
                  />
                </span>
              </div>
            </div>

            {quote.cancellationPolicy && (
              <p className="rounded-[var(--radius-control)] bg-ivory p-3 text-xs leading-relaxed text-slate">
                {quote.cancellationPolicy}
              </p>
            )}
          </div>
        ) : (
          <p className="text-xs text-slate">Select a suite and dates to preview pricing.</p>
        )}
      </CardBody>
    </Card>
  );
}
