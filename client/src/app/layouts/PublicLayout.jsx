import { Suspense, lazy, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { Button } from '../../shared/components/Button.jsx';
import { CookieBanner } from '../../shared/components/CookieBanner.jsx';
import { MaintenanceBanner } from '../../shared/components/MaintenanceBanner.jsx';
import { Input } from '../../shared/components/FormControls.jsx';
import { Container } from '../../shared/components/Layout.jsx';
import { useHeaderScroll } from '../../shared/motion/useHeaderScroll.js';
import { BRAND_COPY } from '../../shared/constants/media.js';
import { cn } from '../../shared/utils/cn.js';
import { useAuthStore } from '../providers/authStore.js';
import { getRoleHome } from '../router/roleConfig.js';

const PublicScrollEffects = lazy(() => import('./PublicScrollEffects.jsx'));

const NAV_LINKS = [
  { label: 'Destinations', to: '/branches' },
  { label: 'Suites & Villas', to: '/rooms' },
  { label: 'Offers', to: '/offers' },
  { label: 'Experiences', to: '/services' },
  { label: 'About', to: '/about' },
  { label: 'Contact', to: '/contact' },
];

export default function PublicLayout() {
  const { pathname } = useLocation();
  const transparentHero = pathname === '/';
  const { isScrolled, isHidden } = useHeaderScroll(40);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [scrollEffectsReady, setScrollEffectsReady] = useState(false);
  const user = useAuthStore((s) => s.user);
  const role = useAuthStore((s) => s.role);

  useEffect(() => {
    if (scrollEffectsReady || typeof window === 'undefined') return undefined;
    const enable = () => setScrollEffectsReady(true);
    window.addEventListener('wheel', enable, { passive: true, once: true });
    window.addEventListener('touchstart', enable, { passive: true, once: true });
    window.addEventListener('scroll', enable, { passive: true, once: true });
    return () => {
      window.removeEventListener('wheel', enable);
      window.removeEventListener('touchstart', enable);
      window.removeEventListener('scroll', enable);
    };
  }, [scrollEffectsReady]);

  const handleNewsletter = async (e) => {
    e.preventDefault();
    const { toast } = await import('sonner');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newsletterEmail.trim())) {
      toast.error('Please enter a valid email address.');
      return;
    }
    toast.success('Thank you for joining the LuxuryStay Journal.');
    setNewsletterEmail('');
  };

  const solidHeader = !transparentHero || isScrolled || mobileOpen;

  return (
    <>
      {scrollEffectsReady && (
        <Suspense fallback={null}>
          <PublicScrollEffects />
        </Suspense>
      )}
      <div className="flex min-h-screen flex-col bg-ivory text-slate">
        <header
          className={cn(
            'top-0 z-40 w-full transition-all duration-300',
            transparentHero ? 'fixed' : 'sticky',
            solidHeader
              ? 'border-b border-line bg-ivory/95 text-ink'
              : 'bg-gradient-to-b from-ink/70 to-transparent text-ivory',
            isHidden && !mobileOpen && '-translate-y-full'
          )}
        >
          <Container className="flex h-18 items-center justify-between gap-4">
            <Link
              to="/"
              className={cn(
                'font-serif text-2xl font-semibold tracking-tight transition-colors',
                solidHeader ? 'text-ink' : 'text-ivory'
              )}
            >
              {BRAND_COPY.name}
            </Link>

            <nav
              aria-label="Public navigation"
              className="hidden items-center gap-6 text-sm font-medium lg:flex"
            >
              {NAV_LINKS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      'transition-colors',
                      solidHeader
                        ? isActive
                          ? 'text-ink underline decoration-gold underline-offset-8'
                          : 'text-slate hover:text-ink'
                        : isActive
                          ? 'text-gold-light underline decoration-gold-light underline-offset-8'
                          : 'text-ivory/90 hover:text-ivory'
                    )
                  }
                >
                  {item.label}
                </NavLink>
              ))}
              {user ? (
                <Link to={getRoleHome(role)}>
                  <Button size="sm">My Account</Button>
                </Link>
              ) : (
                <div className="flex items-center gap-3">
                  <Link
                    to="/login"
                    className={cn(
                      'text-sm font-medium transition-colors',
                      solidHeader ? 'text-ink hover:text-gold' : 'text-ivory hover:text-gold-light'
                    )}
                  >
                    Sign In
                  </Link>
                  <Link to="/availability">
                    <Button size="sm">Reserve</Button>
                  </Link>
                </div>
              )}
            </nav>

            <button
              type="button"
              onClick={() => setMobileOpen((o) => !o)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileOpen}
              className={cn(
                'rounded-[var(--radius-control)] p-2 lg:hidden',
                solidHeader ? 'text-ink' : 'text-ivory'
              )}
            >
              {mobileOpen ? (
                <X className="h-5 w-5" strokeWidth={1.5} />
              ) : (
                <Menu className="h-5 w-5" strokeWidth={1.5} />
              )}
            </button>
          </Container>

          {mobileOpen && (
            <div className="border-t border-line bg-ivory px-6 py-4 text-ink lg:hidden">
              <nav
                aria-label="Mobile navigation"
                className="flex flex-col gap-3 text-sm font-medium"
              >
                {NAV_LINKS.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    className="py-1 hover:text-gold"
                  >
                    {item.label}
                  </Link>
                ))}
                <Link
                  to="/availability"
                  onClick={() => setMobileOpen(false)}
                  className="py-1 font-semibold text-ink hover:text-gold"
                >
                  Check Availability
                </Link>
                {user ? (
                  <Link
                    to={getRoleHome(role)}
                    onClick={() => setMobileOpen(false)}
                    className="py-1 font-semibold text-ink"
                  >
                    My Account
                  </Link>
                ) : (
                  <div className="flex items-center gap-4 border-t border-line pt-3">
                    <Link to="/login" onClick={() => setMobileOpen(false)}>
                      Sign In
                    </Link>
                    <Link to="/register" onClick={() => setMobileOpen(false)}>
                      <Button size="sm">Create Account</Button>
                    </Link>
                  </div>
                )}
              </nav>
            </div>
          )}
        </header>

        <main className="flex-1">
          <MaintenanceBanner overlayHero={transparentHero} />
          <Outlet />
        </main>

        <footer className="border-t border-gold/30 bg-navy py-16 text-sand">
          <Container>
            <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
              <div className="md:col-span-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-gold-light">
                  {BRAND_COPY.shortName}
                </p>
                <h2 className="font-serif text-3xl font-medium text-ivory">{BRAND_COPY.name}</h2>
                <p className="mt-3 max-w-sm text-sm text-sand/85">
                  {BRAND_COPY.tagline} {BRAND_COPY.checkInNote}.
                </p>
              </div>

              <div className="md:col-span-2">
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-gold-light">
                  Explore
                </h3>
                <ul className="space-y-2 text-sm text-sand/85">
                  <li>
                    <Link to="/branches" className="hover:text-ivory">
                      Destinations
                    </Link>
                  </li>
                  <li>
                    <Link to="/rooms" className="hover:text-ivory">
                      Suites &amp; Villas
                    </Link>
                  </li>
                  <li>
                    <Link to="/offers" className="hover:text-ivory">
                      Offers
                    </Link>
                  </li>
                  <li>
                    <Link to="/services" className="hover:text-ivory">
                      Experiences
                    </Link>
                  </li>
                </ul>
              </div>

              <div className="md:col-span-2">
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-gold-light">
                  Hospitality
                </h3>
                <ul className="space-y-2 text-sm text-sand/85">
                  <li>
                    <Link to="/about" className="hover:text-ivory">
                      Our Story
                    </Link>
                  </li>
                  <li>
                    <Link to="/contact" className="hover:text-ivory">
                      Contact Desk
                    </Link>
                  </li>
                  <li>
                    <Link to="/faq" className="hover:text-ivory">
                      Guest FAQ
                    </Link>
                  </li>
                  <li>
                    <Link to="/privacy" className="hover:text-ivory">
                      Privacy
                    </Link>
                  </li>
                  <li>
                    <Link to="/terms" className="hover:text-ivory">
                      Terms
                    </Link>
                  </li>
                </ul>
              </div>

              <div className="md:col-span-4">
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-gold-light">
                  Private Journal
                </h3>
                <p className="mb-3 text-xs text-sand/85">
                  Seasonal openings, culinary evenings, and member privileges.
                </p>
                <form onSubmit={handleNewsletter} className="flex gap-2">
                  <Input
                    aria-label="Newsletter email"
                    type="email"
                    placeholder="guest@example.com"
                    value={newsletterEmail}
                    onChange={(e) => setNewsletterEmail(e.target.value)}
                    className="flex-1"
                  />
                  <Button type="submit" size="md">
                    Join
                  </Button>
                </form>
              </div>
            </div>
            <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-ivory/10 pt-6 text-xs text-sand/80">
              <span>
                &copy; {new Date().getFullYear()} {BRAND_COPY.name}. All rights reserved.
              </span>
              <div className="flex gap-4">
                <Link to="/privacy" className="hover:text-ivory">
                  Privacy Policy
                </Link>
                <Link to="/terms" className="hover:text-ivory">
                  Terms &amp; Conditions
                </Link>
              </div>
            </div>
          </Container>
        </footer>
        <CookieBanner />
      </div>
    </>
  );
}
