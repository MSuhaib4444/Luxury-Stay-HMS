import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { BRAND_COPY, CURATED_MEDIA } from '../../../shared/constants/media.js';
import { PageTransition, Reveal } from '../../../shared/motion/index.js';

export function AuthSplitShell({
  eyebrow = 'LuxuryStay Hospitality',
  title,
  subtitle,
  children,
  footer,
}) {
  return (
    <PageTransition>
      <div className="grid min-h-screen grid-cols-1 bg-ivory lg:grid-cols-12">
        <aside className="relative hidden overflow-hidden bg-navy lg:col-span-6 lg:flex lg:flex-col lg:justify-between">
          <img
            src={CURATED_MEDIA.heroLobby.url}
            alt={CURATED_MEDIA.heroLobby.alt}
            className="absolute inset-0 h-full w-full object-cover opacity-55"
          />
          <div className="relative z-10 p-10">
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-xs font-medium uppercase tracking-[0.16em] text-gold-light hover:text-ivory"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
              Return to Hotel
            </Link>
          </div>
          <div className="relative z-10 bg-navy/85 p-10 backdrop-blur-[2px]">
            <p className="eyebrow mb-2 text-gold-light">{BRAND_COPY.name}</p>
            <h2 className="font-serif text-4xl font-medium leading-tight text-ivory">
              {BRAND_COPY.tagline}
            </h2>
            <p className="mt-3 max-w-md text-sm text-sand/85">
              {BRAND_COPY.checkInNote}. Seamless hospitality across every address.
            </p>
          </div>
        </aside>

        <main className="flex flex-col justify-center px-6 py-12 sm:px-12 lg:col-span-6 lg:px-16">
          <div className="mx-auto w-full max-w-md">
            <div className="mb-8 lg:hidden">
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-[0.16em] text-gold"
              >
                <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
                {BRAND_COPY.shortName}
              </Link>
            </div>

            <Reveal y={18}>
              <p className="eyebrow mb-2">{eyebrow}</p>
              <h1 className="font-serif text-4xl font-medium tracking-tight text-ink">{title}</h1>
              {subtitle && <p className="mt-2 text-sm text-slate">{subtitle}</p>}

              <div className="mt-8">{children}</div>
              {footer && (
                <div className="mt-6 border-t border-line pt-5 text-sm text-slate">{footer}</div>
              )}
            </Reveal>
          </div>
        </main>
      </div>
    </PageTransition>
  );
}
