import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, RefreshCw, TrendingUp, X } from 'lucide-react';
import {
  Badge,
  Button,
  Can,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Select,
  Skeleton,
  toast,
} from '../../../shared/components/index.js';
import { formatDate, formatMoney } from '../../../shared/utils/format.js';
import { pricingApi } from '../api/pricingApi.js';

export function SuggestionsInboxView({ branchId, currency = 'USD' }) {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('Pending');
  const [generating, setGenerating] = useState(false);

  const [decisionTarget, setDecisionTarget] = useState(null);
  const [decisionAction, setDecisionAction] = useState('approve');
  const [decisionNote, setDecisionNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['pricing-suggestions', branchId || 'default', statusFilter],
    queryFn: () =>
      pricingApi.listSuggestions({ branchId: branchId || undefined, status: statusFilter }),
    enabled: Boolean(branchId),
  });

  const suggestions = data?.items || [];

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const res = await pricingApi.generateSuggestions({ branchId, horizonDays: 14 });
      toast.success(`Scan complete: ${res.generatedCount} new suggestion(s)`);
      queryClient.invalidateQueries({ queryKey: ['pricing-suggestions'] });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to generate suggestions');
    } finally {
      setGenerating(false);
    }
  };

  const openDecision = (s, action) => {
    setDecisionTarget(s);
    setDecisionAction(action);
    setDecisionNote('');
  };

  const handleConfirmDecision = async (e) => {
    e.preventDefault();
    if (!decisionTarget) return;
    setSubmitting(true);
    try {
      if (decisionAction === 'approve') {
        await pricingApi.approveSuggestion(decisionTarget._id, { note: decisionNote.trim() });
        toast.success('Suggestion approved — time-boxed rate override created');
        queryClient.invalidateQueries({ queryKey: ['pricing-calendar'] });
        queryClient.invalidateQueries({ queryKey: ['pricing-seasons'] });
      } else {
        await pricingApi.rejectSuggestion(decisionTarget._id, { note: decisionNote.trim() });
        toast.info('Suggestion rejected');
      }
      setDecisionTarget(null);
      queryClient.invalidateQueries({ queryKey: ['pricing-suggestions'] });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to process decision');
    } finally {
      setSubmitting(false);
    }
  };

  if (!branchId) {
    return (
      <EmptyState
        icon={TrendingUp}
        title="Select a branch"
        description="Choose a branch to review dynamic pricing recommendations."
      />
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Dynamic Pricing Suggestions"
          subtitle="Occupancy and pickup-pace recommendations. Approving creates a time-boxed seasonal override."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Select
                aria-label="Filter suggestions by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                options={[
                  { value: 'Pending', label: 'Pending Review' },
                  { value: 'Approved', label: 'Approved' },
                  { value: 'Rejected', label: 'Rejected' },
                  { value: 'All', label: 'All' },
                ]}
                className="w-40"
              />
              <Can permission="rates.manage">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  loading={generating}
                  onClick={handleGenerate}
                  data-testid="generate-suggestions-btn"
                >
                  <RefreshCw className="h-4 w-4" strokeWidth={1.5} /> Scan Occupancy
                </Button>
              </Can>
            </div>
          }
        />

        <CardBody>
          {isLoading ? (
            <Skeleton className="h-36 w-full" />
          ) : isError ? (
            <ErrorState message="Could not load pricing suggestions." onRetry={refetch} />
          ) : suggestions.length === 0 ? (
            <EmptyState
              icon={TrendingUp}
              title={`No ${statusFilter.toLowerCase()} suggestions`}
              description="Run an occupancy scan or wait for the daily 03:00 demand check to surface pricing opportunities."
            />
          ) : (
            <div className="space-y-3">
              {suggestions.map((s) => (
                <div
                  key={s._id}
                  data-testid={`suggestion-card-${s._id}`}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-card)] border border-line bg-white p-5"
                >
                  <div className="max-w-2xl space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-serif text-lg font-medium text-ink">
                        {s.roomType?.name || 'Room Category'}
                      </span>
                      <Badge variant={s.suggestedAdjustmentPercent >= 0 ? 'gold' : 'info'}>
                        {s.suggestedAdjustmentPercent >= 0 ? '+' : ''}
                        {s.suggestedAdjustmentPercent}%
                      </Badge>
                      <Badge
                        variant={
                          s.status === 'Approved'
                            ? 'success'
                            : s.status === 'Rejected'
                              ? 'danger'
                              : 'warning'
                        }
                      >
                        {s.status}
                      </Badge>
                    </div>
                    <p className="text-sm text-slate">{s.rationale}</p>
                    <p className="tabular-nums text-xs text-muted">
                      Dates: {formatDate(s.startDate)} → {formatDate(s.endDate)} · Occupancy:{' '}
                      {s.occupancyPercent}% · 7d Pickup: {s.pickupRooms7d} rooms
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    <div className="text-right">
                      <div className="tabular-nums text-xs text-muted line-through">
                        {formatMoney(s.currentRateMinor, currency)}
                      </div>
                      <div className="tabular-nums text-lg font-semibold text-ink">
                        {formatMoney(s.suggestedRateMinor, currency)}
                      </div>
                    </div>

                    {s.status === 'Pending' && (
                      <Can permission="rates.manage">
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => openDecision(s, 'reject')}
                            data-testid={`reject-suggestion-${s._id}`}
                          >
                            <X className="h-4 w-4 text-danger" strokeWidth={1.5} /> Reject
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => openDecision(s, 'approve')}
                            data-testid={`approve-suggestion-${s._id}`}
                          >
                            <Check className="h-4 w-4" strokeWidth={1.5} /> Approve
                          </Button>
                        </div>
                      </Can>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      <Modal
        open={Boolean(decisionTarget)}
        onClose={() => setDecisionTarget(null)}
        title={
          decisionAction === 'approve'
            ? 'Approve Dynamic Rate Suggestion'
            : 'Reject Dynamic Rate Suggestion'
        }
        subtitle={
          decisionAction === 'approve'
            ? `Creates a time-boxed override at ${formatMoney(decisionTarget?.suggestedRateMinor || 0, currency)}/night.`
            : 'Dismisses this suggestion from the pending inbox.'
        }
        size="sm"
        footer={
          <>
            <Button type="button" variant="ghost" onClick={() => setDecisionTarget(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="suggestion-decision-form"
              variant={decisionAction === 'reject' ? 'danger' : 'primary'}
              loading={submitting}
            >
              {decisionAction === 'approve' ? 'Approve & Publish Rule' : 'Reject Suggestion'}
            </Button>
          </>
        }
      >
        <form id="suggestion-decision-form" onSubmit={handleConfirmDecision} className="space-y-3">
          <Input
            label="Manager Note (optional)"
            placeholder="e.g. Verified strong weekend event demand"
            value={decisionNote}
            onChange={(e) => setDecisionNote(e.target.value)}
          />
        </form>
      </Modal>
    </div>
  );
}
