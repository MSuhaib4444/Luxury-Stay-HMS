import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDistanceToNowStrict } from 'date-fns';
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  Check,
  CheckCheck,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { useAuthStore } from '../../../app/providers/authStore.js';
import {
  Badge,
  Button,
  Drawer,
  EmptyState,
  Skeleton,
  Switch,
  toast,
} from '../../../shared/components/index.js';
import { notificationsApi } from '../api/notificationsApi.js';
import { useNotificationStream } from '../hooks/useNotificationStream.js';

const CATEGORIES = [
  'All',
  'Reservations',
  'FrontDesk',
  'Housekeeping',
  'Maintenance',
  'Finance',
  'GuestServices',
  'Feedback',
  'System',
];

export function NotificationBellDrawer({ isPortal = false }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const accessToken = useAuthStore((s) => s.accessToken);
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState('All');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [pulse, setPulse] = useState(false);

  const handleArrival = useCallback(() => {
    setPulse(true);
  }, []);

  useEffect(() => {
    if (!pulse) return undefined;
    const t = setTimeout(() => setPulse(false), 1200);
    return () => clearTimeout(t);
  }, [pulse]);

  const handleNavigate = useCallback(
    (link) => {
      setOpen(false);
      navigate(link);
    },
    [navigate]
  );

  useNotificationStream({
    onArrival: handleArrival,
    onNavigate: handleNavigate,
  });

  const unreadQuery = useQuery({
    queryKey: ['notifications-unread'],
    queryFn: () => notificationsApi.getUnreadCount(),
    enabled: Boolean(accessToken),
    retry: false,
  });

  const listQuery = useQuery({
    queryKey: ['notifications-list', category, unreadOnly, open],
    queryFn: () =>
      notificationsApi.list({
        limit: 40,
        ...(category !== 'All' ? { category } : {}),
        ...(unreadOnly ? { isRead: 'false' } : {}),
      }),
    enabled: Boolean(accessToken) && open,
    retry: false,
  });

  const unreadCount = listQuery.data?.unreadCount ?? unreadQuery.data?.unreadCount ?? 0;
  const items = listQuery.data?.items || [];

  const syncAll = () => {
    queryClient.invalidateQueries({ queryKey: ['notifications-list'] });
    queryClient.invalidateQueries({ queryKey: ['notifications-unread'] });
  };

  const handleMarkRead = async (n) => {
    try {
      await notificationsApi.markRead(n._id);
      syncAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to update notification');
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await notificationsApi.markAllRead(category !== 'All' ? { category } : {});
      toast.success('All notifications marked as read');
      syncAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed updating notifications');
    }
  };

  const handleDelete = async (id) => {
    try {
      await notificationsApi.deleteNotification(id);
      syncAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to delete notification');
    }
  };

  const handleOpenLink = async (n) => {
    if (!n.isRead) {
      await notificationsApi.markRead(n._id).catch(() => {});
      syncAll();
    }
    if (n.link) {
      setOpen(false);
      navigate(n.link);
    }
  };

  return (
    <>
      <button
        type="button"
        aria-label="Notifications"
        onClick={() => setOpen(true)}
        data-testid="notification-bell"
        className={`relative rounded-[var(--radius-control)] border border-line p-2 text-ink transition hover:border-gold ${
          pulse ? 'ring-2 ring-gold/60' : ''
        }`}
      >
        <Bell
          className={`h-4 w-4 transition-transform ${pulse ? 'scale-110 text-gold' : ''}`}
          strokeWidth={1.5}
        />
        <span
          data-testid="notification-unread-badge"
          className={`tabular-nums absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold transition-transform ${
            unreadCount > 0 ? 'scale-100 bg-gold text-ink' : 'bg-sand text-muted'
          } ${pulse ? 'scale-125' : ''}`}
        >
          {unreadCount}
        </span>
      </button>

      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        size="md"
        title="Notification Centre"
        subtitle={`${unreadCount} unread alert(s)`}
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={unreadCount === 0}
              onClick={handleMarkAllRead}
              data-testid="drawer-mark-all-read"
            >
              <CheckCheck className="h-3.5 w-3.5" /> Mark All Read
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setOpen(false);
                navigate(isPortal ? '/portal/notifications' : '/console/notifications');
              }}
              data-testid="drawer-open-workspace"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" /> Preferences &amp; Hub
            </Button>
          </div>
        }
      >
        <div className="space-y-4" data-testid="notification-drawer">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-input)] border border-line bg-white px-3 py-2">
            <span className="text-xs font-medium text-ink">Show unread only</span>
            <Switch
              checked={unreadOnly}
              onChange={setUnreadOnly}
              aria-label="Show unread notifications only"
              data-testid="drawer-unread-only-switch"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                  category === cat
                    ? 'bg-navy text-ivory'
                    : 'border border-line bg-white text-slate hover:border-gold'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {listQuery.isLoading ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((n) => (
                <Skeleton key={n} className="h-20 w-full" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon={Bell}
              title="All caught up"
              description="Live alerts for bookings, housekeeping, engineering, billing, and guest requests arrive here instantly."
            />
          ) : (
            <div className="space-y-2.5">
              {items.map((n) => (
                <div
                  key={n._id}
                  data-testid={`notification-item-${n._id}`}
                  className={`rounded-[var(--radius-card)] border p-3.5 transition ${
                    !n.isRead
                      ? 'border-l-4 border-line border-l-gold bg-white'
                      : 'border-line bg-ivory/60 opacity-85'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {n.isCritical && (
                          <Badge variant="danger">
                            <AlertTriangle className="h-3 w-3" /> Critical
                          </Badge>
                        )}
                        <Badge variant="neutral">{n.category || 'System'}</Badge>
                        <span className="text-[11px] text-muted">
                          {formatDistanceToNowStrict(new Date(n.createdAt), { addSuffix: true })}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-ink">{n.title}</p>
                      <p className="text-xs leading-relaxed text-slate">{n.body}</p>
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-2">
                    <div className="flex items-center gap-1.5">
                      {!n.isRead && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => handleMarkRead(n)}
                          data-testid={`notif-mark-read-${n._id}`}
                        >
                          <Check className="h-3.5 w-3.5 text-success" /> Mark Read
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => handleDelete(n._id)}
                        aria-label="Delete notification"
                      >
                        <Trash2 className="h-3.5 w-3.5 text-muted hover:text-danger" />
                      </Button>
                    </div>

                    {n.link && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => handleOpenLink(n)}
                        data-testid={`notif-open-${n._id}`}
                      >
                        Open Record <ArrowUpRight className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Drawer>
    </>
  );
}
