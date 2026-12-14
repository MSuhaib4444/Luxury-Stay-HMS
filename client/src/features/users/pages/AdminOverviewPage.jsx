import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  BedDouble,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Lock,
  Shield,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import {
  Badge,
  Button,
  Can,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  Grid,
  PageHeader,
  Skeleton,
  StatTile,
  StatusPill,
} from '../../../shared/components/index.js';
import { formatDate } from '../../../shared/utils/format.js';
import { branchesApi } from '../../branches/api/branchesApi.js';
import { housekeepingApi } from '../../housekeeping/api/housekeepingApi.js';
import { roomsApi } from '../../rooms/api/roomsApi.js';
import { usersApi } from '../api/usersApi.js';

export default function AdminOverviewPage() {
  const { can } = usePermission();
  const user = useAuthStore((s) => s.user);
  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  const branchId = selectedBranchId || user?.branches?.[0]?._id || user?.branches?.[0] || undefined;

  const canViewUsers = can('users.read');
  const canViewHousekeeping = !canViewUsers && can('housekeeping.read');
  const canViewRooms = !canViewUsers && can('rooms.read');
  const canViewBranches = !canViewUsers && can('branches.read');

  const usersQuery = useQuery({
    queryKey: ['users-summary'],
    queryFn: () => usersApi.getSummary(),
    enabled: canViewUsers,
  });

  const hkQuery = useQuery({
    queryKey: ['overview-housekeeping-board', branchId],
    queryFn: () => housekeepingApi.getBoard({ branchId }),
    enabled: canViewHousekeeping,
  });

  const roomsQuery = useQuery({
    queryKey: ['overview-room-rack', branchId || 'default'],
    queryFn: () => roomsApi.getRoomRack({ branchId }),
    enabled: canViewRooms,
  });

  const branchesQuery = useQuery({
    queryKey: ['overview-branches'],
    queryFn: () => branchesApi.list({ limit: 10 }),
    enabled: canViewBranches,
  });

  const hkStats = useMemo(() => {
    const tasks = hkQuery.data?.tasks || [];
    return {
      pending: tasks.filter((t) => ['Pending', 'Assigned', 'Rejected', 'Rework'].includes(t.status))
        .length,
      inProgress: tasks.filter((t) => t.status === 'In Progress').length,
      awaitingInspection: tasks.filter((t) => t.status === 'Completed').length,
      inspected: tasks.filter((t) => t.status === 'Inspected').length,
      activeList: tasks.filter((t) => t.status !== 'Inspected').slice(0, 6),
    };
  }, [hkQuery.data]);

  const roomStats = useMemo(() => {
    const counts = roomsQuery.data?.summaryCounts || {};
    const totalRooms = roomsQuery.data?.rooms?.length || 0;
    const readyCount = (counts.Ready || 0) + (counts.Available || 0);
    const dirtyCount = counts.Dirty || 0;
    const cleaningCount = counts.Cleaning || 0;
    return {
      totalRooms,
      readyCount,
      dirtyCount,
      cleaningCount,
      breakdown: Object.entries(counts).filter(([, value]) => value > 0),
    };
  }, [roomsQuery.data]);

  if (canViewUsers) {
    const { data, isLoading, isError, refetch } = usersQuery;
    return (
      <div className="space-y-8">
        <PageHeader
          eyebrow="Administration"
          title="Operations & Access Overview"
          subtitle="Real-time staff directory metrics, role distribution, and recent security activity."
          breadcrumbs={[{ label: 'Console', to: '/console/dashboard' }, { label: 'Overview' }]}
          actions={
            <>
              <Can permission="guests.read">
                <Link to="/console/guests">
                  <Button variant="secondary" size="sm">
                    Guest Directory
                  </Button>
                </Link>
              </Can>
              <Can permission="users.read">
                <Link to="/console/users">
                  <Button size="sm">Manage Staff</Button>
                </Link>
              </Can>
            </>
          }
        />

        {isLoading ? (
          <div className="space-y-6" data-testid="admin-overview-loading">
            <Grid cols={4}>
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-28 w-full" />
              ))}
            </Grid>
            <Grid cols={2}>
              <Skeleton className="h-64 w-full" />
              <Skeleton className="h-64 w-full" />
            </Grid>
          </div>
        ) : isError ? (
          <ErrorState
            title="Unable to load administration summary"
            description="Verify your connection and permissions, then retry."
            onRetry={refetch}
          />
        ) : (
          <>
            <Grid cols={4}>
              <StatTile label="Total Staff" value={data?.totalStaff || 0} icon={Users} />
              <StatTile label="Active Guests" value={data?.activeGuests || 0} icon={Shield} />
              <StatTile
                label="Locked Accounts"
                value={data?.lockedAccounts || 0}
                trend={data?.lockedAccounts > 0 ? 'down' : 'neutral'}
                delta={data?.lockedAccounts > 0 ? 'Requires review' : 'All accounts clear'}
                icon={Lock}
              />
              <StatTile label="New This Week" value={data?.newThisWeek || 0} icon={UserPlus} />
            </Grid>

            <Grid cols={2}>
              <Card>
                <CardHeader title="Staff by Role" subtitle="Active hotel team distribution" />
                <CardBody>
                  {!data?.staffByRole?.length ? (
                    <EmptyState
                      title="No staff assigned yet"
                      description="Add team members in the Staff Directory to see role coverage."
                    />
                  ) : (
                    <ul className="divide-y divide-line">
                      {data.staffByRole.map((item) => (
                        <li
                          key={item.role}
                          className="flex items-center justify-between py-3 text-sm"
                        >
                          <span className="font-medium text-ink">{item.role}</span>
                          <Badge variant="gold" className="tabular-nums">
                            {item.count}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardBody>
              </Card>

              <Card>
                <CardHeader
                  title="Recent Activity"
                  subtitle="Latest audited user & access events"
                />
                <CardBody>
                  {!data?.recentActivity?.length ? (
                    <EmptyState
                      title="No recent activity"
                      description="Security events, profile updates, and role changes will appear here."
                    />
                  ) : (
                    <ul className="divide-y divide-line">
                      {data.recentActivity.map((entry) => (
                        <li
                          key={entry._id}
                          className="flex items-start justify-between gap-4 py-3 text-sm"
                        >
                          <div>
                            <p className="font-medium text-ink">{entry.action}</p>
                            <p className="text-xs text-muted">
                              {entry.actor
                                ? `${entry.actor.firstName} ${entry.actor.lastName}`
                                : 'System'}{' '}
                              &middot; {entry.entityType}
                            </p>
                          </div>
                          <span className="tabular-nums shrink-0 text-xs text-muted">
                            {formatDate(entry.createdAt, 'MMM d, HH:mm')}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardBody>
              </Card>
            </Grid>
          </>
        )}
      </div>
    );
  }

  const opsLoading =
    (canViewHousekeeping && hkQuery.isLoading) ||
    (canViewRooms && roomsQuery.isLoading) ||
    (canViewBranches && branchesQuery.isLoading);

  const opsError =
    (!canViewHousekeeping || hkQuery.isError) &&
    (!canViewRooms || roomsQuery.isError) &&
    (!canViewBranches || branchesQuery.isError) &&
    (canViewHousekeeping || canViewRooms || canViewBranches);

  const retryOps = () => {
    if (canViewHousekeeping) hkQuery.refetch();
    if (canViewRooms) roomsQuery.refetch();
    if (canViewBranches) branchesQuery.refetch();
  };

  const activeBranch =
    roomsQuery.data?.branch ||
    branchesQuery.data?.items?.find((b) => String(b._id) === String(branchId)) ||
    branchesQuery.data?.items?.[0] ||
    null;

  return (
    <div className="space-y-8" data-testid="operations-overview-page">
      <PageHeader
        eyebrow={activeBranch?.name ? `${activeBranch.name} Operations` : 'Property Operations'}
        title="Operations Overview"
        subtitle="Live room readiness, housekeeping turnarounds, and property shortcuts for your shift."
        breadcrumbs={[{ label: 'Console', to: '/console/dashboard' }, { label: 'Overview' }]}
        actions={
          <>
            <Can permission="rooms.read">
              <Link to="/console/rooms">
                <Button variant="secondary" size="sm">
                  Live Room Rack
                </Button>
              </Link>
            </Can>
            <Can permission="housekeeping.read">
              <Link to="/console/housekeeping">
                <Button size="sm">Housekeeping Board</Button>
              </Link>
            </Can>
          </>
        }
      />

      {opsLoading ? (
        <div className="space-y-6" data-testid="admin-overview-loading">
          <Grid cols={4}>
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-28 w-full" />
            ))}
          </Grid>
          <Grid cols={2}>
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-64 w-full" />
          </Grid>
        </div>
      ) : opsError ? (
        <ErrorState
          title="Unable to load operations overview"
          description="Verify your connection and permissions, then retry."
          onRetry={retryOps}
        />
      ) : (
        <>
          <Grid cols={4}>
            {canViewHousekeeping ? (
              <>
                <StatTile
                  label="Pending & Assigned"
                  value={hkStats.pending}
                  icon={ClipboardCheck}
                />
                <StatTile label="In Progress" value={hkStats.inProgress} icon={Sparkles} />
                <StatTile
                  label="Awaiting Inspection"
                  value={hkStats.awaitingInspection}
                  icon={CheckCircle2}
                />
                <StatTile
                  label="Ready & Available Rooms"
                  value={roomStats.readyCount}
                  icon={BedDouble}
                />
              </>
            ) : (
              <>
                <StatTile label="Total Suites" value={roomStats.totalRooms} icon={BedDouble} />
                <StatTile
                  label="Ready & Available"
                  value={roomStats.readyCount}
                  icon={CheckCircle2}
                />
                <StatTile
                  label="Dirty / Cleaning"
                  value={roomStats.dirtyCount + roomStats.cleaningCount}
                  icon={Sparkles}
                />
                <StatTile
                  label="Assigned Branches"
                  value={branchesQuery.data?.items?.length || (activeBranch ? 1 : 0)}
                  icon={Building2}
                />
              </>
            )}
          </Grid>

          <Grid cols={2}>
            {canViewHousekeeping && (
              <Card>
                <CardHeader
                  title="Active Housekeeping Queue"
                  subtitle="Priority room turnarounds requiring attention or inspection"
                />
                <CardBody>
                  {hkStats.activeList.length === 0 ? (
                    <EmptyState
                      title="All room tasks complete"
                      description="No pending or awaiting-inspection housekeeping tasks remain."
                    />
                  ) : (
                    <ul className="divide-y divide-line">
                      {hkStats.activeList.map((task) => (
                        <li
                          key={task._id}
                          className="flex items-center justify-between gap-3 py-3 text-sm"
                        >
                          <div>
                            <p className="font-medium text-ink">
                              Room {task.room?.roomNumber || '—'} &middot; {task.taskType}
                            </p>
                            <p className="text-xs text-muted">
                              {task.assignedTo
                                ? `${task.assignedTo.firstName} ${task.assignedTo.lastName}`
                                : 'Unassigned'}
                            </p>
                          </div>
                          <StatusPill status={task.status} />
                        </li>
                      ))}
                    </ul>
                  )}
                </CardBody>
              </Card>
            )}

            <Card>
              <CardHeader
                title="Room Readiness Status"
                subtitle={
                  activeBranch?.name
                    ? `Live suite breakdown at ${activeBranch.name}`
                    : 'Live suite status counts'
                }
              />
              <CardBody>
                {roomStats.breakdown.length === 0 ? (
                  <EmptyState
                    title="No room status data available"
                    description="Open the Live Room Rack or Branches view to inspect property inventory."
                  />
                ) : (
                  <ul className="divide-y divide-line">
                    {roomStats.breakdown.map(([status, count]) => (
                      <li key={status} className="flex items-center justify-between py-3 text-sm">
                        <StatusPill status={status} />
                        <span className="tabular-nums font-semibold text-ink">{count}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          </Grid>
        </>
      )}
    </div>
  );
}
