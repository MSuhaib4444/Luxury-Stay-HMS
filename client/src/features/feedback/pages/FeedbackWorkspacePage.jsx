import { useCallback, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart3, Inbox, ShieldAlert, Sparkles } from 'lucide-react';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { ErrorState, PageHeader, Tabs } from '../../../shared/components/index.js';
import { reservationsApi } from '../../reservations/api/reservationsApi.js';
import { usersApi } from '../../users/api/usersApi.js';
import { feedbackApi } from '../api/feedbackApi.js';
import { ComplaintTrackerTab } from '../components/ComplaintTrackerTab.jsx';
import { FeedbackAnalyticsTab } from '../components/FeedbackAnalyticsTab.jsx';
import { FeedbackDetailDrawer } from '../components/FeedbackDetailDrawer.jsx';
import { FeedbackInboxTab } from '../components/FeedbackInboxTab.jsx';
import { InStayFeedbackTab } from '../components/InStayFeedbackTab.jsx';
import { useFeedbackSocket } from '../hooks/useFeedbackSocket.js';

const DEFAULT_FILTERS = {
  search: '',
  rating: '',
  category: '',
  moderationStatus: '',
  status: '',
  dateFrom: '',
  dateTo: '',
  page: 1,
  limit: 25,
};

export default function FeedbackWorkspacePage() {
  const queryClient = useQueryClient();
  const role = useAuthStore((s) => s.role);
  const permissions = useAuthStore((s) => s.permissions);
  const user = useAuthStore((s) => s.user);
  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  const branchId = selectedBranchId || user?.branches?.[0]?._id || user?.branches?.[0] || undefined;

  const canRespond =
    permissions.includes('feedback.respond') || ['Super Admin', 'Branch Manager'].includes(role);
  const canReadUsers = permissions.includes('users.read');

  const [activeTab, setActiveTab] = useState('inbox');
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [complaintStatusFilter, setComplaintStatusFilter] = useState('');
  const [granularity, setGranularity] = useState('month');
  const [selectedFeedback, setSelectedFeedback] = useState(null);

  useFeedbackSocket({ branchId });

  const cleanParams = useMemo(() => {
    const out = { branchId, page: filters.page, limit: filters.limit };
    for (const k of [
      'search',
      'rating',
      'category',
      'moderationStatus',
      'status',
      'dateFrom',
      'dateTo',
    ]) {
      if (filters[k]) out[k] = filters[k];
    }
    return out;
  }, [branchId, filters]);

  const inboxQuery = useQuery({
    queryKey: ['feedback-list', cleanParams],
    queryFn: () => feedbackApi.listFeedback(cleanParams),
  });

  const complaintsQuery = useQuery({
    queryKey: ['feedback-complaints', branchId, complaintStatusFilter],
    queryFn: () =>
      feedbackApi.listFeedback({
        branchId,
        onlyComplaints: 'true',
        ...(complaintStatusFilter ? { complaintStatus: complaintStatusFilter } : {}),
        limit: 50,
      }),
  });

  const analyticsQuery = useQuery({
    queryKey: ['feedback-analytics', branchId, granularity],
    queryFn: () => feedbackApi.getAnalytics({ branchId, granularity }),
  });

  const bookingsQuery = useQuery({
    queryKey: ['reservations-list', branchId, 'feedback'],
    queryFn: () => reservationsApi.listBookings({ branchId, limit: 50 }),
  });

  const staffQuery = useQuery({
    queryKey: ['users-list', branchId, 'feedback'],
    queryFn: () => usersApi.listUsers({ branchId, limit: 100 }),
    enabled: canReadUsers,
  });

  const refreshAll = useCallback(
    async (updatedDoc = null) => {
      if (updatedDoc?._id && selectedFeedback?._id === updatedDoc._id) {
        setSelectedFeedback(updatedDoc);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['feedback-list'] }),
        queryClient.invalidateQueries({ queryKey: ['feedback-complaints'] }),
        queryClient.invalidateQueries({ queryKey: ['feedback-analytics'] }),
      ]);
    },
    [queryClient, selectedFeedback]
  );

  const items = inboxQuery.data?.items || [];
  const total = inboxQuery.data?.total || 0;
  const complaints = complaintsQuery.data?.items || [];
  const openComplaintsCount =
    analyticsQuery.data?.summary?.openComplaintsCount ??
    complaints.filter((c) => ['Open', 'InProgress'].includes(c.complaintTask?.status)).length;

  const tabs = [
    {
      id: 'inbox',
      label: (
        <span className="inline-flex items-center gap-1.5">
          <Inbox className="h-4 w-4" /> Manager Inbox ({total})
        </span>
      ),
      content: inboxQuery.isError ? (
        <ErrorState
          title="Unable to load feedback inbox"
          description={inboxQuery.error?.response?.data?.message || 'Please retry shortly.'}
          onRetry={inboxQuery.refetch}
        />
      ) : (
        <FeedbackInboxTab
          items={items}
          total={total}
          filters={filters}
          onFilterChange={(patch) => setFilters((prev) => ({ ...prev, ...patch }))}
          onClearFilters={() => setFilters(DEFAULT_FILTERS)}
          onSelectFeedback={setSelectedFeedback}
          isLoading={inboxQuery.isLoading}
        />
      ),
    },
    {
      id: 'complaints',
      label: (
        <span className="inline-flex items-center gap-1.5">
          <ShieldAlert className="h-4 w-4" />
          Complaint Tracker
          {openComplaintsCount > 0 && (
            <span className="rounded-full bg-danger px-1.5 py-0.5 text-[10px] font-semibold text-ivory">
              {openComplaintsCount}
            </span>
          )}
        </span>
      ),
      content: (
        <ComplaintTrackerTab
          complaints={complaints}
          statusFilter={complaintStatusFilter}
          onStatusFilterChange={setComplaintStatusFilter}
          onSelectComplaint={setSelectedFeedback}
          isLoading={complaintsQuery.isLoading}
        />
      ),
    },
    {
      id: 'analytics',
      label: (
        <span className="inline-flex items-center gap-1.5">
          <BarChart3 className="h-4 w-4" /> Analytics &amp; Sentiment
        </span>
      ),
      content: analyticsQuery.isError ? (
        <ErrorState
          title="Unable to compute feedback analytics"
          description={analyticsQuery.error?.response?.data?.message || 'Please retry shortly.'}
          onRetry={analyticsQuery.refetch}
        />
      ) : (
        <FeedbackAnalyticsTab
          analytics={analyticsQuery.data}
          granularity={granularity}
          onGranularityChange={setGranularity}
          isLoading={analyticsQuery.isLoading}
        />
      ),
    },
    {
      id: 'instay',
      label: (
        <span className="inline-flex items-center gap-1.5">
          <Sparkles className="h-4 w-4" /> In-Stay &amp; Invitations
        </span>
      ),
      content: (
        <InStayFeedbackTab
          bookings={bookingsQuery.data?.items || []}
          canIssueToken={canRespond}
          onCreated={() => refreshAll()}
        />
      ),
    },
  ];

  return (
    <div className="space-y-6" data-testid="feedback-workspace">
      <PageHeader
        eyebrow="Guest Voice & Reputation"
        title="Feedback & Reputation"
        subtitle="Moderate guest reflections, reply personally, resolve low-rating SLA tasks, and track sentiment and NPS trends."
      />

      <Tabs tabs={tabs} activeId={activeTab} onChange={setActiveTab} />

      <FeedbackDetailDrawer
        feedback={selectedFeedback}
        open={Boolean(selectedFeedback)}
        onClose={() => setSelectedFeedback(null)}
        canRespond={canRespond}
        staffUsers={(staffQuery.data?.items || []).filter((u) => u.role?.name !== 'Guest')}
        onUpdated={(doc) => refreshAll(doc)}
      />
    </div>
  );
}
