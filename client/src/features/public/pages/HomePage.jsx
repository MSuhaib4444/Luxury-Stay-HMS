import { Suspense, lazy, useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Container } from '../../../shared/components/Layout.jsx';
import { Seo } from '../../../shared/components/Seo.jsx';
import { BRAND_COPY, CURATED_MEDIA } from '../../../shared/constants/media.js';
import { publicApi } from '../api/publicApi.js';
import { AvailabilitySearchBar } from '../components/AvailabilitySearchBar.jsx';

const HomeShowcaseSections = lazy(() => import('./HomeShowcaseSections.jsx'));

export default function HomePage() {
  const heroBgRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return undefined;

    let frameId = null;
    const onScroll = () => {
      if (frameId !== null) return;
      frameId = requestAnimationFrame(() => {
        frameId = null;
        if (!heroBgRef.current) return;
        const y = Math.min(32, Math.max(0, window.scrollY * 0.08));
        heroBgRef.current.style.transform = `translate3d(0, ${y}px, 0)`;
      });
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frameId !== null) cancelAnimationFrame(frameId);
    };
  }, []);

  const {
    data: highlights,
    isLoading: loadingHighlights,
    isError: highlightsError,
    refetch: refetchHighlights,
  } = useQuery({
    queryKey: ['public-highlights'],
    queryFn: publicApi.getHighlights,
  });

  const { data: offersData, isLoading: loadingOffers } = useQuery({
    queryKey: ['public-offers'],
    queryFn: publicApi.getOffers,
  });

  const branches = highlights?.branches || [];
  const signatureRooms = highlights?.signatureRoomTypes || [];
  const testimonials = highlights?.testimonials || [];
  const metrics = highlights?.metrics || {
    roomsCount: 0,
    citiesCount: 0,
    branchesCount: 0,
    averageRating: 0,
    reviewCount: 0,
  };

  const publicPromos = offersData?.promoCodes || [];
  const rateOffers = offersData?.rateRules || [];

  return (
    <>
      <Seo
        title="LuxuryStay Hospitality - Suites & Properties"
        description={BRAND_COPY.seoDescription}
        path="/"
      />

      <section className="relative flex min-h-[88vh] items-end overflow-hidden bg-navy pt-28 pb-16 text-ivory md:min-h-screen md:pb-24">
        <div className="absolute inset-0 overflow-hidden">
          <div ref={heroBgRef} className="h-full w-full will-change-transform">
            <picture className="block h-full w-full">
              <source media="(max-width: 767px)" srcSet="/media/hero-lobby-640.webp" />
              <img
                src={CURATED_MEDIA.heroLobby.url}
                alt={CURATED_MEDIA.heroLobby.alt}
                loading="eager"
                fetchPriority="high"
                className="hero-zoom h-full w-full object-cover"
              />
            </picture>
          </div>
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-b from-ink/80 via-ink/50 to-ink/85"
          />
        </div>

        <Container className="relative z-10 w-full">
          <div className="max-w-3xl">
            <div className="mb-4 flex items-center gap-3">
              <span className="h-px w-8 bg-gold-light" aria-hidden="true" />
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gold-light">
                {BRAND_COPY.name}
              </p>
            </div>
            <h1 className="font-serif text-4xl font-medium leading-[1.05] tracking-tight text-ivory sm:text-6xl lg:text-7xl">
              <span className="block overflow-hidden">
                <span className="hero-line-1">Thoughtful Stays</span>
              </span>{' '}
              <span className="block overflow-hidden">
                <span className="hero-line-2">&amp; Warm Hospitality</span>
              </span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-sand/90 sm:text-lg">
              {BRAND_COPY.tagline} {BRAND_COPY.checkInNote}.
            </p>
          </div>

          <div className="mt-8 md:mt-10">
            <AvailabilitySearchBar branches={branches} variant="floating" />
          </div>
        </Container>
      </section>

      <Suspense fallback={<div className="min-h-[600px] bg-ivory" aria-hidden="true" />}>
        <HomeShowcaseSections
          branches={branches}
          signatureRooms={signatureRooms}
          testimonials={testimonials}
          metrics={metrics}
          publicPromos={publicPromos}
          rateOffers={rateOffers}
          loadingHighlights={loadingHighlights}
          highlightsError={highlightsError}
          refetchHighlights={refetchHighlights}
          loadingOffers={loadingOffers}
        />
      </Suspense>
    </>
  );
}
