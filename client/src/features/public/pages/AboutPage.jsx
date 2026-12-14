import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { Button, Card, Section, Seo } from '../../../shared/components/index.js';
import {
  CountUp,
  ImageReveal,
  Reveal,
  RevealItem,
  RevealStagger,
} from '../../../shared/motion/index.js';
import { ABOUT_PILLARS, CURATED_MEDIA } from '../../../shared/constants/media.js';
import { publicApi } from '../api/publicApi.js';

export default function AboutPage() {
  const { data } = useQuery({
    queryKey: ['public-highlights'],
    queryFn: publicApi.getHighlights,
  });

  const metrics = data?.metrics || {
    roomsCount: 0,
    citiesCount: 0,
    branchesCount: 0,
    averageRating: 0,
    reviewCount: 0,
  };

  return (
    <>
      <Seo
        title="Our Story & Heritage"
        description="Learn about LuxuryStay Hospitality’s philosophy of quiet architecture, attentive service, and regional provenance."
        path="/about"
      />

      <Section variant="sand" className="py-14 md:py-24">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <div className="mb-3 flex items-center gap-2.5">
              <span className="h-px w-6 bg-gold" aria-hidden="true" />
              <span className="text-xs font-semibold uppercase tracking-[0.16em] text-ink">
                Our Story
              </span>
            </div>
            <h1 className="font-serif text-4xl font-medium tracking-tight text-ink md:text-6xl">
              Hospitality Measured in Calm Hours
            </h1>
            <p className="mt-5 text-base leading-relaxed text-slate">
              Founded around an appreciation for daylight, stone architecture, and unhurried
              service, LuxuryStay Hospitality brings independent boutique craft to landmark city and
              coastal residences.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/branches">
                <Button rightIcon={<ArrowRight className="h-4 w-4" strokeWidth={1.5} />}>
                  Explore Residences
                </Button>
              </Link>
              <Link to="/contact">
                <Button variant="secondary">Contact Concierge</Button>
              </Link>
            </div>
          </div>
          <div className="lg:col-span-6">
            <ImageReveal
              src={CURATED_MEDIA.conciergeLounge.url}
              alt={CURATED_MEDIA.conciergeLounge.alt}
              loading="eager"
              className="aspect-[4/3]"
            />
          </div>
        </div>
      </Section>

      <Section variant="ivory" eyebrow="Principles" title="What Guides Every Property">
        <RevealStagger className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {ABOUT_PILLARS.map((pillar) => (
            <RevealItem key={pillar.title}>
              <Card className="h-full p-6">
                <h2 className="font-serif text-2xl font-medium text-ink">{pillar.title}</h2>
                <p className="mt-3 text-sm leading-relaxed text-slate">{pillar.description}</p>
              </Card>
            </RevealItem>
          ))}
        </RevealStagger>
      </Section>

      <Section variant="navy" className="py-16">
        <div className="grid grid-cols-2 gap-8 text-center md:grid-cols-4">
          <Reveal>
            <p className="font-serif text-4xl font-semibold text-ivory">
              <CountUp value={metrics.branchesCount} />
            </p>
            <p className="mt-2 text-xs uppercase tracking-[0.16em] text-gold-light">Residences</p>
          </Reveal>
          <Reveal delay={0.08}>
            <p className="font-serif text-4xl font-semibold text-ivory">
              <CountUp value={metrics.citiesCount} />
            </p>
            <p className="mt-2 text-xs uppercase tracking-[0.16em] text-gold-light">Cities</p>
          </Reveal>
          <Reveal delay={0.16}>
            <p className="font-serif text-4xl font-semibold text-ivory">
              <CountUp value={metrics.roomsCount} />
            </p>
            <p className="mt-2 text-xs uppercase tracking-[0.16em] text-gold-light">Suites</p>
          </Reveal>
          <Reveal delay={0.24}>
            <p className="font-serif text-4xl font-semibold text-ivory">
              {metrics.reviewCount > 0 ? (
                <CountUp
                  value={Math.round(metrics.averageRating * 10)}
                  formatter={(v) => `${(v / 10).toFixed(1)} / 5`}
                />
              ) : (
                '5.0 / 5'
              )}
            </p>
            <p className="mt-2 text-xs uppercase tracking-[0.16em] text-gold-light">Guest Rating</p>
          </Reveal>
        </div>
      </Section>
    </>
  );
}
