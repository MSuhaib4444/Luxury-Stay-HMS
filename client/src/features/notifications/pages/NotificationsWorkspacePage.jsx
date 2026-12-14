import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDistanceToNowStrict } from 'date-fns';
import {
  ArrowUpRight,
  Bell,
  Check,
  CheckCheck,
  Mail,
  Megaphone,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { useAuthStore } from '../../../app/providers/authStore.js';
import {
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  PageHeader,
  Select,
  Skeleton,
  Tabs,
  toast,
} from '../../../shared/components/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { notificationsApi } from '../api/notificationsApi.js';
import { AnnouncementsTab } from '../components/AnnouncementsTab.jsx';
import { EmailTemplatesTab } from '../components/EmailTemplatesTab.jsx';
import { PreferencesTab } from '../components/PreferencesTab.jsx';

export default function NotificationsWorkspacePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { can } = usePermission();
  const user = useAuthStore((s) => s.user);
  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  const branchId = selectedBranchId || user?.branches?.[0]?._id || user?.branches?.[0] || undefined;

  const canManage = can('notifications.manage');
  const [activeTab, setActiveTab] = useState('inbox');
  const [categoryFilter, setCategoryFilter] = useState('');

  const listQuery = useQuery({
    queryKey: ['notifications-list', 'workspace', categoryFilter],
    queryFn: () =>
      notificationsApi.list({
        limit: 50,
        ...(categoryFilter ? { category: categoryFilter } : {}),
      }),
  });

  const prefQuery = useQuery({
    queryKey: ['notification-preferences'],
    queryFn: () => notificationsApi.getPreferences(),
  });

  const templatesQuery = useQuery({
    queryKey: ['email-templates', branchId],
    queryFn: () => notificationsApi.listTemplates({ branchId }),
    enabled: canManage,
  });

  const announcementsQuery = useQuery({
    queryKey: ['announcements-all', branchId],
    queryFn: () => notificationsApi.listAllAnnouncements({ branchId }),
    enabled: canManage,
  });

  const refreshAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['notifications-list'] }),
      queryClient.invalidateQueries({ queryKey: ['notifications-unread'] }),
      queryClient.invalidateQueries({ queryKey: ['notification-preferences'] }),
      queryClient.invalidateQueries({ queryKey: ['email-templates'] }),
      queryClient.invalidateQueries({ queryKey: ['announcements-all'] }),
      queryClient.invalidateQueries({ queryKey: ['announcements-active'] }),
    ]);
  };

  const notifications = useMemo(() => listQuery.data?.items || [], [listQuery.data]);
  const unreadCount = listQuery.data?.unreadCount || 0;

  const tabs = [
    {
      id: 'inbox',
      label: (
        <span className="inline-flex items-center gap-1.5">
          <Bell className="h-4 w-4" /> My Alerts ({unreadCount})
        </span>
      ),
      content: (
        <div className="space-y-4" data-testid="notifications-inbox-panel">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Select
              aria-label="Filter notifications by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              options={[
                { value: '', label: 'All Categories' },
                { value: 'Reservations', label: 'Reservations' },
                { value: 'FrontDesk', label: 'Front Desk' },
                { value: 'Housekeeping', label: 'Housekeeping' },
                { value: 'Maintenance', label: 'Maintenance' },
                { value: 'Finance', label: 'Finance' },
                { value: 'GuestServices', label: 'Guest Services' },
                { value: 'Feedback', label: 'Feedback' },
                { value: 'System', label: 'System' },
              ]}
              className="w-56"
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={unreadCount === 0}
              onClick={async () => {
                await notificationsApi.markAllRead();
                toast.success('All alerts marked read');
                await refreshAll();
              }}
            >
              <CheckCheck className="h-3.5 w-3.5" /> Mark All Read
            </Button>
          </div>

          {listQuery.isLoading ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((n) => (
                <Skeleton key={n} className="h-20 w-full" />
              ))}
            </div>
          ) : notifications.length === 0 ? (
            <EmptyState
              icon={Bell}
              title="No notifications in this view"
              description="Domain alerts for reservations, housekeeping, maintenance, finance, and feedback appear here in real time."
            />
          ) : (
            <div className="space-y-2.5">
              {notifications.map((n) => (
                <Card
                  key={n._id}
                  className={!n.isRead ? 'border-l-4 border-l-gold bg-white' : 'bg-ivory/60'}
                >
                  <CardBody className="flex flex-wrap items-center justify-between gap-4 p-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {n.isCritical && <Badge variant="danger">Critical</Badge>}
                        <Badge variant="neutral">{n.category || 'System'}</Badge>
                        <span className="text-xs text-muted">
                          {formatDistanceToNowStrict(new Date(n.createdAt), { addSuffix: true })}
                        </span>
                      </div>
                      <p className="font-medium text-ink">{n.title}</p>
                      <p className="text-sm text-slate">{n.body}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {!n.isRead && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={async () => {
                            await notificationsApi.markRead(n._id);
                            await refreshAll();
                          }}
                        >
                          <Check className="h-3.5 w-3.5 text-success" /> Mark Read
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label="Delete alert"
                        onClick={async () => {
                          await notificationsApi.deleteNotification(n._id);
                          await refreshAll();
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-muted hover:text-danger" />
                      </Button>
                      {n.link && (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={async () => {
                            if (!n.isRead) await notificationsApi.markRead(n._id);
                            navigate(n.link);
                          }}
                        >
                          Open <ArrowUpRight className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </CardBody>
                </Card>
              ))}
            </div>
          )}
        </div>
      ),
    },
    {
      id: 'preferences',
      label: (
        <span className="inline-flex items-center gap-1.5">
          <SlidersHorizontal className="h-4 w-4" /> Preferences
        </span>
      ),
      content: (
        <PreferencesTab
          preferences={prefQuery.data}
          isLoading={prefQuery.isLoading}
          onSaved={refreshAll}
        />
      ),
    },
    ...(canManage
      ? [
          {
            id: 'templates',
            label: (
              <span className="inline-flex items-center gap-1.5">
                <Mail className="h-4 w-4" /> Email Templates
              </span>
            ),
            content: (
              <EmailTemplatesTab
                templates={templatesQuery.data?.items || []}
                branchId={branchId}
                isLoading={templatesQuery.isLoading}
                onRefresh={refreshAll}
              />
            ),
          },
          {
            id: 'announcements',
            label: (
              <span className="inline-flex items-center gap-1.5">
                <Megaphone className="h-4 w-4" /> Announcements
              </span>
            ),
            content: (
              <AnnouncementsTab
                announcements={announcementsQuery.data?.items || []}
                branchId={branchId}
                isLoading={announcementsQuery.isLoading}
                onRefresh={refreshAll}
              />
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6" data-testid="notifications-workspace">
      <PageHeader
        eyebrow="Communications & Alerts"
        title="Notifications & Communication"
        subtitle="Manage live operational notifications, channel preferences, branded email templates, and broadcast announcements."
      />
      <Tabs tabs={tabs} activeId={activeTab} onChange={setActiveTab} />
    </div>
  );
}
