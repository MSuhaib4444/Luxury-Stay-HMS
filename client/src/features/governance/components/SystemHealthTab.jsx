import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, Cpu, Database, RefreshCw, Shield, Wrench } from 'lucide-react';
import { useAuthStore } from '../../../app/providers/authStore.js';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  ErrorState,
  Input,
  Select,
  Skeleton,
  StatTile,
  Switch,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { governanceApi } from '../api/governanceApi.js';

function TelemetrySparkline({ points = [] }) {
  if (!points.length) return null;
  const maxErr = Math.max(1, ...points.map((p) => p.errors || 0));
  const maxReq = Math.max(1, ...points.map((p) => p.requests || 0));
  const width = 480;
  const height = 84;

  const toPolyline = (key, maxVal) =>
    points
      .map((p, i) => {
        const x = points.length === 1 ? width / 2 : (i / (points.length - 1)) * width;
        const y = height - ((p[key] || 0) / maxVal) * (height - 12) - 6;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  return (
    <div className="space-y-2">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-24 w-full overflow-visible rounded-[var(--radius-control)] border border-line bg-ivory/70 p-2"
        role="img"
        aria-label="Recent request and error telemetry sparkline"
      >
        <polyline
          fill="none"
          stroke="#B58E4C"
          strokeWidth="2"
          points={toPolyline('requests', maxReq)}
        />
        <polyline
          fill="none"
          stroke="#B24A45"
          strokeWidth="2"
          points={toPolyline('errors', maxErr)}
        />
      </svg>
      <div className="flex items-center justify-between text-[11px] text-muted">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full bg-gold" /> Log Events Window
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full bg-danger" /> Error Signals
        </span>
      </div>
    </div>
  );
}

export function SystemHealthTab() {
  const queryClient = useQueryClient();
  const role = useAuthStore((s) => s.role);
  const isSuperAdmin = role === 'Super Admin';

  const [logLevel, setLogLevel] = useState('all');
  const [logSearch, setLogSearch] = useState('');
  const [savingMaint, setSavingMaint] = useState(false);
  const [maintForm, setMaintForm] = useState({
    maintenanceMode: false,
    message: '',
    startAt: '',
    endAt: '',
  });

  const healthQuery = useQuery({
    queryKey: ['admin-system-health'],
    queryFn: () => governanceApi.getSystemHealth(),
  });

  const logsQuery = useQuery({
    queryKey: ['admin-system-logs', logLevel, logSearch],
    queryFn: () => governanceApi.listSystemLogs({ level: logLevel, search: logSearch, limit: 80 }),
  });

  const maintQuery = useQuery({
    queryKey: ['admin-system-maintenance'],
    queryFn: () => governanceApi.getMaintenanceStatus(),
  });

  useEffect(() => {
    if (!maintQuery.data) return;
    setMaintForm({
      maintenanceMode: Boolean(maintQuery.data.maintenanceMode),
      message: maintQuery.data.message || '',
      startAt: maintQuery.data.startAt || '',
      endAt: maintQuery.data.endAt || '',
    });
  }, [maintQuery.data]);

  const handleSaveMaintenance = async (e) => {
    e.preventDefault();
    setSavingMaint(true);
    try {
      await governanceApi.updateMaintenanceStatus(maintForm);
      queryClient.invalidateQueries({ queryKey: ['admin-system-maintenance'] });
      queryClient.invalidateQueries({ queryKey: ['public-system-status'] });
      toast.success('Maintenance banner configuration updated.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to update maintenance banner');
    } finally {
      setSavingMaint(false);
    }
  };

  if (healthQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (healthQuery.isError) {
    return (
      <ErrorState
        message={healthQuery.error?.response?.data?.message || 'Failed to load diagnostics'}
        onRetry={() => healthQuery.refetch()}
      />
    );
  }

  const h = healthQuery.data;
  const totalQueues =
    (h.queues?.pendingDataRequests || 0) +
    (h.queues?.openMaintenanceTickets || 0) +
    (h.queues?.pendingHousekeepingTasks || 0) +
    (h.queues?.pendingRefunds || 0);

  return (
    <div className="space-y-6" data-testid="system-health-tab">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="API Uptime"
          value={Math.floor((h.uptimeSeconds || 0) / 60)}
          formatter={(v) => `${Math.round(v)} min`}
          delta={`Node ${h.nodeVersion || 'LTS'}`}
          icon={Activity}
        />
        <StatTile
          label="Database Ping"
          value={h.database?.latencyMs ?? 0}
          formatter={(v) => `${Math.round(v)} ms`}
          delta={h.database?.state === 'connected' ? 'Atlas Connected' : h.database?.state}
          trend={h.database?.state === 'connected' ? 'up' : 'down'}
          icon={Database}
        />
        <StatTile
          label="Heap Memory Used"
          value={h.memory?.heapUsedMb ?? 0}
          formatter={(v) => `${Math.round(v)} MB`}
          delta={`RSS ${h.memory?.rssMb ?? 0} MB`}
          icon={Cpu}
        />
        <StatTile
          label="Active Operational Queues"
          value={totalQueues}
          delta={`${h.queues?.pendingDataRequests || 0} GDPR · ${h.queues?.pendingRefunds || 0} Refunds`}
          icon={Shield}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Telemetry & 24h Audit Velocity"
            subtitle={`${h.errorMetrics?.recentAuditEvents24h ?? h.recentAuditCount24h ?? 0} audited operations logged in the past 24 hours (${h.errorMetrics?.errorRatePercent ?? 0}% error rate)`}
          />
          <CardBody className="space-y-4">
            <TelemetrySparkline points={h.sparkline || []} />
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-line bg-ivory px-3.5 py-2.5 text-xs">
              <span>
                Last Verified Backup:{' '}
                <strong>
                  {h.lastBackup?.completedAt
                    ? new Date(h.lastBackup.completedAt).toLocaleString()
                    : 'Not yet taken'}
                </strong>
              </span>
              <Link to="/console/settings">
                <Button size="sm" variant="ghost">
                  Password &amp; 2FA Policy
                </Button>
              </Link>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Maintenance Banner & Booking Pause"
            subtitle="Super Admin switch to display downtime notices and pause online guest checkout"
          />
          <CardBody>
            <form onSubmit={handleSaveMaintenance} className="space-y-3.5">
              <div className="flex items-center justify-between rounded-[var(--radius-control)] border border-line bg-ivory px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <Wrench className="h-4 w-4 text-gold" strokeWidth={1.5} />
                  <span className="text-sm font-medium text-ink">Enable Maintenance Mode</span>
                </div>
                <Switch
                  checked={maintForm.maintenanceMode}
                  disabled={!isSuperAdmin}
                  onChange={(v) => setMaintForm((m) => ({ ...m, maintenanceMode: v }))}
                  aria-label="Enable maintenance mode"
                  data-testid="maintenance-mode-switch"
                />
              </div>

              <Textarea
                label="Guest Maintenance Message"
                rows={2}
                disabled={!isSuperAdmin}
                value={maintForm.message}
                onChange={(e) => setMaintForm((m) => ({ ...m, message: e.target.value }))}
                placeholder="Scheduled reservation upgrade window..."
                data-testid="maintenance-message-input"
              />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  label="Window Start Label"
                  disabled={!isSuperAdmin}
                  value={maintForm.startAt}
                  onChange={(e) => setMaintForm((m) => ({ ...m, startAt: e.target.value }))}
                  placeholder="2026-12-10 02:00 UTC"
                />
                <Input
                  label="Expected Completion Label"
                  disabled={!isSuperAdmin}
                  value={maintForm.endAt}
                  onChange={(e) => setMaintForm((m) => ({ ...m, endAt: e.target.value }))}
                  placeholder="2026-12-10 02:30 UTC"
                />
              </div>

              {isSuperAdmin ? (
                <Button
                  type="submit"
                  size="sm"
                  loading={savingMaint}
                  data-testid="save-maintenance-btn"
                >
                  Save Maintenance Window
                </Button>
              ) : (
                <p className="text-xs text-muted">
                  Only Super Administrators may publish chain-wide maintenance notices.
                </p>
              )}
            </form>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Background Scheduler Telemetry"
          subtitle="Live cron job health and execution counters"
        />
        <CardBody>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
            {(h.jobs || []).map((job) => (
              <div
                key={job.name}
                className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-line bg-ivory px-3.5 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-ink">{job.name}</p>
                  <p className="font-mono text-[11px] text-muted">
                    {job.schedule} · Runs: {job.runCount || 0}
                  </p>
                </div>
                <Badge
                  variant={
                    job.lastStatus === 'error'
                      ? 'danger'
                      : job.lastStatus === 'ok'
                        ? 'success'
                        : 'neutral'
                  }
                >
                  {job.lastStatus || 'idle'}
                </Badge>
              </div>
            ))}
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Redacted System Logs"
          subtitle="Tokens, passwords, and payment card digits are automatically scrubbed"
          actions={
            <Button
              size="sm"
              variant="ghost"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />}
              onClick={() => logsQuery.refetch()}
            >
              Refresh
            </Button>
          }
        />
        <CardBody className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Select
              aria-label="Log level filter"
              value={logLevel}
              onChange={(e) => setLogLevel(e.target.value)}
              options={[
                { value: 'all', label: 'All Levels' },
                { value: 'error', label: 'Error' },
                { value: 'warn', label: 'Warning' },
                { value: 'info', label: 'Info' },
              ]}
              className="w-36"
            />
            <Input
              aria-label="Search logs"
              placeholder="Filter log lines..."
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              className="w-64"
            />
          </div>

          <div
            className="max-h-72 overflow-auto rounded-[var(--radius-control)] border border-line bg-ink p-3 font-mono text-[11px] text-sand"
            data-testid="system-logs-viewer"
          >
            {(logsQuery.data?.items || []).length === 0 ? (
              <p className="text-sand/60">No matching redacted log entries buffered.</p>
            ) : (
              (logsQuery.data?.items || []).map((entry, idx) => (
                <div key={`${entry.timestamp}-${idx}`} className="border-b border-ivory/10 py-1.5">
                  <span className="text-gold-light">[{String(entry.level).toUpperCase()}]</span>{' '}
                  <span className="text-sand/60">
                    {entry.timestamp ? new Date(entry.timestamp).toLocaleTimeString() : ''}
                  </span>{' '}
                  <span>{entry.message}</span>
                </div>
              ))
            )}
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
