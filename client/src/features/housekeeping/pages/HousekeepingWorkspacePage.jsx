import { useCallback, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart3, ClipboardList, Package, Search, Smartphone } from 'lucide-react';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { PageHeader, Tabs } from '../../../shared/components/index.js';
import { roomsApi } from '../../rooms/api/roomsApi.js';
import { housekeepingApi } from '../api/housekeepingApi.js';
import { useHousekeepingSocket } from '../hooks/useHousekeepingSocket.js';
import { HousekeeperMobileView } from '../components/HousekeeperMobileView.jsx';
import { SupervisorBoardView } from '../components/SupervisorBoardView.jsx';
import { LostFoundPanel, SuppliesPanel } from '../components/SuppliesAndLostFoundTabs.jsx';
import { HousekeepingMetricsTab } from '../components/HousekeepingMetricsTab.jsx';

export default function HousekeepingWorkspacePage() {
  const queryClient = useQueryClient();
  const role = useAuthStore((s) => s.role);
  const permissions = useAuthStore((s) => s.permissions);
  const user = useAuthStore((s) => s.user);
  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  const branchId = selectedBranchId || user?.branches?.[0]?._id || user?.branches?.[0] || undefined;

  const isStaffAttendantOnly =
    role === 'Housekeeping Staff' && !permissions.includes('housekeeping.inspect');
  const canManage =
    permissions.includes('housekeeping.inspect') ||
    ['Super Admin', 'Branch Manager', 'Housekeeping Supervisor'].includes(role);

  const [activeTab, setActiveTab] = useState(() => (isStaffAttendantOnly ? 'my-tasks' : 'board'));

  useHousekeepingSocket({ branchId });

  const boardQuery = useQuery({
    queryKey: ['housekeeping-board', branchId],
    queryFn: () => housekeepingApi.getBoard({ branchId }),
    enabled: !isStaffAttendantOnly,
  });

  const myTasksQuery = useQuery({
    queryKey: ['housekeeping-tasks', branchId, user?._id || user?.id],
    queryFn: () => housekeepingApi.listTasks({ branchId, limit: 100 }),
  });

  const roomsQuery = useQuery({
    queryKey: ['rooms-list', branchId, 'housekeeping'],
    queryFn: () => roomsApi.listRooms({ branchId, limit: 100 }),
    enabled: !isStaffAttendantOnly,
  });

  const suppliesQuery = useQuery({
    queryKey: ['housekeeping-supplies', branchId],
    queryFn: () => housekeepingApi.listSupplies({ branchId }),
    enabled: activeTab === 'supplies' && !isStaffAttendantOnly,
  });

  const lostFoundQuery = useQuery({
    queryKey: ['housekeeping-lost-found', branchId],
    queryFn: () => housekeepingApi.listLostFound({ branchId }),
    enabled: activeTab === 'lost-found',
  });

  const metricsQuery = useQuery({
    queryKey: ['housekeeping-metrics', branchId],
    queryFn: () => housekeepingApi.getMetrics({ branchId }),
    enabled: activeTab === 'metrics' && !isStaffAttendantOnly,
  });

  const schedulesQuery = useQuery({
    queryKey: ['housekeeping-schedules', branchId],
    queryFn: () => housekeepingApi.listSchedules({ branchId }),
    enabled: activeTab === 'metrics' && !isStaffAttendantOnly,
  });

  const refreshAll = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['housekeeping-board'] }),
      queryClient.invalidateQueries({ queryKey: ['housekeeping-tasks'] }),
      queryClient.invalidateQueries({ queryKey: ['housekeeping-supplies'] }),
      queryClient.invalidateQueries({ queryKey: ['housekeeping-lost-found'] }),
      queryClient.invalidateQueries({ queryKey: ['housekeeping-metrics'] }),
      queryClient.invalidateQueries({ queryKey: ['housekeeping-schedules'] }),
      queryClient.invalidateQueries({ queryKey: ['room-rack'] }),
      queryClient.invalidateQueries({ queryKey: ['rooms-list'] }),
    ]);
  }, [queryClient]);

  const rooms = useMemo(() => roomsQuery.data?.items || [], [roomsQuery.data]);
  const myTasks = useMemo(() => {
    const raw = myTasksQuery.data?.items || [];
    if (isStaffAttendantOnly) return raw;
    const uid = String(user?._id || user?.id || '');
    return raw.filter((t) => !t.assignedTo || String(t.assignedTo?._id || t.assignedTo) === uid);
  }, [isStaffAttendantOnly, myTasksQuery.data, user]);

  const tabs = useMemo(() => {
    if (isStaffAttendantOnly) {
      return [
        {
          id: 'my-tasks',
          label: (
            <span className="inline-flex items-center gap-1.5">
              <Smartphone className="h-4 w-4" /> My Tasks
            </span>
          ),
          content: (
            <HousekeeperMobileView
              tasks={myTasks}
              isLoading={myTasksQuery.isLoading}
              onRefresh={refreshAll}
            />
          ),
        },
        {
          id: 'lost-found',
          label: (
            <span className="inline-flex items-center gap-1.5">
              <Search className="h-4 w-4" /> Lost &amp; Found
            </span>
          ),
          content: (
            <LostFoundPanel
              items={lostFoundQuery.data?.items || []}
              rooms={rooms}
              branchId={branchId}
              canManage={false}
              onRefresh={refreshAll}
            />
          ),
        },
      ];
    }

    return [
      {
        id: 'board',
        label: (
          <span className="inline-flex items-center gap-1.5">
            <ClipboardList className="h-4 w-4" /> Supervisor Board
          </span>
        ),
        content: (
          <SupervisorBoardView
            board={boardQuery.data}
            rooms={rooms}
            branchId={branchId}
            canManage={canManage}
            isLoading={boardQuery.isLoading}
            onRefresh={refreshAll}
          />
        ),
      },
      {
        id: 'my-tasks',
        label: (
          <span className="inline-flex items-center gap-1.5">
            <Smartphone className="h-4 w-4" /> Mobile Task View
          </span>
        ),
        content: (
          <HousekeeperMobileView
            tasks={myTasksQuery.data?.items || []}
            isLoading={myTasksQuery.isLoading}
            onRefresh={refreshAll}
          />
        ),
      },
      {
        id: 'supplies',
        label: (
          <span className="inline-flex items-center gap-1.5">
            <Package className="h-4 w-4" /> Supplies &amp; Linen
          </span>
        ),
        content: (
          <SuppliesPanel
            supplies={suppliesQuery.data?.items || []}
            branchId={branchId}
            canManage={canManage}
            onRefresh={refreshAll}
          />
        ),
      },
      {
        id: 'lost-found',
        label: (
          <span className="inline-flex items-center gap-1.5">
            <Search className="h-4 w-4" /> Lost &amp; Found
          </span>
        ),
        content: (
          <LostFoundPanel
            items={lostFoundQuery.data?.items || []}
            rooms={rooms}
            branchId={branchId}
            canManage={canManage}
            onRefresh={refreshAll}
          />
        ),
      },
      {
        id: 'metrics',
        label: (
          <span className="inline-flex items-center gap-1.5">
            <BarChart3 className="h-4 w-4" /> Metrics &amp; Deep Clean
          </span>
        ),
        content: (
          <HousekeepingMetricsTab
            metrics={metricsQuery.data}
            schedules={schedulesQuery.data?.items || []}
            rooms={rooms}
            branchId={branchId}
            canManage={canManage}
            onRefresh={refreshAll}
          />
        ),
      },
    ];
  }, [
    boardQuery.data,
    boardQuery.isLoading,
    branchId,
    canManage,
    isStaffAttendantOnly,
    lostFoundQuery.data,
    metricsQuery.data,
    myTasks,
    myTasksQuery.data,
    myTasksQuery.isLoading,
    refreshAll,
    rooms,
    schedulesQuery.data,
    suppliesQuery.data,
  ]);

  return (
    <div className="space-y-6" data-testid="housekeeping-workspace">
      <PageHeader
        eyebrow="Operations"
        title={isStaffAttendantOnly ? 'My Housekeeping Queue' : 'Housekeeping & Room Readiness'}
        subtitle={
          isStaffAttendantOnly
            ? 'Priority room cards, live cleaning timer, checklists, and instant issue reporting.'
            : 'Assign attendants by floor and load, inspect rooms to Ready, and manage linen and lost & found.'
        }
      />

      <Tabs tabs={tabs} activeId={activeTab} onChange={setActiveTab} />
    </div>
  );
}
