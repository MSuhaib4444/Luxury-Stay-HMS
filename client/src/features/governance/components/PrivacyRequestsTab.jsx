import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, XCircle } from 'lucide-react';
import {
  Badge,
  Button,
  DataTable,
  ErrorState,
  Modal,
  Select,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { governanceApi } from '../api/governanceApi.js';

const STATUS_BADGE = {
  Pending: 'warning',
  InProgress: 'info',
  Completed: 'success',
  Rejected: 'danger',
};

export function PrivacyRequestsTab() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [activeRow, setActiveRow] = useState(null);
  const [decision, setDecision] = useState('Complete');
  const [notes, setNotes] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const query = useQuery({
    queryKey: ['admin-privacy-requests', page, statusFilter, typeFilter],
    queryFn: () =>
      governanceApi.listDataRequests({
        page,
        limit: 20,
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(typeFilter ? { type: typeFilter } : {}),
      }),
  });

  const handleOpenModal = (row, nextDecision) => {
    setActiveRow(row);
    setDecision(nextDecision);
    setNotes(row.notes || '');
    setRejectionReason('');
  };

  const handleConfirmProcess = async () => {
    if (!activeRow) return;
    setSubmitting(true);
    try {
      await governanceApi.processDataRequest(activeRow._id, {
        action: decision,
        notes,
        ...(decision === 'Reject' ? { rejectionReason } : {}),
      });
      setActiveRow(null);
      queryClient.invalidateQueries({ queryKey: ['admin-privacy-requests'] });
      queryClient.invalidateQueries({ queryKey: ['admin-audit-logs'] });
      toast.success(`Data subject request ${decision === 'Complete' ? 'fulfilled' : 'updated'}.`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to process GDPR request');
    } finally {
      setSubmitting(false);
    }
  };

  if (query.isError) {
    return (
      <ErrorState
        message={query.error?.response?.data?.message || 'Failed to load privacy queue'}
        onRetry={() => query.refetch()}
      />
    );
  }

  const items = query.data?.items || [];

  const columns = [
    {
      key: 'requestNumber',
      label: 'Reference',
      render: (row) => (
        <div className="text-xs">
          <p className="font-semibold text-ink">{row.requestNumber || String(row._id).slice(-6)}</p>
          <p className="text-muted">{row.type}</p>
        </div>
      ),
    },
    {
      key: 'subject',
      label: 'Data Subject',
      render: (row) => (
        <div className="text-xs">
          <p className="font-medium text-ink">
            {row.guest ? `${row.guest.firstName} ${row.guest.lastName}` : 'Archived Guest'}
          </p>
          <p className="text-muted">{row.guest?.email || row.subjectEmail || 'Redacted'}</p>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant={STATUS_BADGE[row.status] || 'neutral'}>{row.status}</Badge>
          {row.isOverdue && <Badge variant="danger">SLA Overdue</Badge>}
        </div>
      ),
    },
    {
      key: 'slaDueAt',
      label: 'SLA Deadline',
      numeric: true,
      render: (row) => (
        <div className="text-xs">
          <p className="text-ink">
            {row.slaDueAt ? new Date(row.slaDueAt).toLocaleDateString() : '—'}
          </p>
          {!['Completed', 'Rejected'].includes(row.status) && (
            <p className={row.isOverdue ? 'text-danger' : 'text-muted'}>
              {row.isOverdue
                ? `${Math.abs(row.slaRemainingDays || 0)}d overdue`
                : `${row.slaRemainingDays ?? 30}d remaining`}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'notes',
      label: 'Details',
      render: (row) => (
        <div className="max-w-xs text-xs text-slate">
          {row.auditSummary || row.notes || 'Standard GDPR data subject request'}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4" data-testid="privacy-requests-tab">
      <DataTable
        columns={columns}
        data={items}
        keyField="_id"
        loading={query.isLoading}
        page={page}
        totalPages={query.data?.totalPages || 1}
        total={query.data?.total || 0}
        onPageChange={setPage}
        emptyTitle="Privacy request queue clear"
        emptyDescription="Guest exports, rectification claims, and erasure requests appear here."
        filtersSlot={
          <div className="flex flex-wrap gap-2">
            <Select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              options={[
                { value: '', label: 'All Statuses' },
                { value: 'Pending', label: 'Pending' },
                { value: 'InProgress', label: 'In Progress' },
                { value: 'Completed', label: 'Completed' },
                { value: 'Rejected', label: 'Rejected' },
              ]}
              className="w-40"
            />
            <Select
              aria-label="Filter by request type"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              options={[
                { value: '', label: 'All Types' },
                { value: 'Export', label: 'Export' },
                { value: 'Rectification', label: 'Rectification' },
                { value: 'Erasure', label: 'Erasure' },
              ]}
              className="w-44"
            />
          </div>
        }
        renderRowActions={(row) => {
          const closed = ['Completed', 'Rejected'].includes(row.status);
          if (closed) {
            return <span className="text-xs text-muted">Finalised</span>;
          }
          return (
            <div className="flex flex-wrap justify-end gap-1.5">
              {row.status === 'Pending' && (
                <Button
                  size="sm"
                  variant="ghost"
                  leftIcon={<Clock className="h-3.5 w-3.5" strokeWidth={1.5} />}
                  onClick={() => handleOpenModal(row, 'InProgress')}
                >
                  Start
                </Button>
              )}
              <Button
                size="sm"
                variant="secondary"
                leftIcon={<CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />}
                onClick={() => handleOpenModal(row, 'Complete')}
                data-testid={`dsr-complete-${row._id}`}
              >
                Fulfill
              </Button>
              <Button
                size="sm"
                variant="ghost"
                leftIcon={<XCircle className="h-3.5 w-3.5 text-danger" strokeWidth={1.5} />}
                onClick={() => handleOpenModal(row, 'Reject')}
              >
                Reject
              </Button>
            </div>
          );
        }}
      />

      <Modal
        open={Boolean(activeRow)}
        onClose={() => setActiveRow(null)}
        title={
          decision === 'Complete'
            ? `Fulfill ${activeRow?.type || ''} Request`
            : decision === 'Reject'
              ? 'Reject Data Request'
              : 'Mark Request In Progress'
        }
        subtitle={activeRow ? `${activeRow.requestNumber} · ${activeRow.subjectEmail}` : ''}
        footer={
          <>
            <Button variant="ghost" onClick={() => setActiveRow(null)}>
              Cancel
            </Button>
            <Button
              variant={
                decision === 'Reject' || activeRow?.type === 'Erasure' ? 'danger' : 'primary'
              }
              loading={submitting}
              onClick={handleConfirmProcess}
              data-testid="dsr-confirm-action-btn"
            >
              Confirm {decision}
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-sm text-slate">
          {decision === 'Complete' && activeRow?.type === 'Erasure' && (
            <div className="rounded-[var(--radius-control)] border border-danger/35 bg-danger/10 p-3 text-xs text-ink">
              Fulfilling an erasure request immediately anonymises the guest&apos;s personal
              profile, sign-in credentials, and booking contact fields while preserving statutory
              invoices and folios.
            </div>
          )}

          {decision === 'Complete' &&
            activeRow?.type === 'Rectification' &&
            activeRow?.correctionFields && (
              <div className="rounded-[var(--radius-control)] border border-line bg-white p-3 text-xs">
                <p className="mb-1 font-semibold text-ink">Fields to apply:</p>
                <pre className="font-mono text-slate">
                  {JSON.stringify(activeRow.correctionFields, null, 2)}
                </pre>
              </div>
            )}

          {decision === 'Reject' && (
            <Textarea
              label="Rejection Reason (Required)"
              rows={2}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="Explain lawful retention grounds or verification failure..."
            />
          )}

          <Textarea
            label="Internal Processing Notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Audit notes for GDPR compliance record..."
          />
        </div>
      </Modal>
    </div>
  );
}
