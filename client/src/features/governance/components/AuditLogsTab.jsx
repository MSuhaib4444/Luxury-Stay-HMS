import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Eye, Search } from 'lucide-react';
import { useAuthStore } from '../../../app/providers/authStore.js';
import {
  Badge,
  Button,
  DataTable,
  Drawer,
  ErrorState,
  Input,
  Select,
  toast,
} from '../../../shared/components/index.js';
import { governanceApi, triggerFileDownload } from '../api/governanceApi.js';

export function AuditLogsTab() {
  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [entityType, setEntityType] = useState('');
  const [action, setAction] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [inspectedEntry, setInspectedEntry] = useState(null);
  const [exporting, setExporting] = useState('');

  const params = {
    page,
    limit: 20,
    ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
    ...(search.trim() ? { search: search.trim() } : {}),
    ...(entityType ? { entityType } : {}),
    ...(action ? { action } : {}),
    ...(fromDate ? { from: fromDate } : {}),
    ...(toDate ? { to: toDate } : {}),
  };

  const query = useQuery({
    queryKey: ['admin-audit-logs', params],
    queryFn: () => governanceApi.listAuditLogs(params),
  });

  const handleExport = async (format) => {
    setExporting(format);
    try {
      const blob = await governanceApi.downloadAuditExport(format, params);
      triggerFileDownload(
        blob,
        `luxurystay-audit-logs-${new Date().toISOString().slice(0, 10)}.${format}`
      );
      toast.success(`Audit ledger exported as ${format.toUpperCase()}.`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Audit export failed');
    } finally {
      setExporting('');
    }
  };

  if (query.isError) {
    return (
      <ErrorState
        message={query.error?.response?.data?.message || 'Failed to load audit logs'}
        onRetry={() => query.refetch()}
      />
    );
  }

  const items = query.data?.items || [];
  const total = query.data?.total || 0;
  const totalPages = query.data?.totalPages || 1;
  const actionOptions = (query.data?.facets?.actions || []).map((a) => ({ value: a, label: a }));
  const entityOptions = (query.data?.facets?.entityTypes || []).map((e) => ({
    value: e,
    label: e,
  }));

  const columns = [
    {
      key: 'createdAt',
      label: 'Timestamp',
      numeric: true,
      render: (row) => (
        <span className="text-xs text-slate whitespace-nowrap">
          {row.createdAt ? new Date(row.createdAt).toLocaleString() : '—'}
        </span>
      ),
    },
    {
      key: 'actor',
      label: 'Actor & Role',
      render: (row) => (
        <div className="text-xs">
          <p className="font-medium text-ink">
            {row.actor ? `${row.actor.firstName} ${row.actor.lastName}` : 'System'}
          </p>
          <p className="text-muted">{row.actorRole || 'Automated'}</p>
        </div>
      ),
    },
    {
      key: 'action',
      label: 'Action',
      render: (row) => <Badge variant="gold">{row.action}</Badge>,
    },
    {
      key: 'entityType',
      label: 'Entity',
      render: (row) => (
        <div className="text-xs">
          <p className="font-medium text-ink">{row.entityType || '—'}</p>
          {row.entityId && <p className="font-mono text-[11px] text-muted">{row.entityId}</p>}
        </div>
      ),
    },
    {
      key: 'branch',
      label: 'Branch',
      render: (row) => (
        <span className="text-xs text-slate">
          {row.branch?.code || row.branch?.name || 'Global'}
        </span>
      ),
    },
    {
      key: 'ip',
      label: 'IP / Request',
      render: (row) => (
        <div className="text-[11px] text-muted">
          <p>{row.ip || 'Internal'}</p>
          {row.requestId && <p className="font-mono">{String(row.requestId).slice(0, 12)}</p>}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4" data-testid="audit-logs-tab">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate">
          Immutable chronological ledger with automatic secret redaction.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            leftIcon={<Download className="h-4 w-4" strokeWidth={1.5} />}
            loading={exporting === 'csv'}
            onClick={() => handleExport('csv')}
            data-testid="audit-export-csv-btn"
          >
            Export CSV
          </Button>
          <Button
            size="sm"
            variant="outline"
            leftIcon={<Download className="h-4 w-4" strokeWidth={1.5} />}
            loading={exporting === 'json'}
            onClick={() => handleExport('json')}
            data-testid="audit-export-json-btn"
          >
            Export JSON
          </Button>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={items}
        keyField="_id"
        loading={query.isLoading}
        page={page}
        totalPages={totalPages}
        total={total}
        onPageChange={setPage}
        emptyTitle="No matching audit entries"
        emptyDescription="Broaden your date window or filter criteria to inspect older activity."
        searchSlot={
          <div className="relative w-full min-w-[210px] sm:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
              strokeWidth={1.5}
            />
            <Input
              aria-label="Search audit log"
              placeholder="Search action, entity, IP..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              inputClassName="pl-9 py-1.5 text-sm"
              data-testid="audit-search-input"
            />
          </div>
        }
        filtersSlot={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Filter by entity"
              value={entityType}
              onChange={(e) => {
                setEntityType(e.target.value);
                setPage(1);
              }}
              options={[{ value: '', label: 'All Entities' }, ...entityOptions]}
              className="w-40"
            />
            <Select
              aria-label="Filter by action"
              value={action}
              onChange={(e) => {
                setAction(e.target.value);
                setPage(1);
              }}
              options={[{ value: '', label: 'All Actions' }, ...actionOptions]}
              className="w-44"
            />
            <Input
              aria-label="From date"
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
              className="w-36"
            />
            <Input
              aria-label="To date"
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
              className="w-36"
            />
          </div>
        }
        renderRowActions={(row) => (
          <Button
            size="sm"
            variant="ghost"
            leftIcon={<Eye className="h-3.5 w-3.5" strokeWidth={1.5} />}
            onClick={() => setInspectedEntry(row)}
            data-testid={`audit-inspect-${row._id}`}
          >
            Inspect
          </Button>
        )}
      />

      <Drawer
        open={Boolean(inspectedEntry)}
        onClose={() => setInspectedEntry(null)}
        title="Audit Event Snapshot"
        subtitle={
          inspectedEntry
            ? `${inspectedEntry.action} · ${inspectedEntry.entityType || 'Record'}`
            : ''
        }
        size="lg"
      >
        {inspectedEntry && (
          <div className="space-y-5 text-xs" data-testid="audit-diff-drawer">
            <div className="grid grid-cols-1 gap-3 rounded-[var(--radius-control)] border border-line bg-white p-4 sm:grid-cols-2">
              <div>
                <p className="text-muted">Actor</p>
                <p className="font-semibold text-ink">
                  {inspectedEntry.actor
                    ? `${inspectedEntry.actor.firstName} ${inspectedEntry.actor.lastName} (${inspectedEntry.actor.email})`
                    : 'Automated / Anonymous'}
                </p>
              </div>
              <div>
                <p className="text-muted">Timestamp</p>
                <p className="font-semibold text-ink">
                  {new Date(inspectedEntry.createdAt).toLocaleString()}
                </p>
              </div>
              <div>
                <p className="text-muted">Request ID &amp; IP</p>
                <p className="font-mono text-ink">
                  {inspectedEntry.requestId || '—'} · {inspectedEntry.ip || '—'}
                </p>
              </div>
              <div>
                <p className="text-muted">User Agent</p>
                <p className="truncate text-slate">{inspectedEntry.userAgent || '—'}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <p className="font-semibold uppercase tracking-wider text-muted">Before Snapshot</p>
                <pre className="max-h-72 overflow-auto rounded-[var(--radius-control)] border border-line bg-white p-3 font-mono text-[11px] text-slate">
                  {inspectedEntry.before
                    ? JSON.stringify(inspectedEntry.before, null, 2)
                    : 'No previous state recorded'}
                </pre>
              </div>

              <div className="space-y-1.5">
                <p className="font-semibold uppercase tracking-wider text-gold">After / Payload</p>
                <pre className="max-h-72 overflow-auto rounded-[var(--radius-control)] border border-line bg-white p-3 font-mono text-[11px] text-ink">
                  {inspectedEntry.after
                    ? JSON.stringify(inspectedEntry.after, null, 2)
                    : 'No post-change snapshot'}
                </pre>
              </div>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
