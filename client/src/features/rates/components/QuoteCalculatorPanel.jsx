import { useEffect, useState } from 'react';
import { Calculator, Info, ShieldCheck } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Input,
  Select,
} from '../../../shared/components/index.js';
import { formatMoney } from '../../../shared/utils/format.js';
import { pricingApi } from '../api/pricingApi.js';

function shiftDays(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function QuoteCalculatorPanel({
  branchId,
  roomTypes = [],
  ratePlans = [],
  currency = 'USD',
  onQuoteCalculated = null,
}) {
  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    roomTypeId: roomTypes[0]?._id ? String(roomTypes[0]._id) : '',
    ratePlanId: '',
    checkIn: shiftDays(today, 1),
    checkOut: shiftDays(today, 3),
    adults: '2',
    children: '0',
    quantity: '1',
    loyaltyTier: '',
    companyCode: '',
    promoCode: '',
  });

  const [quote, setQuote] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!form.roomTypeId && roomTypes[0]?._id) {
      setForm((prev) => ({ ...prev, roomTypeId: String(roomTypes[0]._id) }));
    }
  }, [roomTypes, form.roomTypeId]);

  const handleCalculate = async (e) => {
    e.preventDefault();
    if (!branchId || !form.roomTypeId) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await pricingApi.quote({
        branchId,
        roomTypeId: form.roomTypeId,
        ratePlanId: form.ratePlanId || null,
        checkIn: form.checkIn,
        checkOut: form.checkOut,
        adults: Number(form.adults || 1),
        children: Number(form.children || 0),
        quantity: Number(form.quantity || 1),
        loyaltyTier: form.loyaltyTier || null,
        companyCode: form.companyCode.trim() || null,
        promoCode: form.promoCode.trim() || null,
      });
      setQuote(res);
      onQuoteCalculated?.(res);
    } catch (err) {
      setQuote(null);
      setErrorMsg(err?.response?.data?.message || 'Unable to calculate quote for these inputs');
    } finally {
      setLoading(false);
    }
  };

  if (!branchId) {
    return (
      <EmptyState
        icon={Calculator}
        title="Select a branch"
        description="Choose a branch to calculate detailed nightly stay quotes."
      />
    );
  }

  const displayCurrency = quote?.currency || currency;

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <Card className="lg:col-span-5">
        <CardHeader
          title="Quote Parameters"
          subtitle="Powered by the centralized server pricing engine."
        />
        <CardBody>
          <form onSubmit={handleCalculate} className="space-y-4">
            <Select
              label="Room Category"
              required
              value={form.roomTypeId}
              onChange={(e) => setForm((p) => ({ ...p, roomTypeId: e.target.value }))}
              options={[
                { value: '', label: 'Select room category...' },
                ...roomTypes.map((rt) => ({
                  value: String(rt._id),
                  label: `${rt.name} (${formatMoney(rt.baseRateMinor, displayCurrency)})`,
                })),
              ]}
              data-testid="quote-room-type"
            />

            <Select
              label="Rate Plan"
              value={form.ratePlanId}
              onChange={(e) => setForm((p) => ({ ...p, ratePlanId: e.target.value }))}
              options={[
                { value: '', label: 'Standard Rack Rate' },
                ...ratePlans.map((rp) => ({
                  value: String(rp._id),
                  label: `${rp.name} (${rp.code})`,
                })),
              ]}
              data-testid="quote-rate-plan"
            />

            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Check-in"
                type="date"
                required
                value={form.checkIn}
                onChange={(e) => setForm((p) => ({ ...p, checkIn: e.target.value }))}
                data-testid="quote-checkin"
              />
              <Input
                label="Check-out"
                type="date"
                required
                value={form.checkOut}
                onChange={(e) => setForm((p) => ({ ...p, checkOut: e.target.value }))}
                data-testid="quote-checkout"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <Input
                label="Adults"
                type="number"
                min="1"
                max="16"
                value={form.adults}
                onChange={(e) => setForm((p) => ({ ...p, adults: e.target.value }))}
              />
              <Input
                label="Children"
                type="number"
                min="0"
                max="16"
                value={form.children}
                onChange={(e) => setForm((p) => ({ ...p, children: e.target.value }))}
              />
              <Input
                label="Rooms"
                type="number"
                min="1"
                max="20"
                value={form.quantity}
                onChange={(e) => setForm((p) => ({ ...p, quantity: e.target.value }))}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <Select
                label="Loyalty Tier"
                value={form.loyaltyTier}
                onChange={(e) => setForm((p) => ({ ...p, loyaltyTier: e.target.value }))}
                options={[
                  { value: '', label: 'None' },
                  { value: 'Silver', label: 'Silver' },
                  { value: 'Gold', label: 'Gold' },
                  { value: 'Patron', label: 'Patron' },
                ]}
              />
              <Input
                label="Corporate Code"
                placeholder="Optional"
                value={form.companyCode}
                onChange={(e) =>
                  setForm((p) => ({ ...p, companyCode: e.target.value.toUpperCase() }))
                }
              />
              <Input
                label="Promo Code"
                placeholder="Optional"
                value={form.promoCode}
                onChange={(e) =>
                  setForm((p) => ({ ...p, promoCode: e.target.value.toUpperCase() }))
                }
                data-testid="quote-promo-code"
              />
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-[var(--radius-control)] border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-xs font-medium text-danger"
                data-testid="quote-error"
              >
                {errorMsg}
              </div>
            )}

            <Button
              type="submit"
              loading={loading}
              className="w-full"
              data-testid="quote-submit-btn"
            >
              <Calculator className="h-4 w-4" strokeWidth={1.5} /> Calculate Quote
            </Button>
          </form>
        </CardBody>
      </Card>

      <Card className="lg:col-span-7">
        <CardHeader
          title="Rate Breakdown & Policies"
          subtitle="Per-night breakdown, discount ordering, taxes, deposit due, and cancellation terms."
        />
        <CardBody>
          {!quote ? (
            <EmptyState
              icon={Calculator}
              title="Ready to quote"
              description="Choose room category, stay dates, and optional codes to view the itemized server quote."
            />
          ) : (
            <div className="space-y-5" data-testid="quote-breakdown">
              <div className="overflow-x-auto rounded-[var(--radius-control)] border border-line">
                <table className="min-w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-line bg-sand/60 text-ink">
                      <th className="px-3 py-2 font-semibold">Night</th>
                      <th className="px-3 py-2 font-semibold">Rule / Source</th>
                      <th className="px-3 py-2 text-right font-semibold">Room Rate</th>
                      <th className="px-3 py-2 text-right font-semibold">Extras / Meals</th>
                      <th className="px-3 py-2 text-right font-semibold">Night Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line bg-white">
                    {quote.nightlyBreakdown.map((n) => (
                      <tr key={n.date}>
                        <td className="tabular-nums px-3 py-2 font-medium text-ink">
                          {n.date} ({n.dayOfWeek})
                        </td>
                        <td className="px-3 py-2 text-slate">
                          {n.sourceLabel}
                          {n.dowAdjustments?.length > 0 && (
                            <span className="ml-1.5 text-muted">
                              + {n.dowAdjustments.map((d) => d.name).join(', ')}
                            </span>
                          )}
                        </td>
                        <td className="tabular-nums px-3 py-2 text-right text-ink">
                          {formatMoney(n.nightlyRoomRateMinor, displayCurrency)}
                        </td>
                        <td className="tabular-nums px-3 py-2 text-right text-muted">
                          {formatMoney(
                            n.extraAdultMinor + n.extraChildMinor + n.mealSupplementMinor,
                            displayCurrency
                          )}
                        </td>
                        <td className="tabular-nums px-3 py-2 text-right font-semibold text-ink">
                          {formatMoney(n.nightTotalMinor, displayCurrency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-2 rounded-[var(--radius-control)] border border-line bg-ivory/60 p-4 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate">Room Subtotal ({quote.nights} nights)</span>
                  <span className="tabular-nums font-medium text-ink">
                    {formatMoney(quote.totals.roomSubtotalMinor, displayCurrency)}
                  </span>
                </div>
                {quote.totals.extraGuestSubtotalMinor > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate">Extra Guest Charges</span>
                    <span className="tabular-nums font-medium text-ink">
                      {formatMoney(quote.totals.extraGuestSubtotalMinor, displayCurrency)}
                    </span>
                  </div>
                )}
                {quote.totals.mealSubtotalMinor > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate">Meal Plan Supplements</span>
                    <span className="tabular-nums font-medium text-ink">
                      {formatMoney(quote.totals.mealSubtotalMinor, displayCurrency)}
                    </span>
                  </div>
                )}

                {quote.discounts.map((d) => (
                  <div key={`${d.order}-${d.type}`} className="flex justify-between text-success">
                    <span>
                      #{d.order} {d.name}
                    </span>
                    <span className="tabular-nums font-medium">
                      −{formatMoney(d.amountMinor, displayCurrency)}
                    </span>
                  </div>
                ))}

                {quote.suppressedDiscounts?.length > 0 && (
                  <div className="flex items-start gap-2 rounded-[var(--radius-control)] bg-warning/10 px-3 py-2 text-xs text-warning">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                    <span>{quote.suppressedDiscounts.map((s) => s.reason).join(' · ')}</span>
                  </div>
                )}

                {quote.serviceCharges.map((sc) => (
                  <div key={sc.id} className="flex justify-between text-slate">
                    <span>{sc.name}</span>
                    <span className="tabular-nums">
                      {formatMoney(sc.amountMinor, displayCurrency)}
                    </span>
                  </div>
                ))}

                {quote.totals.tourismFeeMinor > 0 && (
                  <div className="flex justify-between text-slate">
                    <span>Tourism / City Levy</span>
                    <span className="tabular-nums">
                      {formatMoney(quote.totals.tourismFeeMinor, displayCurrency)}
                    </span>
                  </div>
                )}

                {quote.taxes.map((t) => (
                  <div key={t.id} className="flex justify-between text-slate">
                    <span>
                      {t.name} ({t.ratePercent}%{t.isInclusive ? ' included' : ''}
                      {t.isCompound ? ', compound' : ''})
                    </span>
                    <span className="tabular-nums">
                      {formatMoney(t.amountMinor, displayCurrency)}
                    </span>
                  </div>
                ))}

                <div className="flex justify-between border-t border-line pt-2.5 text-base font-semibold text-ink">
                  <span>Grand Total</span>
                  <span className="tabular-nums" data-testid="quote-grand-total">
                    {formatMoney(quote.totals.grandTotalMinor, displayCurrency)}
                  </span>
                </div>
                <div className="flex justify-between text-xs text-muted">
                  <span>Deposit Due at Booking</span>
                  <span className="tabular-nums font-semibold text-ink">
                    {formatMoney(quote.depositDueMinor, displayCurrency)}
                  </span>
                </div>
              </div>

              <div className="rounded-[var(--radius-control)] border border-gold/40 bg-gold/10 p-4 text-xs text-ink">
                <div className="mb-1 flex items-center gap-1.5 font-semibold">
                  <ShieldCheck className="h-4 w-4 text-gold" strokeWidth={1.5} />
                  <span>Cancellation & Deposit Terms</span>
                  <Badge variant="neutral" className="ml-auto">
                    {quote.roundingRule} Rounding
                  </Badge>
                </div>
                <p className="leading-relaxed text-slate">{quote.cancellationPolicy}</p>
                <p className="mt-1 leading-relaxed text-slate">{quote.depositPolicy}</p>
              </div>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
