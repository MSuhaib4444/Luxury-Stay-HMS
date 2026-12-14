import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  Info,
  RefreshCw,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  Badge,
  Button,
  Can,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Grid,
  LuxuryForecastChart,
  Select,
  Skeleton,
  StatTile,
  toast,
} from '../../../shared/components/index.js';
import { formatMoney } from '../../../shared/utils/format.js';
import { pricingApi } from '../../rates/api/pricingApi.js';
import { reportsApi } from '../api/reportsApi.js';
import { AnomaliesPanel } from './AnomaliesPanel.jsx';

export function ForecastTab({
  forecast,
  horizonDays,
  onHorizonChange,
  branchId,
  isLoading,
  onRefetch,
}) {
  const queryClient = useQueryClient();
  const [generating, setGenerating] = useState(false);
  const [approvingId, setApprovingId] = useState('');

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (!forecast) {
    return (
      <EmptyState
        icon={TrendingUp}
        title="Select a property to inspect forecast"
        description="Occupancy forecasting computes seasonal decomposition and booking-pace demand curves per property."
      />
    );
  }

  const currency = forecast.branch?.currency || 'USD';
  const model = forecast.model || {};
  const accuracy = forecast.accuracy || {};
  const pendingSuggestions = forecast.pricing?.pendingSuggestions || [];
  const candidateSignals = forecast.pricing?.candidateSignals || [];

  const chartData = [
    ...(forecast.history || []).map((h) => ({
      date: h.date.slice(5),
      historicalOccupancy: h.occupancyPercent,
      predictedOccupancy: null,
      otbOccupancy: null,
      bandBase: null,
      bandSpan: null,
    })),
    ...(forecast.projections || []).map((p) => ({
      date: p.date.slice(5),
      historicalOccupancy: null,
      predictedOccupancy: p.predictedOccupancyPercent,
      otbOccupancy: p.otbOccupancyPercent,
      bandBase: p.lowerBoundPercent,
      bandSpan: Math.max(0, Math.round((p.upperBoundPercent - p.lowerBoundPercent) * 10) / 10),
    })),
  ];

  const avgProjected =
    forecast.projections?.length > 0
      ? Math.round(
          (forecast.projections.reduce((s, p) => s + p.predictedOccupancyPercent, 0) /
            forecast.projections.length) *
            10
        ) / 10
      : 0;

  const handleGeneratePricing = async () => {
    setGenerating(true);
    try {
      const res = await reportsApi.generateForecastSuggestions({
        branchId: forecast.branch?._id || branchId,
      });
      toast.success(`Synced ${res.generatedCount} new pricing suggestion(s) from forecast`);
      await onRefetch?.();
      queryClient.invalidateQueries({ queryKey: ['pricing-suggestions'] });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to create pricing suggestions');
    } finally {
      setGenerating(false);
    }
  };

  const handleApproveSuggestion = async (id) => {
    setApprovingId(id);
    try {
      await pricingApi.approveSuggestion(id, {
        note: 'Approved from Demand Forecast',
      });
      toast.success('Suggestion approved — time-boxed Seasonal Rate rule created');
      await onRefetch?.();
      queryClient.invalidateQueries({ queryKey: ['pricing-suggestions'] });
      queryClient.invalidateQueries({ queryKey: ['pricing-seasons'] });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to approve pricing suggestion');
    } finally {
      setApprovingId('');
    }
  };

  return (
    <div className="space-y-6" data-testid="forecast-tab">
      <Card>
        <CardBody className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-serif text-xl font-medium text-ink">
                {forecast.branch?.name || 'Property'} Demand Projection
              </span>
              <Badge
                variant={
                  accuracy.ratingLabel === 'High Precision'
                    ? 'success'
                    : accuracy.ratingLabel === 'Calibrating (Sparse History)'
                      ? 'warning'
                      : 'gold'
                }
                data-testid="forecast-accuracy-badge"
              >
                {accuracy.ratingLabel || 'Model Active'}
              </Badge>
            </div>
            <p className="text-xs text-slate">{model.method}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Select
              aria-label="Forecast horizon"
              value={String(horizonDays)}
              onChange={(e) => onHorizonChange?.(Number(e.target.value))}
              data-testid="forecast-horizon-select"
              options={[
                { value: '30', label: '30-Day Horizon' },
                { value: '60', label: '60-Day Horizon' },
                { value: '90', label: '90-Day Horizon' },
              ]}
              className="w-40"
            />
            <Can permission="rates.manage">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                loading={generating}
                onClick={handleGeneratePricing}
                data-testid="forecast-sync-pricing-btn"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Sync Rate Suggestions
              </Button>
            </Can>
          </div>
        </CardBody>
      </Card>

      {(model.isSparseHistory || model.fallbackNotice) && (
        <div
          data-testid="forecast-sparse-notice"
          className="flex items-start gap-3 rounded-[var(--radius-card)] border border-warning/40 bg-warning/10 px-4 py-3.5 text-sm text-ink"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-warning" strokeWidth={1.75} />
          <div>
            <p className="font-semibold">Limited History Notice</p>
            <p className="text-xs leading-relaxed text-slate">{model.fallbackNotice}</p>
          </div>
        </div>
      )}

      <Grid cols={4}>
        <StatTile
          label="Avg Projected Occ"
          value={`${avgProjected}%`}
          delta={`Next ${horizonDays} days`}
        />
        <StatTile
          label="Backtest MAPE"
          value={accuracy.mapePercent != null ? `${accuracy.mapePercent}%` : 'N/A'}
          delta={`Over trailing ${accuracy.backtestWindowDays || 0}d holdout`}
        />
        <StatTile
          label="Mean Abs Error (MAE)"
          value={accuracy.maePp != null ? `${accuracy.maePp} pp` : 'N/A'}
          delta={accuracy.rmsePp != null ? `RMSE ${accuracy.rmsePp} pp` : 'Calibrating'}
        />
        <StatTile
          label="Forecast Bias"
          value={
            accuracy.biasPp != null
              ? `${accuracy.biasPp > 0 ? `+${accuracy.biasPp}` : accuracy.biasPp} pp`
              : 'N/A'
          }
          delta={
            accuracy.biasPp == null
              ? 'Requires >=21d history'
              : accuracy.biasPp > 0
                ? 'Slight over-forecast tendency'
                : 'Slight conservative tendency'
          }
        />
      </Grid>

      <Card>
        <CardHeader
          title="Occupancy History, Demand Forecast & 80% Confidence Interval"
          subtitle="Navy: Historical stay occupancy · Gold: Model + On-The-Books blend · Dashed Blue: Locked OTB rooms"
        />
        <CardBody className="space-y-3">
          <LuxuryForecastChart data={chartData} height={340} />
          <div className="flex flex-wrap items-center justify-center gap-6 border-t border-line pt-3 text-xs text-slate">
            <span className="inline-flex items-center gap-2">
              <span className="h-0.5 w-5 bg-navy" /> Historical Occupancy
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="h-0.5 w-5 bg-gold" /> Forecast ({horizonDays}d)
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="h-3 w-5 rounded-sm bg-gold-light/40 border border-gold/40" /> 80%
              Confidence Band
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="h-0.5 w-5 border-t-2 border-dashed border-info" /> On-The-Books (OTB)
            </span>
          </div>
        </CardBody>
      </Card>

      <Grid cols={2}>
        <Card data-testid="forecast-pricing-card">
          <CardHeader
            title="Forecast-Driven Pricing Recommendations"
            subtitle="Automated yield alerts when projected occupancy crosses thresholds (>=80% uplift / <=40% stimulus)"
            action={
              <Link
                to="/console/rates?tab=suggestions"
                className="inline-flex items-center gap-1 text-xs font-medium text-gold hover:underline"
              >
                Open Rates Inbox <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          <CardBody className="space-y-3">
            {pendingSuggestions.length === 0 && candidateSignals.length === 0 ? (
              <EmptyState
                icon={Sparkles}
                title="No rate adjustments triggered"
                description="Projected occupancy remains inside steady 40%–80% demand bounds."
              />
            ) : (
              <>
                {pendingSuggestions.slice(0, 6).map((s) => (
                  <div
                    key={s._id}
                    data-testid={`forecast-pending-sug-${s._id}`}
                    className="rounded-[var(--radius-input)] border border-gold/40 bg-ivory p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-serif text-base font-medium text-ink">
                          {s.roomType?.name || 'Room Category'}
                        </span>
                        <span className="ml-2 text-xs text-muted">
                          {new Date(s.startDate).toISOString().slice(0, 10)} &ndash;{' '}
                          {new Date(s.endDate).toISOString().slice(0, 10)}
                        </span>
                      </div>
                      <Badge variant={s.suggestedAdjustmentPercent >= 0 ? 'gold' : 'info'}>
                        {s.suggestedAdjustmentPercent >= 0 ? '+' : ''}
                        {s.suggestedAdjustmentPercent}% (
                        {formatMoney(s.suggestedRateMinor, currency)})
                      </Badge>
                    </div>
                    <p className="text-xs text-slate">{s.rationale}</p>
                    <div className="flex justify-end">
                      <Can permission="rates.manage">
                        <Button
                          type="button"
                          size="sm"
                          loading={approvingId === s._id}
                          onClick={() => handleApproveSuggestion(s._id)}
                          data-testid={`forecast-approve-sug-${s._id}`}
                        >
                          <Check className="h-3.5 w-3.5" /> Approve Rate Rule
                        </Button>
                      </Can>
                    </div>
                  </div>
                ))}

                {pendingSuggestions.length === 0 &&
                  candidateSignals.slice(0, 4).map((sig, idx) => (
                    <div
                      key={`${sig.roomTypeId}-${sig.startDate}-${idx}`}
                      className="rounded-[var(--radius-input)] border border-line bg-white p-3.5 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-ink">
                          {sig.roomTypeName} &middot; {sig.startDate} to {sig.endDate}
                        </span>
                        <Badge variant={sig.suggestedAdjustmentPercent >= 0 ? 'gold' : 'info'}>
                          {sig.suggestedAdjustmentPercent >= 0 ? '+' : ''}
                          {sig.suggestedAdjustmentPercent}%
                        </Badge>
                      </div>
                      <p className="text-xs text-slate">{sig.rationale}</p>
                    </div>
                  ))}
              </>
            )}
          </CardBody>
        </Card>

        <Card data-testid="forecast-explanation-card">
          <CardHeader
            title="How This Forecast Works"
            subtitle="Statistical decomposition & backtest assumptions"
          />
          <CardBody className="space-y-4 text-xs leading-relaxed text-slate">
            <div className="space-y-2 rounded-[var(--radius-input)] border border-line bg-ivory p-3.5">
              <p className="flex items-center gap-1.5 font-semibold text-ink">
                <Info className="h-4 w-4 text-gold" /> How This Forecast Is Calculated
              </p>
              <ol className="list-decimal space-y-1.5 pl-4">
                <li>
                  <strong>Seasonality:</strong> Separates trailing occupancy into day-of-week
                  patterns (weekend vs midweek lift) and smoothed monthly seasonal factors.
                </li>
                <li>
                  <strong>Recent Trend:</strong> Weights the last 14 adjusted nights toward today
                  with a damped slope ({model.trendSlopePerDay || 0} pp/day) so long-range
                  projections stay realistic.
                </li>
                <li>
                  <strong>On-The-Books Pace:</strong> Blends confirmed future room allocations into
                  near-term dates so the forecast stays aligned with booked demand.
                </li>
              </ol>
            </div>

            <div>
              <p className="mb-2 font-medium text-ink">Day-of-Week Seasonality Multipliers</p>
              <div className="grid grid-cols-7 gap-1.5 text-center">
                {(model.dayOfWeekFactors || []).map((f) => (
                  <div
                    key={f.day}
                    className="rounded-[var(--radius-input)] border border-line bg-white py-2 px-1"
                  >
                    <p className="text-[10px] uppercase text-muted">{f.day}</p>
                    <p
                      className={`tabular-nums mt-0.5 text-xs font-semibold ${
                        f.factor >= 1.05
                          ? 'text-gold'
                          : f.factor <= 0.94
                            ? 'text-slate'
                            : 'text-ink'
                      }`}
                    >
                      {f.factor.toFixed(2)}x
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </CardBody>
        </Card>
      </Grid>

      <AnomaliesPanel anomalies={forecast.anomalies || []} />
    </div>
  );
}
