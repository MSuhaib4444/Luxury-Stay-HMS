import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, XCircle } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  Skeleton,
  StatusPill,
  toast,
} from '../../../shared/components/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { formatDate, formatMoney } from '../../../shared/utils/format.js';
import { billingApi } from '../api/billingApi.js';

export function RefundQueueTab({ branchId, currency = 'USD' }) {
  const queryClient = useQueryClient();
  const { can } = usePermission();
  const [statusFilter, setStatusFilter] = useState('Pending');
  const [busyId, setBusyId] = useState(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['billing-refunds', branchId, statusFilter],
    queryFn: () =>
      billingApi.listRefunds({
        branchId,
        ...(statusFilter !== 'All' ? { status: statusFilter } : {}),
      }),
    enabled: Boolean(branchId),
  });

  const handleDecision = async (refundId, decision) => {
    setBusyId(refundId);
    try {
      await billingApi.decideRefund(refundId, {
        decision,
        notes: `${decision} from Finance Approval Queue`,
      });
      toast.success(`Refund ${decision.toLowerCase()}.`);
      await refetch();
      queryClient.invalidateQueries({ queryKey: ['billing-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['billing-folios'] });
    } catch (err) {
      toast.error(err?.response?.data?.message || `Unable to ${decision.toLowerCase()} refund`);
    } finally {
      setBusyId(null);
    }
  };

  const items = data?.items || [];

  return (
    <Card data-testid="refund-queue-panel">
      <CardHeader
        title="Refund Request & Approval Queue"
        subtitle="Audit-logged refund requests above or within property threshold"
        action={
          <div className="flex gap-1.5">
            {['Pending', 'Succeeded', 'Rejected', 'All'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-[var(--radius-control)] border px-2.5 py-1 text-xs font-medium ${
                  statusFilter === st
                    ? 'border-gold bg-navy text-ivory'
                    : 'border-line bg-white text-ink'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        }
      />
      <CardBody>
        {isLoading ? (
          <Skeleton className="h-44 w-full" />
        ) : isError ? (
          <ErrorState
            title="Unable to load refund queue"
            description="Could not retrieve refund requests."
            onRetry={refetch}
          />
        ) : items.length === 0 ? (
          <EmptyState
            title="No refund requests in this view"
            description="Refund requests awaiting approval or processed reversals appear here."
          />
        ) : (
          <div className="space-y-3">
            {items.map((r) => {
              const needsManagerOverride = r.isAboveThreshold && !can('billing.override');
              return (
                <div
                  key={r._id}
                  data-testid={`refund-row-${r._id}`}
                  className="flex flex-col justify-between gap-3 rounded-[var(--radius-control)] border border-line bg-ivory/50 p-4 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink">
                        {r.refundNumber || r.providerRef || 'REFUND'}
                      </span>
                      <StatusPill status={r.status} />
                      {r.isAboveThreshold && (
                        <Badge variant="warning">Above Manager Threshold</Badge>
                      )}
                    </div>
                    <p className="text-xs text-slate">
                      Folio {r.folio?.folioNumber} ({r.folio?.booking?.reference}) · Method:{' '}
                      {r.payment?.method} · Requested {formatDate(r.requestedAt || r.createdAt)} by{' '}
                      {r.requestedBy?.firstName} {r.requestedBy?.lastName}
                    </p>
                    <p className="text-xs text-ink">Reason: {r.reason}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="tabular-nums font-serif text-xl font-semibold text-danger">
                      {formatMoney(r.amountMinor, currency)}
                    </span>
                    {r.status === 'Pending' && can('billing.refund') && (
                      <div className="flex gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          disabled={needsManagerOverride}
                          loading={busyId === r._id}
                          leftIcon={<CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />}
                          onClick={() => handleDecision(r._id, 'Approved')}
                          data-testid={`approve-refund-btn-${r._id}`}
                        >
                          {needsManagerOverride ? 'Manager Required' : 'Approve'}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="danger"
                          loading={busyId === r._id}
                          leftIcon={<XCircle className="h-3.5 w-3.5" strokeWidth={1.5} />}
                          onClick={() => handleDecision(r._id, 'Rejected')}
                          data-testid={`reject-refund-btn-${r._id}`}
                        >
                          Reject
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
