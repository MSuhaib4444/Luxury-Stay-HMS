import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Award, ChevronLeft, ChevronRight, Quote, Star } from 'lucide-react';
import { ENTRANCE_EASE } from '../../../shared/motion/index.js';
import { Badge } from '../../../shared/components/Badges.jsx';
import { EmptyState } from '../../../shared/components/Feedback.jsx';

export function TestimonialCarousel({ testimonials = [] }) {
  const [index, setIndex] = useState(0);
  const prefersReduced = useReducedMotion();

  if (!testimonials.length) {
    return (
      <EmptyState
        icon={Quote}
        title="Guest impressions are published as stays conclude"
        description="Verified reflections from recent stays appear here once reviewed by our hospitality team."
      />
    );
  }

  const safeIndex = index % testimonials.length;
  const active = testimonials[safeIndex];

  const prev = () => setIndex((i) => (i - 1 + testimonials.length) % testimonials.length);
  const next = () => setIndex((i) => (i + 1) % testimonials.length);

  return (
    <div
      data-testid="testimonial-carousel"
      className="relative rounded-[var(--radius-card)] border border-line bg-white p-8 shadow-[var(--shadow-soft)] md:p-12"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <Quote className="h-8 w-8 text-gold" strokeWidth={1.5} aria-hidden="true" />
          {active.isFeatured && (
            <Badge variant="gold">
              <Award className="h-3 w-3" aria-hidden="true" /> Featured Stay
            </Badge>
          )}
        </div>
        <div
          role="img"
          className="flex items-center gap-1"
          aria-label={`Rated ${active.overallRating} out of 5`}
        >
          {Array.from({ length: 5 }).map((_, i) => (
            <Star
              key={i}
              className={`h-4 w-4 ${i < active.overallRating ? 'fill-gold text-gold' : 'text-line'}`}
              strokeWidth={1.5}
              aria-hidden="true"
            />
          ))}
        </div>
      </div>

      <div className="mt-6 min-h-[140px]">
        <AnimatePresence mode="wait">
          <motion.blockquote
            key={active._id}
            initial={prefersReduced ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReduced ? undefined : { opacity: 0, y: -8 }}
            transition={{ duration: 0.35, ease: ENTRANCE_EASE }}
          >
            <p className="font-serif text-2xl font-medium leading-snug text-ink md:text-3xl">
              &ldquo;
              {active.comment || 'An unhurried, attentive sanctuary from arrival to departure.'}
              &rdquo;
            </p>
            {Array.isArray(active.themes) && active.themes.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {active.themes.slice(0, 3).map((theme) => (
                  <Badge key={theme} variant="neutral">
                    {theme}
                  </Badge>
                ))}
              </div>
            )}
            {active.managerResponse?.body && (
              <div className="mt-4 rounded-[var(--radius-input)] border border-line bg-ivory/80 px-4 py-3 text-sm text-slate">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gold">
                  Hospitality Response
                </p>
                <p className="mt-1 leading-relaxed text-ink">{active.managerResponse.body}</p>
              </div>
            )}
            <footer className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-4 text-sm">
              <div>
                <span className="font-semibold text-ink">{active.guestDisplayName}</span>
                {active.branch?.name && (
                  <span className="text-slate"> — Stayed at {active.branch.name}</span>
                )}
              </div>
              {active.recommendScore != null && (
                <span className="text-xs font-medium text-muted tabular-nums">
                  Would recommend: {active.recommendScore}/10
                </span>
              )}
            </footer>
          </motion.blockquote>
        </AnimatePresence>
      </div>

      {testimonials.length > 1 && (
        <div className="mt-6 flex items-center justify-between">
          <div className="flex gap-2" role="tablist" aria-label="Select testimonial">
            {testimonials.map((t, idx) => (
              <button
                key={t._id}
                type="button"
                role="tab"
                aria-selected={idx === safeIndex}
                aria-label={`Show review ${idx + 1}`}
                onClick={() => setIndex(idx)}
                className={`h-2 rounded-full transition-all ${
                  idx === safeIndex ? 'w-7 bg-gold' : 'w-2 bg-line hover:bg-gold/60'
                }`}
              />
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={prev}
              aria-label="Previous testimonial"
              className="rounded-full border border-line p-2 text-ink hover:border-gold hover:bg-sand/50"
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={next}
              aria-label="Next testimonial"
              className="rounded-full border border-line p-2 text-ink hover:border-gold hover:bg-sand/50"
            >
              <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
