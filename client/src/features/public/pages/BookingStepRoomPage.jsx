import { useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Check, Tag } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Input,
  Select,
  Skeleton,
  toast,
} from '../../../shared/components/index.js';
import { formatMoney } from '../../../shared/utils/format.js';
import { publicApi } from '../api/publicApi.js';
import { useBookingWizardStore } from '../hooks/useBookingWizardStore.js';

export default function BookingStepRoomPage() {
  const navigate = useNavigate();
  const { activeBranch, activeRoomType, ratePlans = [], quote } = useOutletContext();
  const wizard = useBookingWizardStore();

  const [promoInput, setPromoInput] = useState(wizard.promoCode || '');
  const [promoMsg, setPromoMsg] = useState(null);
  const [placingHold, setPlacingHold] = useState(false);
  const [holdError, setHoldError] = useState('');

  const { data: availData, isLoading: loadingAvail } = useQuery({
    queryKey: [
      'wizard-room-avail',
      wizard.branchId,
      wizard.checkIn,
      wizard.checkOut,
      wizard.adults,
      wizard.children,
    ],
    queryFn: () =>
      publicApi.searchAvailability({
        branchId: wizard.branchId,
        checkIn: wizard.checkIn,
        checkOut: wizard.checkOut,
        adults: wizard.adults,
        children: wizard.children,
      }),
    enabled: Boolean(wizard.branchId && wizard.checkIn && wizard.checkOut),
  });

  const matchedRoomEntry = availData?.roomTypes?.find(
    (r) => String(r.roomType._id) === String(wizard.roomTypeId)
  );
  const availableCount = matchedRoomEntry?.availableCount ?? 1;
  const maxQty = Math.min(5, Math.max(1, availableCount));
  const currency = activeBranch?.currency || 'USD';

  const handleApplyPromo = async (e) => {
    e.preventDefault();
    const code = promoInput.trim().toUpperCase();
    if (!code) {
      wizard.setSelection({ promoCode: '' });
      setPromoMsg(null);
      return;
    }

    try {
      const check = await publicApi.validatePromo({
        branchId: wizard.branchId,
        code,
        roomTypeId: wizard.roomTypeId,
        ratePlanId: wizard.ratePlanId || null,
        nights: quote?.nights || 1,
        subtotalMinor: quote?.totals?.preDiscountSubtotalMinor || 100000,
      });
      setPromoMsg(check);
      if (check.valid) {
        wizard.setSelection({ promoCode: check.promo.code });
        toast.success(`Promo code ${check.promo.code} applied.`);
      } else {
        wizard.setSelection({ promoCode: '' });
      }
    } catch (err) {
      setPromoMsg({
        valid: false,
        reason: err?.response?.data?.message || 'Unable to validate promo code',
      });
    }
  };

  const handleContinue = async () => {
    setHoldError('');
    setPlacingHold(true);
    try {
      if (wizard.holdToken) {
        const existing = await publicApi.getHold(wizard.holdToken).catch(() => null);
        if (
          existing?.hold &&
          !existing.hold.expired &&
          existing.hold.status === 'Active' &&
          String(existing.hold.roomType) === String(wizard.roomTypeId) &&
          existing.hold.quantity === Number(wizard.quantity || 1)
        ) {
          navigate('/book/extras');
          return;
        }
        await publicApi.releaseHold(wizard.holdToken).catch(() => {});
      }

      const res = await publicApi.createHold({
        branchId: wizard.branchId,
        roomTypeId: wizard.roomTypeId,
        ratePlanId: wizard.ratePlanId || null,
        checkIn: wizard.checkIn,
        checkOut: wizard.checkOut,
        quantity: Number(wizard.quantity || 1),
        adults: Number(wizard.adults || 2),
        children: Number(wizard.children || 0),
      });

      wizard.setHold({
        holdToken: res.hold.holdToken,
        holdExpiresAt: res.hold.expiresAt,
      });
      navigate('/book/extras');
    } catch (err) {
      setHoldError(
        err?.response?.data?.message ||
          'This suite is no longer available for the selected dates. Please return to search.'
      );
    } finally {
      setPlacingHold(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title={activeRoomType?.name || 'Selected Suite'}
          subtitle={`${activeBranch?.name || ''} · ${wizard.checkIn} to ${wizard.checkOut}`}
          action={
            <Link
              to={`/availability?branchId=${wizard.branchId}&checkIn=${wizard.checkIn}&checkOut=${wizard.checkOut}&adults=${wizard.adults}&children=${wizard.children}`}
              className="text-xs font-medium text-ink underline decoration-gold underline-offset-4"
            >
              Change Suite or Dates
            </Link>
          }
        />
        <CardBody className="space-y-5">
          {holdError && (
            <div
              role="alert"
              data-testid="step1-hold-error"
              className="rounded-[var(--radius-control)] border border-danger/35 bg-danger/10 p-4 text-sm text-danger"
            >
              {holdError}
            </div>
          )}

          {loadingAvail ? (
            <Skeleton className="h-24 w-full" />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Select
                label="Number of Suites"
                value={String(wizard.quantity || 1)}
                onChange={(e) => wizard.setSelection({ quantity: Number(e.target.value) })}
                options={Array.from({ length: maxQty }, (_, i) => ({
                  value: String(i + 1),
                  label: `${i + 1} Suite${i > 0 ? 's' : ''}`,
                }))}
                data-testid="step1-quantity-select"
              />
              <div className="flex items-end">
                <p className="text-xs text-slate">
                  {availableCount > 0
                    ? `${availableCount} suite(s) currently available for these dates.`
                    : 'Currently sold out for this selection.'}
                </p>
              </div>
            </div>
          )}

          <div>
            <h2 className="mb-3 font-serif text-xl font-medium text-ink">Choose Rate Plan</h2>
            {ratePlans.length === 0 ? (
              <p className="text-sm text-slate">Standard Flexible Rate selected.</p>
            ) : (
              <div className="space-y-3">
                {ratePlans.map((plan) => {
                  const selected = String(wizard.ratePlanId || '') === String(plan._id);
                  const optMatch = matchedRoomEntry?.ratePlanOptions?.find(
                    (o) => String(o.ratePlan?._id || '') === String(plan._id)
                  );
                  return (
                    <button
                      key={plan._id}
                      type="button"
                      onClick={() => wizard.setSelection({ ratePlanId: String(plan._id) })}
                      data-testid={`step1-rateplan-${plan.code}`}
                      className={`flex w-full items-center justify-between gap-4 rounded-[var(--radius-control)] border p-4 text-left transition-colors ${
                        selected
                          ? 'border-gold bg-sand/50'
                          : 'border-line bg-white hover:border-gold/60'
                      }`}
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-serif text-lg font-medium text-ink">
                            {plan.name}
                          </span>
                          <Badge variant={plan.refundable ? 'success' : 'warning'}>
                            {plan.refundable ? 'Flexible' : 'Non-Refundable'}
                          </Badge>
                          {plan.mealPlan !== 'RoomOnly' && (
                            <Badge variant="gold">{plan.mealPlan}</Badge>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-slate">
                          {plan.description || plan.policyTemplate?.description}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        {optMatch?.eligible && (
                          <span className="tabular-nums font-serif text-lg font-semibold text-ink">
                            {formatMoney(optMatch.grandTotalMinor, currency)}
                          </span>
                        )}
                        {selected && <Check className="h-4 w-4 text-gold" strokeWidth={2} />}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <form onSubmit={handleApplyPromo} className="border-t border-line pt-4">
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-48 flex-1">
                <Input
                  label="Promotional Code"
                  placeholder="Optional code"
                  value={promoInput}
                  onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                  data-testid="step1-promo-input"
                />
              </div>
              <Button
                type="submit"
                variant="secondary"
                leftIcon={<Tag className="h-3.5 w-3.5" strokeWidth={1.5} />}
                data-testid="step1-apply-promo-btn"
              >
                Apply
              </Button>
            </div>
            {promoMsg && (
              <p
                data-testid="step1-promo-feedback"
                className={`mt-2 text-xs font-medium ${
                  promoMsg.valid ? 'text-success' : 'text-danger'
                }`}
              >
                {promoMsg.valid ? `Applied: ${promoMsg.promo.code}` : promoMsg.reason}
              </p>
            )}
          </form>

          <div className="flex justify-end border-t border-line pt-5">
            <Button
              size="lg"
              loading={placingHold}
              disabled={availableCount === 0}
              onClick={handleContinue}
              rightIcon={<ArrowRight className="h-4 w-4" strokeWidth={1.5} />}
              data-testid="step1-continue-btn"
            >
              Hold Suite &amp; Continue
            </Button>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
