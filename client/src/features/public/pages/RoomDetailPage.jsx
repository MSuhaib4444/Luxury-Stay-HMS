import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { addDays, format } from 'date-fns';
import { BedDouble, Check, Clock, Maximize2, ShieldCheck, Sparkles, Users } from 'lucide-react';
import {
  Badge,
  Breadcrumbs,
  Button,
  Card,
  CardBody,
  CardHeader,
  DateRangePicker,
  ErrorState,
  Input,
  LuxuryImage,
  Section,
  Select,
  Seo,
  Skeleton,
  toast,
} from '../../../shared/components/index.js';
import { CURATED_MEDIA, resolveRoomImage } from '../../../shared/constants/media.js';
import { formatMoney } from '../../../shared/utils/format.js';
import { publicApi } from '../api/publicApi.js';
import { useBookingWizardStore } from '../hooks/useBookingWizardStore.js';
import { RoomLightboxModal } from '../components/RoomLightboxModal.jsx';
import { TestimonialCarousel } from '../components/TestimonialCarousel.jsx';

export default function RoomDetailPage() {
  const { idOrSlug } = useParams();
  const [searchParams] = useSearchParams();
  const branchParam = searchParams.get('branchId') || '';
  const navigate = useNavigate();
  const setSelection = useBookingWizardStore((s) => s.setSelection);
  const clearHold = useBookingWizardStore((s) => s.clearHold);

  const [lightboxIdx, setLightboxIdx] = useState(null);
  const [dateRange, setDateRange] = useState({
    from: addDays(new Date(), 3),
    to: addDays(new Date(), 5),
  });
  const [adults, setAdults] = useState('2');
  const [children, setChildren] = useState('0');
  const [ratePlanId, setRatePlanId] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [quote, setQuote] = useState(null);
  const [quoteError, setQuoteError] = useState('');
  const [quoting, setQuoting] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['public-room-detail', idOrSlug, branchParam],
    queryFn: () =>
      publicApi.getRoomTypeDetail(idOrSlug, branchParam ? { branchId: branchParam } : {}),
    enabled: Boolean(idOrSlug),
  });

  const roomType = data?.roomType;
  const branch = roomType?.branch;
  const ratePlans = useMemo(() => data?.ratePlans || [], [data]);
  const policies = data?.policies || [];
  const reviews = data?.reviews || [];

  useEffect(() => {
    if (!ratePlanId && ratePlans.length > 0) {
      const def = ratePlans.find((r) => r.isDefault) || ratePlans[0];
      if (def) setRatePlanId(String(def._id));
    }
  }, [ratePlans, ratePlanId]);

  const checkInStr = dateRange?.from ? format(dateRange.from, 'yyyy-MM-dd') : '';
  const checkOutStr = dateRange?.to ? format(dateRange.to, 'yyyy-MM-dd') : '';

  useEffect(() => {
    if (
      !branch?._id ||
      !roomType?._id ||
      !checkInStr ||
      !checkOutStr ||
      checkOutStr <= checkInStr
    ) {
      return;
    }
    let active = true;
    setQuoting(true);
    setQuoteError('');
    publicApi
      .quote({
        branchId: String(branch._id),
        roomTypeId: String(roomType._id),
        ratePlanId: ratePlanId || null,
        checkIn: checkInStr,
        checkOut: checkOutStr,
        adults: Number(adults) || 2,
        children: Number(children) || 0,
        quantity: 1,
        promoCode: promoCode.trim() || null,
      })
      .then((res) => {
        if (active) setQuote(res);
      })
      .catch((err) => {
        if (active) {
          setQuote(null);
          setQuoteError(err?.response?.data?.message || 'Unable to price these dates');
        }
      })
      .finally(() => {
        if (active) setQuoting(false);
      });

    return () => {
      active = false;
    };
  }, [
    branch?._id,
    roomType?._id,
    ratePlanId,
    checkInStr,
    checkOutStr,
    adults,
    children,
    promoCode,
  ]);

  if (isLoading) {
    return (
      <Section variant="ivory">
        <Skeleton className="h-96 w-full" />
      </Section>
    );
  }

  if (isError || !roomType) {
    return (
      <Section variant="ivory">
        <ErrorState
          title="Suite unavailable"
          description="We could not locate this suite category."
          onRetry={refetch}
        />
      </Section>
    );
  }

  const rawImages = roomType.images?.length ? roomType.images : [resolveRoomImage(roomType)];
  const gallery =
    rawImages.length >= 3
      ? rawImages
      : [
          ...rawImages,
          { url: CURATED_MEDIA.brandStatement.url, alt: `${roomType.name} architectural salon` },
          {
            url: CURATED_MEDIA.spaSanctuary.url,
            alt: `${branch?.name || 'Residence'} thermal lounge`,
          },
        ];

  const currency = branch?.currency || 'USD';

  const handleReserveClick = () => {
    if (!checkInStr || !checkOutStr || checkOutStr <= checkInStr) {
      toast.error('Please choose valid check-in and check-out dates.');
      return;
    }
    clearHold();
    setSelection({
      branchId: String(branch._id),
      roomTypeId: String(roomType._id),
      ratePlanId: ratePlanId || null,
      checkIn: checkInStr,
      checkOut: checkOutStr,
      adults: Number(adults) || 2,
      children: Number(children) || 0,
      quantity: 1,
      promoCode: promoCode.trim(),
    });
    navigate('/book/room');
  };

  return (
    <>
      <Seo
        title={`${roomType.name} — ${branch?.name || 'LuxuryStay'}`}
        description={
          roomType.description ||
          `${roomType.name} (${roomType.sizeSqm} m², ${roomType.bedConfig}) at ${branch?.name}.`
        }
        image={gallery[0]?.url}
        path={`/rooms/${roomType.slug || roomType._id}`}
      />

      <Section variant="ivory" className="py-10 md:py-16">
        <Breadcrumbs
          items={[
            { label: 'Home', to: '/' },
            { label: 'Suites & Villas', to: '/rooms' },
            { label: roomType.name },
          ]}
          className="mb-6"
        />

        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-ink">
              {branch?.name}
            </p>
            <h1 className="font-serif text-4xl font-medium tracking-tight text-ink md:text-5xl">
              {roomType.name}
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-4 text-sm text-slate">
              <span className="inline-flex items-center gap-1.5">
                <BedDouble className="h-4 w-4 text-gold" strokeWidth={1.5} />
                {roomType.bedConfig}
              </span>
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Maximize2 className="h-4 w-4 text-gold" strokeWidth={1.5} />
                {roomType.sizeSqm} m&sup2;
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-4 w-4 text-gold" strokeWidth={1.5} />
                Up to {roomType.maxOccupancy} Guest{roomType.maxOccupancy === 1 ? '' : 's'} (
                {roomType.maxAdults} Adult{roomType.maxAdults === 1 ? '' : 's'},{' '}
                {roomType.maxChildren} Child{roomType.maxChildren === 1 ? '' : 'ren'})
              </span>
            </div>
          </div>
          <div className="text-left md:text-right">
            <span className="block text-xs text-slate">Starting Nightly Rate</span>
            <span className="tabular-nums font-serif text-3xl font-semibold text-ink">
              {formatMoney(roomType.baseRateMinor, currency)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
          <button
            type="button"
            onClick={() => setLightboxIdx(0)}
            aria-label="Open suite gallery"
            data-testid="room-gallery-primary"
            className="group overflow-hidden rounded-[var(--radius-card)] border border-line text-left md:col-span-8"
          >
            <LuxuryImage
              src={gallery[0].url}
              alt={gallery[0].alt || roomType.name}
              loading="eager"
              hoverZoom
              aspectClassName="aspect-[16/10]"
            />
          </button>
          <div className="grid grid-cols-2 gap-4 md:col-span-4 md:grid-cols-1">
            {gallery.slice(1, 3).map((img, idx) => (
              <button
                key={`${img.url}-${idx}`}
                type="button"
                onClick={() => setLightboxIdx(idx + 1)}
                aria-label={`Open gallery photo ${idx + 2}`}
                className="group relative overflow-hidden rounded-[var(--radius-card)] border border-line text-left"
              >
                <LuxuryImage
                  src={img.url}
                  alt={img.alt || `${roomType.name} view ${idx + 2}`}
                  loading="eager"
                  hoverZoom
                  aspectClassName="aspect-[16/9]"
                />
                {idx === 1 && gallery.length > 3 && (
                  <span className="absolute right-3 bottom-3 rounded-full bg-ink/80 px-3 py-1 text-xs font-medium text-ivory">
                    +{gallery.length - 3} Photos
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="space-y-10 lg:col-span-8">
            <div>
              <h2 className="font-serif text-3xl font-medium text-ink">Suite Overview</h2>
              <p className="mt-3 text-base leading-relaxed text-slate">
                {roomType.description ||
                  `Designed with natural timber joinery, bespoke bedding (${roomType.bedConfig}), and ${roomType.sizeSqm} square meters of serene living space${roomType.view ? ` overlooking ${roomType.view}` : ''}.`}
              </p>
            </div>

            {roomType.amenities?.length > 0 && (
              <div>
                <h2 className="font-serif text-2xl font-medium text-ink">In-Suite Amenities</h2>
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {roomType.amenities.map((amenity) => (
                    <div
                      key={amenity._id}
                      className="flex items-center gap-3 rounded-[var(--radius-control)] border border-line bg-white px-4 py-3 text-sm text-ink"
                    >
                      <Sparkles className="h-4 w-4 shrink-0 text-gold" strokeWidth={1.5} />
                      <span>{amenity.name}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {ratePlans.length > 0 && (
              <div>
                <h2 className="font-serif text-2xl font-medium text-ink">Available Rate Plans</h2>
                <div className="mt-4 space-y-3">
                  {ratePlans.map((plan) => (
                    <Card key={plan._id} className="p-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="font-serif text-xl font-medium text-ink">{plan.name}</h3>
                            <Badge variant={plan.refundable ? 'success' : 'warning'}>
                              {plan.refundable ? 'Free Cancellation Eligible' : 'Non-Refundable'}
                            </Badge>
                          </div>
                          <p className="mt-1.5 text-sm text-slate">
                            {plan.description ||
                              plan.policyTemplate?.description ||
                              `Meal plan: ${plan.mealPlan}.`}
                          </p>
                        </div>
                        <Button
                          variant={String(plan._id) === ratePlanId ? 'primary' : 'secondary'}
                          size="sm"
                          onClick={() => setRatePlanId(String(plan._id))}
                        >
                          {String(plan._id) === ratePlanId ? (
                            <>
                              <Check className="h-3.5 w-3.5" strokeWidth={2} /> Selected
                            </>
                          ) : (
                            'Select Plan'
                          )}
                        </Button>
                      </div>
                    </Card>
                  ))}
                </div>
              </div>
            )}

            <div>
              <h2 className="font-serif text-2xl font-medium text-ink">Property Policies</h2>
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Card className="p-5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                    <Clock className="h-4 w-4 text-gold" strokeWidth={1.5} />
                    Arrival &amp; Departure
                  </div>
                  <p className="mt-2 text-sm text-slate">
                    Check-in opens at {branch?.checkInTime || '14:00'}. Check-out is until{' '}
                    {branch?.checkOutTime || '12:00'}.
                  </p>
                </Card>
                <Card className="p-5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                    <ShieldCheck className="h-4 w-4 text-gold" strokeWidth={1.5} />
                    Cancellation &amp; Deposit
                  </div>
                  <p className="mt-2 text-sm text-slate">
                    {policies[0]?.description ||
                      'Flexible cancellation up to 24 hours before arrival unless booking a Non-Refundable Saver plan.'}
                  </p>
                </Card>
              </div>
            </div>

            <div>
              <h2 className="mb-4 font-serif text-2xl font-medium text-ink">Guest Reviews</h2>
              <TestimonialCarousel testimonials={reviews} />
            </div>
          </div>

          <div className="lg:col-span-4">
            <Card className="sticky top-24">
              <CardHeader
                title="Reserve This Suite"
                subtitle={`${branch?.name} · Best direct rate`}
              />
              <CardBody className="space-y-4">
                <DateRangePicker
                  label="Stay Dates"
                  value={dateRange}
                  minDate={new Date()}
                  onChange={setDateRange}
                />

                <div className="grid grid-cols-2 gap-3">
                  <Select
                    label="Adults"
                    value={adults}
                    onChange={(e) => setAdults(e.target.value)}
                    options={Array.from({ length: roomType.maxAdults || 2 }, (_, i) => ({
                      value: String(i + 1),
                      label: `${i + 1} Adult${i > 0 ? 's' : ''}`,
                    }))}
                  />
                  <Select
                    label="Children"
                    value={children}
                    onChange={(e) => setChildren(e.target.value)}
                    options={Array.from({ length: (roomType.maxChildren ?? 1) + 1 }, (_, i) => ({
                      value: String(i),
                      label: `${i} Child${i === 1 ? '' : 'ren'}`,
                    }))}
                  />
                </div>

                {ratePlans.length > 0 && (
                  <Select
                    label="Rate Plan"
                    value={ratePlanId}
                    onChange={(e) => setRatePlanId(e.target.value)}
                    options={ratePlans.map((p) => ({ value: String(p._id), label: p.name }))}
                  />
                )}

                <Input
                  label="Promo Code (Optional)"
                  placeholder="Enter privilege code"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                />

                {quoting ? (
                  <Skeleton className="h-16 w-full" />
                ) : quoteError ? (
                  <p role="alert" className="text-xs font-medium text-danger">
                    {quoteError}
                  </p>
                ) : quote ? (
                  <div className="rounded-[var(--radius-control)] border border-line bg-ivory p-4 text-sm">
                    <div className="flex justify-between text-slate">
                      <span>{quote.nights} nights total (incl. taxes)</span>
                      <span className="tabular-nums font-serif text-xl font-semibold text-ink">
                        {formatMoney(quote.totals.grandTotalMinor, currency)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate">
                      Deposit due now: {formatMoney(quote.depositDueMinor, currency)}
                    </p>
                  </div>
                ) : null}

                <Button
                  size="lg"
                  className="w-full"
                  onClick={handleReserveClick}
                  data-testid="room-detail-reserve-btn"
                >
                  Reserve This Suite
                </Button>
              </CardBody>
            </Card>
          </div>
        </div>
      </Section>

      {lightboxIdx !== null && (
        <RoomLightboxModal
          images={gallery}
          activeIndex={lightboxIdx}
          onIndexChange={setLightboxIdx}
          onClose={() => setLightboxIdx(null)}
        />
      )}
    </>
  );
}
