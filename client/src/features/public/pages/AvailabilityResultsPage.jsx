import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { addDays, format } from 'date-fns';
import { BedDouble, Calendar, ChevronDown, ChevronUp, Tag, Users } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  ErrorState,
  Input,
  LuxuryImage,
  Section,
  Select,
  Seo,
  Skeleton,
} from '../../../shared/components/index.js';
import { resolveRoomImage } from '../../../shared/constants/media.js';
import { formatDate, formatMoney } from '../../../shared/utils/format.js';
import { publicApi } from '../api/publicApi.js';
import { useBookingWizardStore } from '../hooks/useBookingWizardStore.js';
import { AvailabilitySearchBar } from '../components/AvailabilitySearchBar.jsx';

export default function AvailabilityResultsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const setSelection = useBookingWizardStore((s) => s.setSelection);
  const clearHold = useBookingWizardStore((s) => s.clearHold);

  const defaultIn = format(addDays(new Date(), 3), 'yyyy-MM-dd');
  const defaultOut = format(addDays(new Date(), 5), 'yyyy-MM-dd');

  const { data: branchesData } = useQuery({
    queryKey: ['public-branches'],
    queryFn: publicApi.listBranches,
  });
  const branches = useMemo(() => branchesData?.items || [], [branchesData]);

  const branchId = searchParams.get('branchId') || branches[0]?._id || '';
  const checkIn = searchParams.get('checkIn') || defaultIn;
  const checkOut = searchParams.get('checkOut') || defaultOut;
  const adults = Number(searchParams.get('adults') || 2);
  const children = Number(searchParams.get('children') || 0);
  const promoCode = searchParams.get('promoCode') || '';
  const sort = searchParams.get('sort') || 'featured';

  const [promoInput, setPromoInput] = useState(promoCode);
  const [expandedBreakdown, setExpandedBreakdown] = useState({});

  useEffect(() => {
    setPromoInput(promoCode);
  }, [promoCode]);

  useEffect(() => {
    if (!searchParams.get('branchId') && branches[0]?._id) {
      const next = new URLSearchParams(searchParams);
      next.set('branchId', String(branches[0]._id));
      if (!next.get('checkIn')) next.set('checkIn', defaultIn);
      if (!next.get('checkOut')) next.set('checkOut', defaultOut);
      setSearchParams(next, { replace: true });
    }
  }, [branches, searchParams, setSearchParams, defaultIn, defaultOut]);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: [
      'public-availability',
      branchId,
      checkIn,
      checkOut,
      adults,
      children,
      promoCode,
      sort,
    ],
    queryFn: () =>
      publicApi.searchAvailability({
        branchId,
        checkIn,
        checkOut,
        adults,
        children,
        ...(promoCode ? { promoCode } : {}),
        sort,
      }),
    enabled: Boolean(branchId && checkIn && checkOut),
    retry: false,
  });

  const updateParams = (patch) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([k, v]) => {
      if (v === '' || v === null || v === undefined) {
        next.delete(k);
      } else {
        next.set(k, String(v));
      }
    });
    setSearchParams(next);
  };

  const handlePromoApply = (e) => {
    e.preventDefault();
    updateParams({ promoCode: promoInput.trim().toUpperCase() });
  };

  const handleSelectSuite = (roomType, option) => {
    clearHold();
    setSelection({
      branchId: String(data.branch._id),
      roomTypeId: String(roomType._id),
      ratePlanId: option.ratePlan?._id || null,
      checkIn: data.checkIn,
      checkOut: data.checkOut,
      adults: data.adults,
      children: data.children,
      quantity: 1,
      promoCode: data.promoStatus?.valid ? data.promoStatus.code : '',
      extras: [],
      specialRequests: '',
    });
    navigate('/book/room');
  };

  const toggleBreakdown = (key) => {
    setExpandedBreakdown((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const currency = data?.branch?.currency || 'USD';
  const roomTypes = data?.roomTypes || [];
  const availableRooms = roomTypes.filter((r) => r.availableCount > 0);
  const nights = data?.nights || 1;
  const apiErrorMsg = error?.response?.data?.message || '';

  return (
    <>
      <Seo
        title="Check Suite Availability"
        description="View live suite availability, nightly rates, flexible and non-refundable plans, and itemized pricing."
        path="/availability"
      />

      <Section variant="sand" className="py-10 md:py-14">
        <div className="mb-6">
          <div className="mb-2 flex items-center gap-2.5">
            <span className="h-px w-6 bg-gold" aria-hidden="true" />
            <span className="text-xs font-semibold uppercase tracking-[0.16em] text-ink">
              Direct Reservations
            </span>
          </div>
          <h1 className="font-serif text-3xl font-medium text-ink md:text-5xl">
            Available Suites &amp; Rates
          </h1>
        </div>

        <AvailabilitySearchBar
          branches={branches}
          initialValues={{ branchId, checkIn, checkOut, adults, children }}
          onSearch={(vals) =>
            updateParams({
              branchId: vals.branchId,
              checkIn: vals.checkIn,
              checkOut: vals.checkOut,
              adults: vals.adults,
              children: vals.children,
            })
          }
          variant="bar"
        />

        <div className="mt-4 flex flex-col gap-3 rounded-[var(--radius-card)] border border-line bg-ivory p-4 md:flex-row md:items-end md:justify-between">
          <form onSubmit={handlePromoApply} className="flex flex-1 flex-wrap items-end gap-2">
            <div className="min-w-48 flex-1 sm:max-w-xs">
              <Input
                label="Promo / Privilege Code"
                placeholder="Enter code (e.g. WINTER15)"
                value={promoInput}
                onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                data-testid="promo-code-input"
              />
            </div>
            <Button
              type="submit"
              variant="secondary"
              size="md"
              leftIcon={<Tag className="h-3.5 w-3.5" strokeWidth={1.5} />}
              data-testid="apply-promo-btn"
            >
              Apply Code
            </Button>
            {promoCode && (
              <Button
                type="button"
                variant="ghost"
                size="md"
                onClick={() => {
                  setPromoInput('');
                  updateParams({ promoCode: '' });
                }}
              >
                Clear
              </Button>
            )}
          </form>

          <div className="w-full sm:w-56">
            <Select
              label="Sort Results"
              value={sort}
              onChange={(e) => updateParams({ sort: e.target.value })}
              options={[
                { value: 'featured', label: 'Featured' },
                { value: 'price-asc', label: 'Price: Low to High' },
                { value: 'price-desc', label: 'Price: High to Low' },
                { value: 'size-desc', label: 'Largest Suite' },
                { value: 'remaining-desc', label: 'Most Available' },
              ]}
              data-testid="availability-sort"
            />
          </div>
        </div>

        {data?.promoStatus && (
          <div
            data-testid="promo-status-message"
            className={`mt-3 rounded-[var(--radius-control)] border px-4 py-2.5 text-sm ${
              data.promoStatus.valid
                ? 'border-success/35 bg-success/10 text-success'
                : 'border-warning/40 bg-warning/10 text-ink'
            }`}
          >
            <strong>{data.promoStatus.code}:</strong> {data.promoStatus.reason}
          </div>
        )}
      </Section>

      <Section variant="ivory" className="py-12 md:py-16">
        {isError ? (
          <ErrorState
            title="Unable to search these stay parameters"
            description={
              apiErrorMsg || 'Please verify your check-in and check-out dates and retry.'
            }
            onRetry={refetch}
          />
        ) : isLoading ? (
          <div className="space-y-6">
            {[1, 2, 3].map((n) => (
              <Skeleton key={n} className="h-64 w-full" />
            ))}
          </div>
        ) : availableRooms.length === 0 ? (
          <div className="space-y-8" data-testid="sold-out-state">
            <EmptyState
              icon={BedDouble}
              title="No suites available for these dates"
              description={
                roomTypes.length === 0
                  ? 'No room categories match the selected guest occupancy. Try adjusting adults or children.'
                  : `All matching suites at ${data?.branch?.name || 'this property'} are reserved for ${formatDate(checkIn, 'MMM d')} – ${formatDate(checkOut, 'MMM d')}.`
              }
            />

            {data?.alternativeDates?.length > 0 && (
              <Card className="p-6" data-testid="alternative-dates-panel">
                <h2 className="font-serif text-2xl font-medium text-ink">Suggested Nearby Dates</h2>
                <p className="mt-1 text-sm text-slate">
                  The following {nights}-night stays have confirmed availability at{' '}
                  {data.branch?.name}:
                </p>
                <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
                  {data.alternativeDates.map((alt, idx) => (
                    <div
                      key={`${alt.checkIn}-${alt.checkOut}`}
                      className="flex flex-col justify-between rounded-[var(--radius-card)] border border-line bg-ivory p-4"
                    >
                      <div>
                        <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                          <Calendar className="h-4 w-4 text-gold" strokeWidth={1.5} />
                          {formatDate(alt.checkIn, 'MMM d')} —{' '}
                          {formatDate(alt.checkOut, 'MMM d, yyyy')}
                        </p>
                        <p className="mt-1.5 text-xs text-slate">
                          {alt.totalRoomsRemaining} room(s) remaining · From{' '}
                          <span className="tabular-nums font-semibold text-ink">
                            {formatMoney(alt.minNightlyMinor, currency)}
                          </span>{' '}
                          / night
                        </p>
                      </div>
                      <Button
                        size="sm"
                        className="mt-4 w-full"
                        data-testid={`alternative-date-btn-${idx}`}
                        onClick={() =>
                          updateParams({ checkIn: alt.checkIn, checkOut: alt.checkOut })
                        }
                      >
                        Search These Dates
                      </Button>
                    </div>
                  ))}
                </div>
              </Card>
            )}
          </div>
        ) : (
          <div className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-4 text-sm text-slate">
              <span>
                Showing <strong className="text-ink">{availableRooms.length}</strong> available
                suite categor{availableRooms.length === 1 ? 'y' : 'ies'} at{' '}
                <strong className="text-ink">{data.branch?.name}</strong> for{' '}
                <strong className="text-ink">
                  {nights} night{nights === 1 ? '' : 's'}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-4 w-4 text-gold" strokeWidth={1.5} />
                {adults} Adult{adults > 1 ? 's' : ''}
                {children > 0 ? `, ${children} Child${children > 1 ? 'ren' : ''}` : ''}
              </span>
            </div>

            {roomTypes.map((item, roomIdx) => {
              const rt = item.roomType;
              const photo = resolveRoomImage(rt);
              const soldOut = item.availableCount === 0;
              const lowLeft = item.availableCount > 0 && item.availableCount <= 2;

              return (
                <Card
                  key={rt._id}
                  data-testid={`availability-room-${rt.code}`}
                  className="overflow-hidden"
                >
                  <div className="grid grid-cols-1 lg:grid-cols-12">
                    <div className="min-w-0 lg:col-span-4">
                      <LuxuryImage
                        src={photo.url}
                        alt={photo.alt}
                        loading={roomIdx === 0 ? 'eager' : 'lazy'}
                        aspectClassName="aspect-[4/3] w-full lg:aspect-auto lg:h-full"
                      />
                    </div>
                    <CardBody className="space-y-5 lg:col-span-8">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="mb-1.5 flex flex-wrap items-center gap-2">
                            <Badge
                              variant={soldOut ? 'danger' : lowLeft ? 'warning' : 'success'}
                              data-testid={`remaining-count-${rt.code}`}
                            >
                              {item.isBlackout
                                ? 'Blackout Dates'
                                : soldOut
                                  ? 'Sold Out'
                                  : lowLeft
                                    ? `Only ${item.availableCount} left`
                                    : `${item.availableCount} available`}
                            </Badge>
                            <span className="text-xs text-slate">
                              {rt.bedConfig} · {rt.sizeSqm} m&sup2; · Max {rt.maxOccupancy} guests
                            </span>
                          </div>
                          <Link
                            to={`/rooms/${rt.slug || rt._id}?branchId=${data.branch._id}`}
                            className="font-serif text-3xl font-medium text-ink hover:text-gold"
                          >
                            {rt.name}
                          </Link>
                          <p className="mt-1.5 text-sm text-slate">{rt.description}</p>
                        </div>
                      </div>

                      {!soldOut && (
                        <div className="space-y-3 border-t border-line pt-4">
                          {item.ratePlanOptions.map((opt) => {
                            const planCode = opt.ratePlan?.code || 'STD';
                            const bdKey = `${rt._id}:${planCode}`;
                            const isExpanded = Boolean(expandedBreakdown[bdKey]);

                            if (!opt.eligible) {
                              return (
                                <div
                                  key={planCode}
                                  className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border border-line bg-ivory/60 px-4 py-3 text-xs text-slate"
                                >
                                  <div>
                                    <span className="font-semibold text-ink">
                                      {opt.ratePlan?.name}
                                    </span>
                                    <span className="ml-2">— {opt.ineligibleReason}</span>
                                  </div>
                                  <Badge variant="neutral">Ineligible</Badge>
                                </div>
                              );
                            }

                            return (
                              <div
                                key={planCode}
                                className="rounded-[var(--radius-control)] border border-line bg-ivory/50 p-4"
                              >
                                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                  <div>
                                    <div className="flex flex-wrap items-center gap-2">
                                      <h3 className="font-serif text-xl font-medium text-ink">
                                        {opt.ratePlan?.name}
                                      </h3>
                                      <Badge
                                        variant={opt.ratePlan?.refundable ? 'success' : 'warning'}
                                      >
                                        {opt.ratePlan?.refundable
                                          ? 'Flexible Cancellation'
                                          : 'Non-Refundable'}
                                      </Badge>
                                      {opt.ratePlan?.mealPlan !== 'RoomOnly' && (
                                        <Badge variant="gold">{opt.ratePlan?.mealPlan}</Badge>
                                      )}
                                    </div>
                                    <p className="mt-1 text-xs text-slate">
                                      {opt.cancellationPolicy}
                                    </p>
                                  </div>

                                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                                    <div className="text-left sm:text-right">
                                      <span className="tabular-nums block text-xs text-slate">
                                        {formatMoney(opt.nightlyAverageMinor, currency)} / night
                                      </span>
                                      <span className="tabular-nums font-serif text-2xl font-semibold text-ink">
                                        {formatMoney(opt.grandTotalMinor, currency)}
                                      </span>
                                      <span className="block text-[11px] text-slate">
                                        Total incl. taxes ({nights} night{nights > 1 ? 's' : ''})
                                      </span>
                                    </div>
                                    <Button
                                      size="sm"
                                      onClick={() => handleSelectSuite(rt, opt)}
                                      data-testid={`select-plan-${rt.code}-${planCode}`}
                                    >
                                      Select
                                    </Button>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => toggleBreakdown(bdKey)}
                                  aria-expanded={isExpanded}
                                  data-testid={`toggle-breakdown-${rt.code}-${planCode}`}
                                  className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-ink hover:text-gold"
                                >
                                  <span>
                                    {isExpanded ? 'Hide price breakdown' : 'Price breakdown'}
                                  </span>
                                  {isExpanded ? (
                                    <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.5} />
                                  ) : (
                                    <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.5} />
                                  )}
                                </button>

                                {isExpanded && (
                                  <div className="mt-3 space-y-1.5 border-t border-line pt-3 text-xs text-slate">
                                    {opt.nightlyBreakdown?.map((n) => (
                                      <div key={n.date} className="flex justify-between">
                                        <span>
                                          {n.date} ({n.sourceLabel})
                                        </span>
                                        <span className="tabular-nums text-ink">
                                          {formatMoney(n.nightTotalMinor, currency)}
                                        </span>
                                      </div>
                                    ))}
                                    {opt.totals?.discountTotalMinor > 0 && (
                                      <div className="flex justify-between text-success">
                                        <span>Promotions &amp; Stay Discounts</span>
                                        <span className="tabular-nums">
                                          −{formatMoney(opt.totals.discountTotalMinor, currency)}
                                        </span>
                                      </div>
                                    )}
                                    {(opt.totals?.serviceChargeMinor > 0 ||
                                      opt.totals?.tourismFeeMinor > 0) && (
                                      <div className="flex justify-between">
                                        <span>Service &amp; City Levies</span>
                                        <span className="tabular-nums text-ink">
                                          {formatMoney(
                                            (opt.totals.serviceChargeMinor || 0) +
                                              (opt.totals.tourismFeeMinor || 0),
                                            currency
                                          )}
                                        </span>
                                      </div>
                                    )}
                                    {opt.totals?.taxTotalMinor > 0 && (
                                      <div className="flex justify-between">
                                        <span>Taxes</span>
                                        <span className="tabular-nums text-ink">
                                          {formatMoney(opt.totals.taxTotalMinor, currency)}
                                        </span>
                                      </div>
                                    )}
                                    <div className="flex justify-between border-t border-line pt-1.5 font-semibold text-ink">
                                      <span>Due at booking (Deposit)</span>
                                      <span className="tabular-nums">
                                        {formatMoney(opt.depositDueMinor, currency)}
                                      </span>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </CardBody>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </Section>
    </>
  );
}
