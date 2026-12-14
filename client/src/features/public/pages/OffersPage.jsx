import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Copy, Sparkles } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Section,
  Seo,
  Skeleton,
  toast,
} from '../../../shared/components/index.js';
import { RevealItem, RevealStagger } from '../../../shared/motion/index.js';
import { formatDate, formatMoney } from '../../../shared/utils/format.js';
import { publicApi } from '../api/publicApi.js';

export default function OffersPage() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['public-offers'],
    queryFn: publicApi.getOffers,
  });

  const promoCodes = data?.promoCodes || [];
  const rateRules = data?.rateRules || [];
  const ratePlans = data?.ratePlans || [];

  const copyCode = (code) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    toast.success(`Promo code ${code} copied.`);
  };

  return (
    <>
      <Seo
        title="Offers & Seasonal Privileges"
        description="Explore direct booking promotional codes, advance-purchase savings, and culinary stay packages."
        path="/offers"
      />

      <Section variant="sand" className="py-14 md:py-20">
        <div className="max-w-2xl">
          <div className="mb-3 flex items-center gap-2.5">
            <span className="h-px w-6 bg-gold" aria-hidden="true" />
            <span className="text-xs font-semibold uppercase tracking-[0.16em] text-ink">
              Direct Privileges
            </span>
          </div>
          <h1 className="font-serif text-4xl font-medium tracking-tight text-ink md:text-6xl">
            Offers &amp; Seasonal Packages
          </h1>
          <p className="mt-4 text-base text-slate">
            Direct privileges curated by each residence — from extended-stay reductions to
            complimentary breakfast packages.
          </p>
        </div>
      </Section>

      <Section variant="ivory" className="py-14 md:py-20">
        {isError ? (
          <ErrorState
            title="Unable to load current offers"
            description="Please refresh to inspect active promotional privileges."
            onRetry={refetch}
          />
        ) : isLoading ? (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <Skeleton key={n} className="h-56 w-full" />
            ))}
          </div>
        ) : promoCodes.length === 0 && rateRules.length === 0 && ratePlans.length === 0 ? (
          <EmptyState
            icon={Sparkles}
            title="No active seasonal offers"
            description="Standard flexible rates are available across all destinations."
          />
        ) : (
          <div className="space-y-14">
            {promoCodes.length > 0 && (
              <div>
                <h2 className="mb-6 font-serif text-3xl font-medium text-ink">Promotional Codes</h2>
                <RevealStagger className="grid grid-cols-1 gap-6 md:grid-cols-3">
                  {promoCodes.map((promo) => (
                    <RevealItem key={promo._id}>
                      <Card className="flex h-full flex-col justify-between p-6">
                        <div>
                          <div className="mb-3 flex items-center justify-between">
                            <Badge variant="gold">Code Privilege</Badge>
                            <span className="text-xs text-slate">
                              {promo.branch?.name || 'All Properties'}
                            </span>
                          </div>
                          <h3 className="font-serif text-2xl font-medium text-ink">
                            {promo.discountType === 'Percent'
                              ? `${promo.discountValue}% Reduction`
                              : `${formatMoney(promo.discountValue, promo.branch?.currency || 'USD')} Savings`}
                          </h3>
                          <p className="mt-2 text-sm text-slate">{promo.description}</p>
                          <p className="mt-3 text-xs text-slate">
                            Valid through {formatDate(promo.validTo, 'MMM d, yyyy')} · Min{' '}
                            {promo.minNights || 1} night(s)
                          </p>
                        </div>

                        <div className="mt-5 flex items-center justify-between gap-2 border-t border-line pt-4">
                          <code className="rounded-[var(--radius-control)] border border-line bg-ivory px-3 py-1.5 text-sm font-semibold text-ink">
                            {promo.code}
                          </code>
                          <div className="flex gap-2">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => copyCode(promo.code)}
                              leftIcon={<Copy className="h-3.5 w-3.5" strokeWidth={1.5} />}
                            >
                              Copy
                            </Button>
                            <Link
                              to={`/availability?promoCode=${encodeURIComponent(promo.code)}${
                                promo.branch?._id ? `&branchId=${promo.branch._id}` : ''
                              }`}
                            >
                              <Button size="sm">Apply</Button>
                            </Link>
                          </div>
                        </div>
                      </Card>
                    </RevealItem>
                  ))}
                </RevealStagger>
              </div>
            )}

            {rateRules.length > 0 && (
              <div>
                <h2 className="mb-6 font-serif text-3xl font-medium text-ink">
                  Automatic Stay Savings
                </h2>
                <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                  {rateRules.map((rule) => (
                    <Card key={rule._id} className="flex flex-col justify-between p-6">
                      <div>
                        <div className="mb-3 flex items-center justify-between">
                          <Badge variant="info">{rule.offerCategory || rule.ruleType}</Badge>
                          <span className="text-xs text-slate">
                            {rule.branch?.name || 'Property Offer'}
                          </span>
                        </div>
                        <h3 className="font-serif text-2xl font-medium text-ink">{rule.name}</h3>
                        <p className="mt-2 text-sm text-slate">
                          Enjoy{' '}
                          {rule.adjustmentType === 'Percent'
                            ? `${Math.abs(rule.adjustmentValue)}% off`
                            : `${formatMoney(Math.abs(rule.adjustmentValue), rule.branch?.currency || 'USD')} off`}{' '}
                          applied automatically during eligible date searches.
                        </p>
                      </div>
                      <div className="mt-5 border-t border-line pt-4">
                        <Link
                          to={`/availability${rule.branch?._id ? `?branchId=${rule.branch._id}` : ''}`}
                        >
                          <Button variant="secondary" size="sm" className="w-full">
                            Search Eligible Stays
                          </Button>
                        </Link>
                      </div>
                    </Card>
                  ))}
                </div>
              </div>
            )}

            {ratePlans.length > 0 && (
              <div>
                <h2 className="mb-6 font-serif text-3xl font-medium text-ink">
                  Featured Rate Plans
                </h2>
                <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                  {ratePlans.map((plan) => (
                    <Card key={plan._id} className="flex flex-col justify-between p-6">
                      <div>
                        <div className="mb-3 flex items-center justify-between">
                          <Badge variant={plan.refundable ? 'success' : 'warning'}>
                            {plan.refundable ? 'Flexible' : 'Saver'}
                          </Badge>
                          <span className="text-xs text-slate">
                            {plan.branch?.name || 'LuxuryStay'}
                          </span>
                        </div>
                        <h3 className="font-serif text-2xl font-medium text-ink">{plan.name}</h3>
                        <p className="mt-2 text-sm text-slate">
                          {plan.description || `Includes ${plan.mealPlan} service.`}
                        </p>
                      </div>
                      <div className="mt-5 border-t border-line pt-4">
                        <Link
                          to={`/availability${plan.branch?._id ? `?branchId=${plan.branch._id}` : ''}`}
                        >
                          <Button size="sm" className="w-full">
                            View Rates
                          </Button>
                        </Link>
                      </div>
                    </Card>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Section>
    </>
  );
}
