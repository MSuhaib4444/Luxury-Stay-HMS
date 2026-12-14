import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, KeyRound, LogOut, Menu, Search } from 'lucide-react';
import {
  Avatar,
  Container,
  Drawer,
  Dropdown,
  Input,
  MaintenanceBanner,
  Select,
  toast,
} from '../../shared/components/index.js';
import { NotificationBellDrawer } from '../../features/notifications/components/NotificationBellDrawer.jsx';
import { AnnouncementBanner } from '../../features/notifications/components/AnnouncementBanner.jsx';
import { BRAND_COPY } from '../../shared/constants/media.js';
import { cn } from '../../shared/utils/cn.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { authApi } from '../../shared/api/authApi.js';
import { usersApi } from '../../features/users/api/usersApi.js';
import { useAuthStore } from '../providers/authStore.js';
import { CONSOLE_MENU } from '../router/roleConfig.js';

export default function ConsoleLayout() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { role, can, canAny } = usePermission();
  const user = useAuthStore((s) => s.user);
  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  const setSelectedBranch = useAuthStore((s) => s.setSelectedBranch);
  const clearSession = useAuthStore((s) => s.clearSession);

  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  // TODO: wire global console quick-search to booking/guest lookup endpoint
  const [searchQuery, setSearchQuery] = useState('');

  const { data: branchesData } = useQuery({
    queryKey: ['accessible-branches'],
    queryFn: () => usersApi.getAccessibleBranches(),
    enabled: role === 'Super Admin',
  });
  const branchOptions = branchesData?.items || [];

  const visibleMenu = CONSOLE_MENU.filter((item) =>
    item.anyPermission ? canAny(item.permissions) : can(item.permissions)
  );

  const handleLogout = async () => {
    await authApi.logout().catch(() => {});
    clearSession({ broadcast: true });
    toast.success('Signed out of staff console.');
    navigate('/login', { replace: true });
  };

  const fullName = user ? `${user.firstName} ${user.lastName}` : 'Staff Member';

  const renderNavLinks = (isCollapsed = false, onNavigate) => (
    <nav
      aria-label="Staff console navigation"
      className="flex-1 space-y-1 overflow-y-auto px-3 py-4"
    >
      {visibleMenu.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.id}
            to={item.to}
            onClick={onNavigate}
            title={isCollapsed ? item.label : undefined}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-[var(--radius-control)] px-3 py-2.5 text-sm font-medium transition-colors',
                isActive ? 'bg-gold text-ink' : 'text-sand/85 hover:bg-ink/40 hover:text-ivory',
                isCollapsed && 'justify-center px-2'
              )
            }
          >
            <Icon className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            {!isCollapsed && <span>{item.label}</span>}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-ivory/60 text-slate">
      <aside
        className={cn(
          'hidden shrink-0 flex-col border-r border-navy bg-navy text-ivory transition-all duration-200 lg:flex',
          collapsed ? 'w-20' : 'w-64'
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-ivory/10 px-4">
          {!collapsed && (
            <span className="font-serif text-lg font-semibold tracking-tight text-ivory">
              {BRAND_COPY.shortName}
            </span>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="rounded-[var(--radius-control)] p-1.5 text-sand/80 hover:bg-ink/40 hover:text-ivory"
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
            ) : (
              <ChevronLeft className="h-4 w-4" strokeWidth={1.5} />
            )}
          </button>
        </div>

        {renderNavLinks(collapsed)}

        <div className="border-t border-ivory/10 p-4 text-xs text-sand/70">
          {!collapsed && <p className="truncate font-medium text-gold-light">{role}</p>}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-line bg-white px-4 sm:px-6">
          <div className="flex flex-1 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open console navigation"
              className="rounded-[var(--radius-control)] p-2 text-ink hover:bg-sand lg:hidden"
            >
              <Menu className="h-5 w-5" strokeWidth={1.5} />
            </button>

            <div className="relative hidden w-full max-w-xs sm:block">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <Input
                aria-label="Global console search"
                placeholder="Search guest, room, booking..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                inputClassName="pl-9 py-2"
              />
            </div>

            {role === 'Super Admin' && (
              <Select
                aria-label="Active branch"
                value={selectedBranchId || ''}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedBranch(nextId);
                  queryClient.invalidateQueries();
                  const chosen = branchOptions.find((b) => String(b._id) === nextId);
                  toast.success(
                    chosen ? `Switched branch context to ${chosen.name}` : 'Viewing all branches'
                  );
                }}
                options={[
                  { value: '', label: 'All Branches' },
                  ...branchOptions.map((b) => ({
                    value: String(b._id),
                    label: b.code ? `${b.name} (${b.code})` : b.name,
                  })),
                ]}
                className="w-44 shrink-0 sm:w-60"
                data-testid="branch-switcher"
              />
            )}
          </div>

          <div className="flex items-center gap-3">
            <NotificationBellDrawer />

            <Dropdown
              trigger={
                <button
                  type="button"
                  aria-label="Staff profile menu"
                  className="flex items-center gap-2 rounded-full border border-line bg-ivory/60 py-1 pl-1 pr-3 text-sm text-ink hover:border-gold"
                >
                  <Avatar name={fullName} size="sm" />
                  <span className="hidden font-medium md:inline">{user?.firstName || 'Staff'}</span>
                </button>
              }
              items={[
                {
                  id: 'password',
                  label: 'Change Password',
                  icon: <KeyRound className="h-4 w-4" strokeWidth={1.5} />,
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
        </header>

        <main className="flex-1 py-6">
          <Container fluid>
            <MaintenanceBanner className="mb-4 rounded-[var(--radius-card)]" />
            <AnnouncementBanner />
            <Outlet />
          </Container>
        </main>
      </div>

      <Drawer
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        title={BRAND_COPY.name}
        subtitle={role}
        side="left"
      >
        <div className="-mx-6 -my-5 min-h-full bg-navy text-ivory">
          {renderNavLinks(false, () => setMobileMenuOpen(false))}
        </div>
      </Drawer>
    </div>
  );
}
