import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, CheckCircle2 } from 'lucide-react';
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

export function CityLedgerTab({ branchId, currency = 'USD', onOpenFolio }) {
  const queryClient = useQueryClient();
  const { can } = usePermission();
  const [busyId, setBusyId] = useState(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['billing-city-ledger', branchId],
    queryFn: () => billingApi.getCityLedger({ branchId }),
    enabled: Boolean(branchId),
  });

  const handleSettle = async (folioId) => {
    setBusyId(folioId);
    try {
      await billingApi.settleCityLedger(folioId, { partial: false });
      toast.success('Corporate receivable marked settled.');
      await refetch();
      queryClient.invalidateQueries({ queryKey: ['billing-dashboard'] });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to settle corporate account balance');
    } finally {
      setBusyId(null);
    }
  };

  const buckets = data?.agingBuckets || {
    current_0_30: 0,
    days_31_60: 0,
    days_61_90: 0,
    days_90_plus: 0,
  };
  const accounts = data?.accounts || [];

  return (
    <div className="space-y-4" data-testid="city-ledger-panel">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-[var(--radius-card)] border border-line bg-white p-4">
          <span className="text-xs uppercase tracking-wider text-muted">0–30 Days (Current)</span>
          <p className="mt-1 tabular-nums font-serif text-2xl font-semibold text-ink">
            {formatMoney(buckets.current_0_30, currency)}
          </p>
        </div>
        <div className="rounded-[var(--radius-card)] border border-line bg-white p-4">
          <span className="text-xs uppercase tracking-wider text-muted">31–60 Days</span>
          <p className="mt-1 tabular-nums font-serif text-2xl font-semibold text-warning">
            {formatMoney(buckets.days_31_60, currency)}
          </p>
        </div>
        <div className="rounded-[var(--radius-card)] border border-line bg-white p-4">
          <span className="text-xs uppercase tracking-wider text-muted">61–90 Days</span>
          <p className="mt-1 tabular-nums font-serif text-2xl font-semibold text-danger">
            {formatMoney(buckets.days_61_90, currency)}
          </p>
        </div>
        <div className="rounded-[var(--radius-card)] border border-line bg-white p-4">
          <span className="text-xs uppercase tracking-wider text-muted">90+ Days Overdue</span>
          <p className="mt-1 tabular-nums font-serif text-2xl font-semibold text-danger">
            {formatMoney(buckets.days_90_plus, currency)}
          </p>
        </div>
      </div>

      <Card>
        <CardHeader
          title="Corporate Accounts & City Ledger"
          subtitle="Billed-to-company folios and accounts receivable aging"
        />
        <CardBody>
          {isLoading ? (
            <Skeleton className="h-44 w-full" />
          ) : isError ? (
            <ErrorState
              title="Unable to load city ledger"
              description="Could not fetch corporate receivables."
              onRetry={refetch}
            />
          ) : accounts.length === 0 ? (
            <EmptyState
              title="No corporate accounts in city ledger"
              description="Folios settled using CorporateAccount appear here for AR tracking."
            />
          ) : (
            <div className="space-y-2.5">
              {accounts.map((acc) => (
                <div
                  key={acc._id}
                  className="flex flex-col justify-between gap-3 rounded border border-line bg-ivory/40 p-3.5 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Building2 className="h-4 w-4 text-gold" strokeWidth={1.5} />
                      <span className="font-semibold text-ink">
                        {acc.corporateAccount?.companyName || acc.companyCode} ({acc.companyCode})
                      </span>
                      <StatusPill status={acc.cityLedgerStatus} />
                      <Badge variant={acc.ageDays > 30 ? 'warning' : 'neutral'}>
                        {acc.agingBucket}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate">
                      Folio {acc.folioNumber} · Booking {acc.booking?.reference} · Guest{' '}
                      {acc.guest?.firstName} {acc.guest?.lastName} · Posted{' '}
                      {formatDate(acc.cityLedgerPostedAt || acc.createdAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="tabular-nums font-serif text-lg font-semibold text-ink">
                      {formatMoney(acc.outstandingMinor, currency)}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => onOpenFolio?.(acc._id)}
                    >
                      View Folio
                    </Button>
                    {acc.cityLedgerStatus !== 'Settled' && can('billing.refund') && (
                      <Button
                        type="button"
                        size="sm"
                        loading={busyId === acc._id}
                        leftIcon={<CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />}
                        onClick={() => handleSettle(acc._id)}
                        data-testid={`city-ledger-settle-${acc._id}`}
                      >
                        Mark Settled
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
