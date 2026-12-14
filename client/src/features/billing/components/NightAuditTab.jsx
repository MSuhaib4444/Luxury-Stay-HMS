import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, MoonStar, Unlock } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Skeleton,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { formatDate, formatMoney } from '../../../shared/utils/format.js';
import { billingApi } from '../api/billingApi.js';

export function NightAuditTab({ branchId, currency = 'USD' }) {
  const queryClient = useQueryClient();
  const { can } = usePermission();
  const todayIso = new Date().toISOString().slice(0, 10);
  const [businessDate, setBusinessDate] = useState(todayIso);
  const [running, setRunning] = useState(false);
  const [latestResult, setLatestResult] = useState(null);
  const [reopenTarget, setReopenTarget] = useState(null);
  const [reopenReason, setReopenReason] = useState('');
  const [reopening, setReopening] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['billing-night-audits', branchId],
    queryFn: () => billingApi.listNightAudits({ branchId }),
    enabled: Boolean(branchId),
  });

  const handleRunNightAudit = async () => {
    setRunning(true);
    try {
      const res = await billingApi.runNightAudit({ branchId, businessDate });
      setLatestResult(res);
      toast.success(
        res.idempotentReplay
          ? `Business day ${businessDate} was already audited and closed.`
          : `Night audit ${res.audit?.auditNumber} completed for ${businessDate}.`
      );
      await refetch();
      queryClient.invalidateQueries({ queryKey: ['billing-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['billing-folios'] });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to execute night audit');
    } finally {
      setRunning(false);
    }
  };

  const handleReopenSubmit = async (e) => {
    e.preventDefault();
    if (!reopenTarget) return;
    setReopening(true);
    try {
      await billingApi.reopenNightAudit(reopenTarget._id, { reason: reopenReason.trim() });
      toast.success(`Business day reopened for corrections.`);
      setReopenTarget(null);
      setReopenReason('');
      await refetch();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to reopen business day');
    } finally {
      setReopening(false);
    }
  };

  const audits = data?.items || [];
  const activeAudit = latestResult?.audit || audits[0] || null;

  return (
    <div className="space-y-4" data-testid="night-audit-panel">
      <Card>
        <CardHeader
          title="Night Audit Execution & End-of-Day Close"
          subtitle="Posts nightly room charges, sweeps unarrived no-shows, flags unpaid folios, and locks business date postings"
        />
        <CardBody>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="max-w-xs flex-1">
              <Input
                label="Business Date"
                type="date"
                value={businessDate}
                onChange={(e) => setBusinessDate(e.target.value)}
                data-testid="night-audit-date-input"
              />
            </div>
            {can('billing.write') && (
              <Button
                type="button"
                loading={running}
                leftIcon={<MoonStar className="h-4 w-4" strokeWidth={1.5} />}
                onClick={handleRunNightAudit}
                data-testid="run-night-audit-btn"
              >
                Run Night Audit &amp; Close Day
              </Button>
            )}
          </div>

          {activeAudit && (
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded border border-line bg-ivory/60 p-3 text-xs">
                <span className="text-[11px] uppercase tracking-wider text-muted">
                  Room Postings
                </span>
                <p className="mt-1 font-serif text-xl font-semibold text-ink">
                  {activeAudit.steps?.roomCharges?.postedCount ?? 0} posted
                </p>
                <p className="text-slate">
                  {activeAudit.steps?.roomCharges?.skippedAlreadyPosted ?? 0} already posted ·{' '}
                  {formatMoney(activeAudit.steps?.roomCharges?.totalPostedMinor ?? 0, currency)}
                </p>
              </div>
              <div className="rounded border border-line bg-ivory/60 p-3 text-xs">
                <span className="text-[11px] uppercase tracking-wider text-muted">
                  No-Show Sweep
                </span>
                <p className="mt-1 font-serif text-xl font-semibold text-ink">
                  {activeAudit.steps?.noShows?.markedCount ?? 0} marked
                </p>
                <p className="text-slate">Room inventory released</p>
              </div>
              <div className="rounded border border-line bg-ivory/60 p-3 text-xs">
                <span className="text-[11px] uppercase tracking-wider text-muted">
                  Unpaid Folios
                </span>
                <p className="mt-1 font-serif text-xl font-semibold text-danger">
                  {activeAudit.steps?.unpaidFolios?.flaggedCount ?? 0} flagged
                </p>
                <p className="text-slate">
                  Total:{' '}
                  {formatMoney(activeAudit.steps?.unpaidFolios?.totalBalanceMinor ?? 0, currency)}
                </p>
              </div>
              <div className="rounded border border-line bg-ivory/60 p-3 text-xs">
                <span className="text-[11px] uppercase tracking-wider text-muted">
                  Business Day Status
                </span>
                <p className="mt-1 font-serif text-xl font-semibold text-ink">
                  {activeAudit.isClosed ? 'Closed' : 'Reopened'}
                </p>
                <p className="text-slate">{activeAudit.auditNumber}</p>
              </div>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Night Audit Log" subtitle="Historical business day closures" />
        <CardBody>
          {isLoading ? (
            <Skeleton className="h-44 w-full" />
          ) : isError ? (
            <ErrorState
              title="Unable to load night audits"
              description="Could not fetch night audit history."
              onRetry={refetch}
            />
          ) : audits.length === 0 ? (
            <EmptyState
              title="No night audits run yet"
              description="Run Night Audit above to post nightly room charges and close the business day."
            />
          ) : (
            <div className="space-y-2.5 text-xs">
              {audits.map((a) => (
                <div
                  key={a._id}
                  data-testid={`night-audit-row-${a.auditNumber}`}
                  className="flex flex-col justify-between gap-3 rounded border border-line bg-ivory/40 p-3 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink">{a.auditNumber}</span>
                      <Badge variant={a.isClosed ? 'navy' : 'warning'}>
                        {a.isClosed ? (
                          <Lock className="mr-1 h-3 w-3" strokeWidth={1.5} />
                        ) : (
                          <Unlock className="mr-1 h-3 w-3" strokeWidth={1.5} />
                        )}
                        {a.isClosed ? 'Day Closed' : 'Reopened'}
                      </Badge>
                      <span>Business Date: {formatDate(a.businessDate)}</span>
                    </div>
                    <p className="text-slate">
                      Room Rev: {formatMoney(a.summary?.roomRevenueMinor || 0, currency)} ·
                      Ancillary: {formatMoney(a.summary?.ancillaryRevenueMinor || 0, currency)} ·
                      Collected: {formatMoney(a.summary?.paymentsCollectedMinor || 0, currency)} ·
                      Occupancy: {a.summary?.occupiedRooms || 0}/{a.summary?.totalRooms || 0} rooms
                    </p>
                  </div>

                  {a.isClosed && can('billing.override') && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      leftIcon={<Unlock className="h-3.5 w-3.5" strokeWidth={1.5} />}
                      onClick={() => {
                        setReopenTarget(a);
                        setReopenReason('');
                      }}
                      data-testid={`reopen-audit-btn-${a.auditNumber}`}
                    >
                      Reopen Day
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      <Modal
        open={Boolean(reopenTarget)}
        onClose={() => setReopenTarget(null)}
        title="Reopen Closed Business Day"
        subtitle={
          reopenTarget
            ? `${reopenTarget.auditNumber} · ${formatDate(reopenTarget.businessDate)}`
            : ''
        }
        size="sm"
      >
        <form onSubmit={handleReopenSubmit} className="space-y-3">
          <Textarea
            label="Manager Override Reason"
            required
            placeholder="Reason for reopening closed financial day…"
            value={reopenReason}
            onChange={(e) => setReopenReason(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setReopenTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={reopening}>
              Reopen Business Day
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
