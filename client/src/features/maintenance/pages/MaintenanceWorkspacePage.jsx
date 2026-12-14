import { useCallback, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart3, CalendarClock, Kanban, Smartphone } from 'lucide-react';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { PageHeader, Tabs } from '../../../shared/components/index.js';
import { roomsApi } from '../../rooms/api/roomsApi.js';
import { maintenanceApi } from '../api/maintenanceApi.js';
import { useMaintenanceSocket } from '../hooks/useMaintenanceSocket.js';
import { TicketDetailDrawer } from '../components/TicketDetailDrawer.jsx';
import { TechnicianMobileView, TicketBoardView } from '../components/TicketBoardAndTechViews.jsx';
import {
  MaintenanceAnalyticsTab,
  PreventiveSchedulesTab,
} from '../components/PreventiveAndAnalyticsTabs.jsx';

export default function MaintenanceWorkspacePage() {
  const queryClient = useQueryClient();
  const role = useAuthStore((s) => s.role);
  const permissions = useAuthStore((s) => s.permissions);
  const user = useAuthStore((s) => s.user);
  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  const branchId = selectedBranchId || user?.branches?.[0]?._id || user?.branches?.[0] || undefined;

  const isTech = role === 'Maintenance Technician';
  const canVerify =
    permissions.includes('maintenance.verify') || ['Super Admin', 'Branch Manager'].includes(role);
  const canWrite =
    permissions.includes('maintenance.write') ||
    canVerify ||
    ['Maintenance Technician'].includes(role);
  const canAssign = canVerify || (canWrite && !isTech);

  const [activeTab, setActiveTab] = useState(() => (isTech ? 'my-tickets' : 'board'));
  const [selectedTicketId, setSelectedTicketId] = useState(null);

  useMaintenanceSocket({ branchId });

  const boardTicketsQuery = useQuery({
    queryKey: ['maintenance-tickets', branchId, 'all'],
    queryFn: () => maintenanceApi.listTickets({ branchId, limit: 100 }),
  });

  const myTicketsQuery = useQuery({
    queryKey: ['maintenance-tickets', branchId, 'mine', user?._id || user?.id],
    queryFn: () => maintenanceApi.listTickets({ branchId, mine: 'true', limit: 100 }),
  });

  const detailQuery = useQuery({
    queryKey: ['maintenance-ticket', selectedTicketId],
    queryFn: () => maintenanceApi.getTicket(selectedTicketId),
    enabled: Boolean(selectedTicketId),
  });

  const roomsQuery = useQuery({
    queryKey: ['rooms-list', branchId, 'maintenance'],
    queryFn: () => roomsApi.listRooms({ branchId, limit: 100 }),
  });

  const schedulesQuery = useQuery({
    queryKey: ['maintenance-schedules', branchId],
    queryFn: () => maintenanceApi.listSchedules({ branchId }),
    enabled: activeTab === 'schedules',
  });

  const reportsQuery = useQuery({
    queryKey: ['maintenance-reports', branchId],
    queryFn: () => maintenanceApi.getReports({ branchId }),
    enabled: activeTab === 'analytics',
  });

  const refreshAll = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['maintenance-tickets'] }),
      queryClient.invalidateQueries({ queryKey: ['maintenance-ticket'] }),
      queryClient.invalidateQueries({ queryKey: ['maintenance-schedules'] }),
      queryClient.invalidateQueries({ queryKey: ['maintenance-reports'] }),
      queryClient.invalidateQueries({ queryKey: ['room-rack'] }),
      queryClient.invalidateQueries({ queryKey: ['rooms-list'] }),
    ]);
  }, [queryClient]);

  const rooms = useMemo(() => roomsQuery.data?.items || [], [roomsQuery.data]);
  const allTickets = useMemo(() => boardTicketsQuery.data?.items || [], [boardTicketsQuery.data]);
  const myTickets = useMemo(() => myTicketsQuery.data?.items || [], [myTicketsQuery.data]);

  const tabs = useMemo(
    () => [
      {
        id: 'board',
        label: (
          <span className="inline-flex items-center gap-1.5">
            <Kanban className="h-4 w-4" /> Ticket Board
          </span>
        ),
        content: (
          <TicketBoardView
            tickets={allTickets}
            rooms={rooms}
            branchId={branchId}
            canVerify={canVerify}
            canWrite={canWrite}
            isLoading={boardTicketsQuery.isLoading}
            onSelectTicket={(t) => setSelectedTicketId(t._id)}
            onRefresh={refreshAll}
          />
        ),
      },
      {
        id: 'my-tickets',
        label: (
          <span className="inline-flex items-center gap-1.5">
            <Smartphone className="h-4 w-4" /> My Tickets ({myTickets.length})
          </span>
        ),
        content: (
          <TechnicianMobileView
            tickets={myTickets}
            isLoading={myTicketsQuery.isLoading}
            onSelectTicket={(t) => setSelectedTicketId(t._id)}
            onRefresh={refreshAll}
          />
        ),
      },
      {
        id: 'schedules',
        label: (
          <span className="inline-flex items-center gap-1.5">
            <CalendarClock className="h-4 w-4" /> Preventive Schedules
          </span>
        ),
        content: (
          <PreventiveSchedulesTab
            schedules={schedulesQuery.data?.items || []}
            rooms={rooms}
            branchId={branchId}
            canVerify={canVerify}
            onRefresh={refreshAll}
          />
        ),
      },
      {
        id: 'analytics',
        label: (
          <span className="inline-flex items-center gap-1.5">
            <BarChart3 className="h-4 w-4" /> SLA &amp; Cost Analytics
          </span>
        ),
        content: <MaintenanceAnalyticsTab reports={reportsQuery.data} />,
      },
    ],
    [
      allTickets,
      boardTicketsQuery.isLoading,
      branchId,
      canVerify,
      canWrite,
      myTickets,
      myTicketsQuery.isLoading,
      refreshAll,
      reportsQuery.data,
      rooms,
      schedulesQuery.data,
    ]
  );

  return (
    <div className="space-y-6" data-testid="maintenance-workspace">
      <PageHeader
        eyebrow="Engineering & Facilities"
        title={isTech ? 'Technician Work Orders' : 'Maintenance & Asset Operations'}
        subtitle="Track repair tickets, SLA countdowns, out-of-order room blocks, work logs, and preventive schedules."
      />

      <Tabs tabs={tabs} activeId={activeTab} onChange={setActiveTab} />

      <TicketDetailDrawer
        ticket={detailQuery.data}
        open={Boolean(selectedTicketId && detailQuery.data)}
        onClose={() => setSelectedTicketId(null)}
        canAssign={canAssign}
        canVerify={canVerify}
        canWrite={canWrite}
        onRefresh={refreshAll}
      />
    </div>
  );
}
