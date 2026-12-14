import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Award,
  Calendar,
  ConciergeBell,
  Home,
  LogOut,
  Menu,
  MessageSquareHeart,
  Receipt,
  Settings,
  User,
  Wrench,
  X,
} from 'lucide-react';
import {
  Avatar,
  Container,
  Dropdown,
  MaintenanceBanner,
  toast,
} from '../../shared/components/index.js';
import { SmoothScrollProvider } from '../../shared/motion/index.js';
import { BRAND_COPY } from '../../shared/constants/media.js';
import { cn } from '../../shared/utils/cn.js';
import { authApi } from '../../shared/api/authApi.js';
import { useAuthStore } from '../providers/authStore.js';
import { NotificationBellDrawer } from '../../features/notifications/components/NotificationBellDrawer.jsx';
import { AnnouncementBanner } from '../../features/notifications/components/AnnouncementBanner.jsx';

const PORTAL_NAV = [
  { label: 'Overview', to: '/portal', icon: Home, end: true },
  { label: 'Stays', to: '/portal/stays', icon: Calendar },
  { label: 'Services', to: '/portal/services', icon: ConciergeBell },
  { label: 'Issues', to: '/portal/issues', icon: Wrench },
  { label: 'Billing', to: '/portal/billing', icon: Receipt },
  { label: 'Feedback', to: '/portal/feedback', icon: MessageSquareHeart },
  { label: 'Loyalty', to: '/portal/loyalty', icon: Award },
];

const MOBILE_BOTTOM_NAV = [
  { label: 'Overview', to: '/portal', icon: Home, end: true },
  { label: 'Stays', to: '/portal/stays', icon: Calendar },
  { label: 'Services', to: '/portal/services', icon: ConciergeBell },
  { label: 'Loyalty', to: '/portal/loyalty', icon: Award },
];

export default function PortalLayout() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const clearSession = useAuthStore((s) => s.clearSession);
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLogout = async () => {
    await authApi.logout().catch(() => {});
    clearSession({ broadcast: true });
    toast.success('You have been signed out.');
    navigate('/login', { replace: true });
  };

  const fullName = user ? `${user.firstName} ${user.lastName}` : 'Guest';

  return (
    <SmoothScrollProvider enabled>
      <div className="flex min-h-screen flex-col bg-ivory pb-20 text-slate md:pb-0">
        <header className="sticky top-0 z-30 border-b border-line bg-ivory/95">
          <Container className="flex h-16 items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Toggle portal navigation"
                onClick={() => setMenuOpen((v) => !v)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-control)] border border-line bg-white text-ink lg:hidden"
              >
                {menuOpen ? (
                  <X className="h-4 w-4" strokeWidth={1.5} />
                ) : (
                  <Menu className="h-4 w-4" strokeWidth={1.5} />
                )}
              </button>
              <Link
                to="/portal"
                className="font-serif text-xl font-semibold text-ink whitespace-nowrap"
              >
                {BRAND_COPY.name}
              </Link>
            </div>

            <nav aria-label="Guest portal navigation" className="hidden items-center gap-5 lg:flex">
              {PORTAL_NAV.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      'whitespace-nowrap text-sm font-medium transition-colors',
                      isActive
                        ? 'text-ink underline decoration-gold underline-offset-8'
                        : 'text-muted hover:text-ink'
                    )
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>

            <div className="flex items-center gap-2.5">
              <NotificationBellDrawer isPortal />
              <Dropdown
                trigger={
                  <button
                    type="button"
                    aria-label="Guest account menu"
                    className="flex items-center gap-2 rounded-full border border-line bg-white py-1 pl-1 pr-3 text-sm text-ink hover:border-gold"
                  >
                    <Avatar name={fullName} size="sm" />
                    <span className="hidden font-medium sm:inline">
                      {user?.firstName || 'Guest'}
                    </span>
                  </button>
                }
                items={[
                  {
                    id: 'profile-settings',
                    label: 'Profile & Preferences',
                    icon: <Settings className="h-4 w-4" strokeWidth={1.5} />,
                    onClick: () => navigate('/portal/profile'),
                  },
                  {
                    id: 'privacy-centre',
                    label: 'Privacy Centre',
                    icon: <User className="h-4 w-4" strokeWidth={1.5} />,
                    onClick: () => navigate('/portal/privacy'),
                  },
                  {
                    id: 'password',
                    label: 'Change Password',
                    icon: <User className="h-4 w-4" strokeWidth={1.5} />,
                    onClick: () => navigate('/change-password'),
                  },
                  {
                    id: 'logout',
                    label: 'Sign Out',
                    icon: <LogOut className="h-4 w-4" strokeWidth={1.5} />,
                    danger: true,
                    onClick: handleLogout,
                  },
                ]}
              />
            </div>
          </Container>

          {menuOpen && (
            <div className="border-t border-line bg-ivory px-4 py-3 lg:hidden">
              <div className="grid grid-cols-2 gap-2">
                {[...PORTAL_NAV, { label: 'Profile', to: '/portal/profile', icon: Settings }].map(
                  (item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.end}
                        onClick={() => setMenuOpen(false)}
                        className={({ isActive }) =>
                          cn(
                            'flex items-center gap-2 rounded-[var(--radius-control)] border px-3 py-2 text-xs font-medium',
                            isActive
                              ? 'border-gold bg-white text-ink'
                              : 'border-line bg-white/70 text-slate'
                          )
                        }
                      >
                        <Icon className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                        <span>{item.label}</span>
                      </NavLink>
                    );
                  }
                )}
              </div>
            </div>
          )}
        </header>

        <main className="flex-1 py-8">
          <Container>
            <MaintenanceBanner className="mb-4 rounded-[var(--radius-card)]" />
            <AnnouncementBanner />
            <Outlet />
          </Container>
        </main>

        <nav
          aria-label="Mobile portal navigation"
          className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-line bg-ivory py-2 md:hidden"
        >
          {MOBILE_BOTTOM_NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'flex flex-col items-center gap-1 text-[11px] font-medium',
                    isActive ? 'text-gold' : 'text-muted'
                  )
                }
              >
                <Icon className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>
    </SmoothScrollProvider>
  );
}
