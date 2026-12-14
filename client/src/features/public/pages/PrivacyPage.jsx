import { Card, Section, Seo } from '../../../shared/components/index.js';
import { PRIVACY_SECTIONS } from '../../../shared/constants/media.js';

export default function PrivacyPage() {
  return (
    <>
      <Seo
        title="Privacy Policy"
        description="How LuxuryStay Hospitality protects guest contact details, ID verification, consent records, and demo payment privacy."
        path="/privacy"
      />
      <Section variant="sand" className="py-14 md:py-20">
        <div className="max-w-2xl">
          <div className="mb-3 flex items-center gap-2.5">
            <span className="h-px w-6 bg-gold" aria-hidden="true" />
            <span className="text-xs font-semibold uppercase tracking-[0.16em] text-ink">
              Legal &amp; Trust
            </span>
          </div>
          <h1 className="font-serif text-4xl font-medium text-ink md:text-6xl">Privacy Policy</h1>
          <p className="mt-3 text-sm text-slate">
            Effective December 2026 · LuxuryStay Hospitality
          </p>
        </div>
      </Section>

      <Section variant="ivory" className="py-14 md:py-20">
        <div className="mx-auto max-w-3xl space-y-6">
          {PRIVACY_SECTIONS.map((sec) => (
            <Card key={sec.title} className="p-6">
              <h2 className="font-serif text-2xl font-medium text-ink">{sec.title}</h2>
              <p className="mt-3 text-sm leading-relaxed text-slate">{sec.body}</p>
            </Card>
          ))}
        </div>
      </Section>
    </>
  );
}
