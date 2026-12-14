import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, BedDouble, Copy, MapPin, Sparkles, Star, Users } from 'lucide-react';
import { Badge } from '../../../shared/components/Badges.jsx';
import { Button } from '../../../shared/components/Button.jsx';
import { EmptyState, ErrorState, Skeleton } from '../../../shared/components/Feedback.jsx';
import { Section } from '../../../shared/components/Layout.jsx';
import { LuxuryImage } from '../../../shared/components/LuxuryImage.jsx';
import { Card, CardBody } from '../../../shared/components/Overlays.jsx';
import {
  CountUp,
  ImageReveal,
  Reveal,
  RevealItem,
  RevealStagger,
} from '../../../shared/motion/index.js';
import {
  CURATED_MEDIA,
  EXPERIENCE_PILLARS,
  resolveBranchImage,
  resolveRoomImage,
  unsplashSrcSet,
} from '../../../shared/constants/media.js';
import { formatMoney } from '../../../shared/utils/format.js';
import { TestimonialCarousel } from '../components/TestimonialCarousel.jsx';

export default function HomeShowcaseSections({
  branches = [],
  signatureRooms = [],
  testimonials = [],
  metrics = {
    roomsCount: 0,
    citiesCount: 0,
    branchesCount: 0,
    averageRating: 0,
    reviewCount: 0,
  },
  publicPromos = [],
  rateOffers = [],
  loadingHighlights = false,
  highlightsError = false,
  refetchHighlights,
  loadingOffers = false,
}) {
  const navigate = useNavigate();

  const copyPromo = async (code) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    const { toast } = await import('sonner');
    toast.success(`Offer code ${code} copied to your clipboard.`);
  };

  return (
    <>
      <Section variant="ivory">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <Reveal>
              <div className="mb-3 flex items-center gap-2.5">
                <span className="h-px w-6 bg-gold" aria-hidden="true" />
                <span className="text-xs font-semibold uppercase tracking-[0.16em] text-ink">
                  Our Philosophy
                </span>
              </div>
              <h2 className="font-serif text-3xl font-medium tracking-tight text-ink md:text-5xl">
                Designed around stillness, warm limestone, and attentive grace.
              </h2>
              <p className="mt-5 text-base leading-relaxed text-slate">
                Every LuxuryStay property reflects its city - from the waterfront marina in Dubai to
                coastal Seaview in Karachi and heritage courtyards in Lahore. Expect quiet rooms,
                dependable service, and attentive concierge support from check-in to departure.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link to="/about">
                  <Button
                    variant="secondary"
                    rightIcon={<ArrowRight className="h-4 w-4" strokeWidth={1.5} />}
                  >
                    Explore Our Story
                  </Button>
                </Link>
                <Link to="/branches">
                  <Button variant="ghost">View All Destinations</Button>
                </Link>
              </div>
            </Reveal>
          </div>
          <div className="lg:col-span-6">
            <ImageReveal
              src={CURATED_MEDIA.brandStatement.url}
              srcSet={unsplashSrcSet(CURATED_MEDIA.brandStatement.url, [480, 800, 1080])}
              sizes="(max-width: 1024px) 100vw, 50vw"
              alt={CURATED_MEDIA.brandStatement.alt}
              className="aspect-[4/3]"
            />
          </div>
        </div>
      </Section>

      <Section
        variant="sand"
        eyebrow="Accommodations"
        title="Signature Suites & Residences"
        subtitle="Tailored proportions, tactile natural linens, and private terraces curated across our destinations."
      >
        {highlightsError ? (
          <ErrorState
            title="Unable to load signature suites"
            description="Please refresh to inspect our current suite collection."
            onRetry={refetchHighlights}
          />
        ) : loadingHighlights ? (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <Skeleton key={n} className="h-96 w-full" />
            ))}
          </div>
        ) : signatureRooms.length === 0 ? (
          <EmptyState
            icon={BedDouble}
            title="Suite portfolio preparing"
            description="Our properties are refreshing seasonal suite collections. Check back shortly."
          />
        ) : (
          <RevealStagger className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {signatureRooms.map((rt) => {
              const photo = resolveRoomImage(rt);
              const currency = rt.branch?.currency || 'USD';
              return (
                <RevealItem key={rt._id}>
                  <Link
                    to={`/rooms/${rt.slug || rt._id}?branchId=${rt.branch?._id || ''}`}
                    className="group block h-full"
                    data-testid={`signature-room-${rt.code}`}
                  >
                    <Card interactive className="flex h-full flex-col overflow-hidden">
                      <LuxuryImage
                        src={photo.url}
                        alt={photo.alt}
                        hoverZoom
                        aspectClassName="aspect-[4/3]"
                      />
                      <CardBody className="flex flex-1 flex-col justify-between gap-4">
                        <div>
                          <div className="mb-1.5 flex items-center justify-between gap-2 text-xs text-slate">
                            <span className="font-medium uppercase tracking-[0.12em]">
                              {rt.branch?.name || 'LuxuryStay'}
                            </span>
                            <span className="tabular-nums">{rt.sizeSqm} m&sup2;</span>
                          </div>
                          <h3 className="font-serif text-2xl font-medium text-ink transition-colors group-hover:text-gold">
                            {rt.name}
                          </h3>
                          <p className="mt-2 line-clamp-2 text-sm text-slate">
                            {rt.description ||
                              `${rt.bedConfig} accommodating up to ${rt.maxOccupancy} guests.`}
                          </p>
                        </div>

                        <div className="flex items-center justify-between border-t border-line pt-4">
                          <div>
                            <span className="block text-xs text-slate">From</span>
                            <span className="tabular-nums font-serif text-xl font-semibold text-ink">
                              {formatMoney(rt.baseRateMinor, currency)}
                            </span>
                            <span className="text-xs text-slate"> / night</span>
                          </div>
                          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-ink group-hover:text-gold">
                            Inspect Suite
                            <ArrowRight
                              className="h-4 w-4 transition-transform group-hover:translate-x-1"
                              strokeWidth={1.5}
                            />
                          </span>
                        </div>
                      </CardBody>
                    </Card>
                  </Link>
                </RevealItem>
              );
            })}
          </RevealStagger>
        )}

        <div className="mt-10 text-center">
          <Link to="/rooms">
            <Button variant="secondary" size="lg">
              Browse All Suites &amp; Villas
            </Button>
          </Link>
        </div>
      </Section>

      <Section
        variant="ivory"
        eyebrow="The Stay Experience"
        title="Dining, Thermal Wellness & Private Arrivals"
        subtitle="Thoughtful rituals beyond the threshold, fulfilled seamlessly by our property teams."
      >
        <RevealStagger className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {EXPERIENCE_PILLARS.map((pillar) => (
            <RevealItem key={pillar.key}>
              <Link to={pillar.href} className="group block h-full">
                <Card interactive className="flex h-full flex-col overflow-hidden">
                  <LuxuryImage
                    src={pillar.image.url}
                    alt={pillar.image.alt}
                    hoverZoom
                    aspectClassName="aspect-[16/10]"
                  />
                  <CardBody className="flex flex-1 flex-col justify-between">
                    <div>
                      <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-ink">
                        {pillar.eyebrow}
                      </p>
                      <h3 className="font-serif text-2xl font-medium text-ink">{pillar.title}</h3>
                      <p className="mt-2 text-sm leading-relaxed text-slate">
                        {pillar.description}
                      </p>
                    </div>
                    <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-ink group-hover:text-gold">
                      Discover
                      <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
                    </span>
                  </CardBody>
                </Card>
              </Link>
            </RevealItem>
          ))}
        </RevealStagger>
      </Section>

      <Section variant="navy" className="py-16 md:py-24">
        <div className="grid grid-cols-2 gap-8 text-center md:grid-cols-4">
          <Reveal>
            <p className="font-serif text-4xl font-semibold text-ivory md:text-5xl">
              <CountUp value={metrics.roomsCount} />
            </p>
            <p className="mt-2 text-xs font-semibold uppercase tracking-[0.16em] text-gold-light">
              Curated Suites &amp; Rooms
            </p>
          </Reveal>
          <Reveal delay={0.08}>
            <p className="font-serif text-4xl font-semibold text-ivory md:text-5xl">
              <CountUp value={metrics.citiesCount} />
            </p>
            <p className="mt-2 text-xs font-semibold uppercase tracking-[0.16em] text-gold-light">
              Iconic Cities
            </p>
          </Reveal>
          <Reveal delay={0.16}>
            <p className="font-serif text-4xl font-semibold text-ivory md:text-5xl">
              <CountUp value={metrics.branchesCount} />
            </p>
            <p className="mt-2 text-xs font-semibold uppercase tracking-[0.16em] text-gold-light">
              Flagship Residences
            </p>
          </Reveal>
          <Reveal delay={0.24}>
            <p className="font-serif text-4xl font-semibold text-ivory md:text-5xl">
              {metrics.reviewCount > 0 ? (
                <CountUp
                  value={Math.round(metrics.averageRating * 10)}
                  formatter={(v) => `${(v / 10).toFixed(1)} / 5`}
                />
              ) : (
                '5.0 / 5'
              )}
            </p>
            <p className="mt-2 text-xs font-semibold uppercase tracking-[0.16em] text-gold-light">
              {metrics.reviewCount > 0
                ? `Guest Rating (${metrics.reviewCount} reviews)`
                : 'Service Standard'}
            </p>
          </Reveal>
        </div>
      </Section>

      <Section
        variant="sand"
        eyebrow="Seasonal Privileges"
        title="Featured Offers & Advance Savings"
        subtitle="Complimentary culinary credits, extended-stay reductions, and public promotional codes."
      >
        {loadingOffers ? (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <Skeleton key={n} className="h-48 w-full" />
            ))}
          </div>
        ) : publicPromos.length === 0 && rateOffers.length === 0 ? (
          <EmptyState
            icon={Sparkles}
            title="Seasonal privileges updating"
            description="Check our flexible and Bed & Breakfast rate plans directly in availability search."
            actionLabel="Search Availability"
            onAction={() => navigate('/availability')}
          />
        ) : (
          <RevealStagger className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {publicPromos.slice(0, 3).map((promo) => (
              <RevealItem key={promo._id}>
                <Card className="flex h-full flex-col justify-between p-6">
                  <div>
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <Badge variant="gold">Promo Code</Badge>
                      <span className="text-xs text-slate">
                        {promo.branch?.name || 'All Residences'}
                      </span>
                    </div>
                    <h3 className="font-serif text-2xl font-medium text-ink">
                      {promo.discountType === 'Percent'
                        ? `${promo.discountValue}% Off Your Stay`
                        : `${formatMoney(promo.discountValue, promo.branch?.currency || 'USD')} Privilege`}
                    </h3>
                    <p className="mt-2 text-sm text-slate">
                      {promo.description ||
                        `Minimum stay ${promo.minNights || 1} night(s). Apply during availability search.`}
                    </p>
                  </div>

                  <div className="mt-5 flex items-center justify-between gap-2 border-t border-line pt-4">
                    <code className="rounded-[var(--radius-control)] border border-line bg-ivory px-3 py-1.5 text-sm font-semibold tracking-wider text-ink">
                      {promo.code}
                    </code>
                    <div className="flex gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => copyPromo(promo.code)}
                        leftIcon={<Copy className="h-3.5 w-3.5" strokeWidth={1.5} />}
                      >
                        Copy
                      </Button>
                      <Link to={`/availability?promoCode=${encodeURIComponent(promo.code)}`}>
                        <Button size="sm">Apply</Button>
                      </Link>
                    </div>
                  </div>
                </Card>
              </RevealItem>
            ))}

            {publicPromos.length < 3 &&
              rateOffers.slice(0, 3 - publicPromos.length).map((rule) => (
                <RevealItem key={rule._id}>
                  <Card className="flex h-full flex-col justify-between p-6">
                    <div>
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <Badge variant="neutral">{rule.offerCategory || rule.ruleType}</Badge>
                        <span className="text-xs text-slate">
                          {rule.branch?.name || 'Property Offer'}
                        </span>
                      </div>
                      <h3 className="font-serif text-2xl font-medium text-ink">{rule.name}</h3>
                      <p className="mt-2 text-sm text-slate">
                        Automatic saving of{' '}
                        {rule.adjustmentType === 'Percent'
                          ? `${Math.abs(rule.adjustmentValue)}%`
                          : formatMoney(
                              Math.abs(rule.adjustmentValue),
                              rule.branch?.currency || 'USD'
                            )}{' '}
                        applied seamlessly on eligible dates.
                      </p>
                    </div>
                    <div className="mt-5 border-t border-line pt-4">
                      <Link to="/availability">
                        <Button variant="secondary" size="sm" className="w-full">
                          Check Eligible Dates
                        </Button>
                      </Link>
                    </div>
                  </Card>
                </RevealItem>
              ))}
          </RevealStagger>
        )}
      </Section>

      <Section
        variant="ivory"
        eyebrow="Guest Reflections"
        title="Words from Recent Guests"
        subtitle="Published reflections shared following confirmed stays across our residences."
      >
        <TestimonialCarousel testimonials={testimonials} />
      </Section>

      <Section
        variant="sand"
        eyebrow="Destinations"
        title="Our Residences"
        subtitle="Explore our city sanctuaries, coastal retreats, and alpine escapes."
      >
        {loadingHighlights ? (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {[1, 2].map((n) => (
              <Skeleton key={n} className="h-80 w-full" />
            ))}
          </div>
        ) : (
          <RevealStagger className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {branches.map((b) => {
              const photo = resolveBranchImage(b);
              return (
                <RevealItem key={b._id}>
                  <Link to={`/branches/${b.slug || b._id}`} className="group block h-full">
                    <Card interactive className="flex h-full flex-col overflow-hidden">
                      <LuxuryImage
                        src={photo.url}
                        alt={photo.alt}
                        hoverZoom
                        aspectClassName="aspect-[16/9]"
                      />
                      <CardBody className="flex flex-1 flex-col justify-between">
                        <div>
                          <div className="mb-2 flex items-center justify-between gap-2 text-xs text-slate">
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                              {b.address?.city}, {b.address?.country}
                            </span>
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Star className="h-3.5 w-3.5 fill-gold text-gold" strokeWidth={1.5} />
                              {b.starRating}-Star
                            </span>
                          </div>
                          <h3 className="font-serif text-2xl font-medium text-ink group-hover:text-gold">
                            {b.name}
                          </h3>
                          <p className="mt-2 line-clamp-2 text-sm text-slate">
                            {b.description ||
                              `Check-in from ${b.checkInTime || '14:00'} · Check-out until ${b.checkOutTime || '12:00'}.`}
                          </p>
                        </div>
                        <div className="mt-5 flex items-center justify-between border-t border-line pt-4 text-sm font-medium text-ink">
                          <span>View Residence</span>
                          <ArrowRight
                            className="h-4 w-4 transition-transform group-hover:translate-x-1"
                            strokeWidth={1.5}
                          />
                        </div>
                      </CardBody>
                    </Card>
                  </Link>
                </RevealItem>
              );
            })}
          </RevealStagger>
        )}
      </Section>

      <Section variant="navy" className="py-20 text-center">
        <Reveal>
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-gold-light">
            Direct Reservations
          </p>
          <h2 className="mx-auto max-w-2xl font-serif text-3xl font-medium text-ivory md:text-5xl">
            Reserve Directly for Priority Suite Preferences &amp; Flexible Terms
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-sand/85">
            Transparent seasonal rates, real-time suite holds, and personalised arrival arrangements
            prepared by our resident concierge team.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-4">
            <Link to="/availability">
              <Button size="lg" leftIcon={<Users className="h-4 w-4" strokeWidth={1.5} />}>
                Check Availability
              </Button>
            </Link>
            <Link to="/contact">
              <Button
                variant="secondary"
                size="lg"
                className="border-gold-light/60 text-ivory hover:bg-ivory/10"
              >
                Speak With Concierge
              </Button>
            </Link>
          </div>
        </Reveal>
      </Section>
    </>
  );
}
