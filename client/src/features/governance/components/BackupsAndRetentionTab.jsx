import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Download, RefreshCw, RotateCcw } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  DataTable,
  ErrorState,
  Input,
  Modal,
  toast,
} from '../../../shared/components/index.js';
import { governanceApi, triggerFileDownload } from '../api/governanceApi.js';

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function BackupsAndRetentionTab() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [runningBackup, setRunningBackup] = useState(false);
  const [runningRetention, setRunningRetention] = useState(false);
  const [retentionStats, setRetentionStats] = useState(null);
  const [restoreTarget, setRestoreTarget] = useState(null);
  const [confirmPhrase, setConfirmPhrase] = useState('');
  const [restoring, setRestoring] = useState(false);

  const backupsQuery = useQuery({
    queryKey: ['admin-backups', page],
    queryFn: () => governanceApi.listBackups({ page, limit: 15 }),
  });

  const handleRunBackup = async () => {
    setRunningBackup(true);
    try {
      const res = await governanceApi.runBackup();
      queryClient.invalidateQueries({ queryKey: ['admin-backups'] });
      queryClient.invalidateQueries({ queryKey: ['admin-system-health'] });
      toast.success(`Backup created (${res.backup?.storageKey || 'verified archive'}).`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Backup job failed');
    } finally {
      setRunningBackup(false);
    }
  };

  const handleRunRetention = async () => {
    setRunningRetention(true);
    try {
      const stats = await governanceApi.runRetentionPolicy();
      setRetentionStats(stats);
      toast.success('Data retention policy cleanup executed.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Retention policy run failed');
    } finally {
      setRunningRetention(false);
    }
  };

  const handleDownload = async (row) => {
    try {
      const blob = await governanceApi.downloadBackup(row._id);
      triggerFileDownload(blob, row.storageKey || 'luxurystay-backup.json.gz');
      toast.success('Verified archive downloaded.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Download failed');
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreTarget) return;
    setRestoring(true);
    try {
      await governanceApi.restoreBackup(restoreTarget._id, confirmPhrase.trim());
      setRestoreTarget(null);
      setConfirmPhrase('');
      queryClient.invalidateQueries({ queryKey: ['admin-backups'] });
      toast.success('Database restored cleanly from archive.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Restore failed');
    } finally {
      setRestoring(false);
    }
  };

  if (backupsQuery.isError) {
    return (
      <ErrorState
        message={backupsQuery.error?.response?.data?.message || 'Unable to load backup history'}
        onRetry={() => backupsQuery.refetch()}
      />
    );
  }

  const columns = [
    {
      key: 'createdAt',
      label: 'Created',
      numeric: true,
      render: (row) => (
        <span className="text-xs text-slate">{new Date(row.createdAt).toLocaleString()}</span>
      ),
    },
    {
      key: 'type',
      label: 'Trigger',
      render: (row) => <Badge variant={row.type === 'Manual' ? 'gold' : 'info'}>{row.type}</Badge>,
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => (
        <Badge
          variant={
            row.status === 'Completed' ? 'success' : row.status === 'Failed' ? 'danger' : 'warning'
          }
        >
          {row.status}
        </Badge>
      ),
    },
    {
      key: 'sizeBytes',
      label: 'Size & Duration',
      numeric: true,
      render: (row) => (
        <span className="text-xs text-ink">
          {formatBytes(row.sizeBytes)} · {row.durationMs || 0}ms
        </span>
      ),
    },
    {
      key: 'checksum',
      label: 'SHA-256 Checksum',
      render: (row) => (
        <span className="font-mono text-[11px] text-muted">
          {row.checksum ? `${row.checksum.slice(0, 14)}…` : '—'}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6" data-testid="backups-retention-tab">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Encrypted Storage Backups"
            subtitle="Gzipped snapshots stored outside public web paths with SHA-256 checksums"
          />
          <CardBody className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate">
              <p>Automated cron runs daily at 03:00 UTC.</p>
              <p className="mt-1 font-mono text-[11px] text-muted">
                CLI Recovery: npm run restore-backup -- --file &lt;name.json.gz&gt; --confirm YES
              </p>
            </div>
            <Button
              size="sm"
              leftIcon={<Archive className="h-4 w-4" strokeWidth={1.5} />}
              loading={runningBackup}
              onClick={handleRunBackup}
              data-testid="run-backup-btn"
            >
              Run Backup Now
            </Button>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Data Retention Cleanup"
            subtitle="Enforces configurable expiry on audit logs, anonymous cookies, and old logs"
          />
          <CardBody className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate">
              {retentionStats ? (
                <p>
                  Cleaned {retentionStats.deletedAuditLogs} expired audit rows,{' '}
                  {retentionStats.deletedCookieConsents} stale cookies,{' '}
                  {retentionStats.deletedExpiredHolds} holds.
                </p>
              ) : (
                <p>Automated cleanup runs nightly at 03:15 UTC based on Governance settings.</p>
              )}
            </div>
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<RefreshCw className="h-4 w-4" strokeWidth={1.5} />}
              loading={runningRetention}
              onClick={handleRunRetention}
              data-testid="run-retention-btn"
            >
              Run Retention Now
            </Button>
          </CardBody>
        </Card>
      </div>

      <DataTable
        columns={columns}
        data={backupsQuery.data?.items || []}
        keyField="_id"
        loading={backupsQuery.isLoading}
        page={page}
        totalPages={backupsQuery.data?.totalPages || 1}
        total={backupsQuery.data?.total || 0}
        onPageChange={setPage}
        emptyTitle="No backup archives yet"
        emptyDescription="Trigger your first manual archive above to verify snapshot integrity."
        renderRowActions={(row) =>
          row.status === 'Completed' ? (
            <div className="flex justify-end gap-1.5">
              <Button
                size="sm"
                variant="ghost"
                leftIcon={<Download className="h-3.5 w-3.5" strokeWidth={1.5} />}
                onClick={() => handleDownload(row)}
              >
                Download
              </Button>
              <Button
                size="sm"
                variant="outline"
                leftIcon={<RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />}
                onClick={() => {
                  setRestoreTarget(row);
                  setConfirmPhrase('');
                }}
              >
                Restore
              </Button>
            </div>
          ) : (
            <span className="text-xs text-danger">{row.error || 'Unavailable'}</span>
          )
        }
      />

      <Modal
        open={Boolean(restoreTarget)}
        onClose={() => setRestoreTarget(null)}
        title="Verify Archive Restore"
        subtitle={restoreTarget?.storageKey || ''}
        footer={
          <>
            <Button variant="ghost" onClick={() => setRestoreTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={restoring}
              disabled={confirmPhrase.trim() !== 'CONFIRM_RESTORE'}
              onClick={handleConfirmRestore}
              data-testid="confirm-restore-btn"
            >
              Execute Restore
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-xs text-slate">
          <div className="rounded-[var(--radius-control)] border border-danger/35 bg-danger/10 p-3 text-ink">
            Restoring from an archive overwrites matching records across system collections after
            verifying the archive&apos;s SHA-256 digest. Only perform this action during a scheduled
            maintenance window.
          </div>
          <Input
            label='Type "CONFIRM_RESTORE" to unlock'
            value={confirmPhrase}
            onChange={(e) => setConfirmPhrase(e.target.value)}
            placeholder="CONFIRM_RESTORE"
          />
        </div>
      </Modal>
    </div>
  );
}
