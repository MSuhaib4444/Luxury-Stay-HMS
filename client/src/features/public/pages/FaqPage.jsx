import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import { Card, Section, Seo } from '../../../shared/components/index.js';
import { ENTRANCE_EASE } from '../../../shared/motion/index.js';
import { FAQ_ITEMS } from '../../../shared/constants/media.js';

export default function FaqPage() {
  const [openIndex, setOpenIndex] = useState(0);
  const prefersReduced = useReducedMotion();

  return (
    <>
      <Seo
        title="Frequently Asked Questions"
        description="Answers on check-in hours, inventory holds, guest checkout, cancellations, and simulated card verification."
        path="/faq"
      />

      <Section variant="sand" className="py-14 md:py-20">
        <div className="max-w-2xl">
          <div className="mb-3 flex items-center gap-2.5">
            <span className="h-px w-6 bg-gold" aria-hidden="true" />
            <span className="text-xs font-semibold uppercase tracking-[0.16em] text-ink">
              Guest Information
            </span>
          </div>
          <h1 className="font-serif text-4xl font-medium tracking-tight text-ink md:text-6xl">
            Frequently Asked Questions
          </h1>
          <p className="mt-4 text-base text-slate">
            Clear answers regarding stays, reservations, arrival times, and payment policies.
          </p>
        </div>
      </Section>

      <Section variant="ivory" className="py-14 md:py-20">
        <div className="mx-auto max-w-3xl space-y-3">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openIndex === idx;
            const panelId = `faq-panel-${idx}`;
            return (
              <Card key={item.question} className="overflow-hidden">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => setOpenIndex(isOpen ? -1 : idx)}
                  className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left hover:bg-ivory/60"
                >
                  <div>
                    <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-slate">
                      {item.category}
                    </span>
                    <span className="mt-1 block font-serif text-xl font-medium text-ink">
                      {item.question}
                    </span>
                  </div>
                  <ChevronDown
                    className={`h-5 w-5 shrink-0 text-gold transition-transform duration-300 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      id={panelId}
                      initial={prefersReduced ? false : { opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={prefersReduced ? undefined : { opacity: 0, height: 0 }}
                      transition={{ duration: 0.28, ease: ENTRANCE_EASE }}
                      className="overflow-hidden"
                    >
                      <div className="border-t border-line px-6 py-4 text-sm leading-relaxed text-slate">
                        {item.answer}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </Card>
            );
          })}
        </div>
      </Section>
    </>
  );
}
