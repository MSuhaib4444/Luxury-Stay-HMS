import { Clock, Globe, MessageSquare, ShieldAlert, Sparkles, Star } from 'lucide-react';
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  LuxuryBarChart,
  LuxuryLineChart,
  LuxuryRadarChart,
  Skeleton,
  StatTile,
} from '../../../shared/components/index.js';
import { TOKEN_COLORS } from '../../../shared/constants/tokens.js';
import { NpsGauge } from './NpsGauge.jsx';

export function FeedbackAnalyticsTab({
  analytics,
  granularity = 'month',
  onGranularityChange,
  isLoading,
}) {
  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <Skeleton key={n} className="h-28 w-full" />
          ))}
        </div>
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  if (!analytics) {
    return (
      <EmptyState
        icon={Star}
        title="No analytics data available"
        description="Analytics populate automatically as post-stay, in-stay, and room service ratings arrive."
      />
    );
  }

  const {
    summary = {},
    nps = {},
    ratingTrend = [],
    categoryBreakdown = [],
    ratingDistribution = [],
    sentiment = {},
    departmentBreakdown = [],
    staffLeaderboard = [],
  } = analytics;

  return (
    <div className="space-y-6" data-testid="feedback-analytics-tab">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Average Guest Rating"
          value={summary.avgOverallRating || 0}
          formatter={(v) => `${Number(v).toFixed(2)} / 5`}
          delta={`${summary.totalReviews || 0} total review(s)`}
          trend={summary.avgOverallRating >= 4 ? 'up' : 'neutral'}
          icon={Star}
        />
        <StatTile
          label="Published Testimonials"
          value={summary.publishedCount || 0}
          delta={`${summary.pendingModerationCount || 0} awaiting moderation`}
          icon={Globe}
        />
        <StatTile
          label="Open Complaints"
          value={summary.openComplaintsCount || 0}
          delta={`${summary.overdueComplaintsCount || 0} past SLA deadline`}
          trend={summary.openComplaintsCount > 0 ? 'down' : 'up'}
          icon={ShieldAlert}
        />
        <StatTile
          label="Avg Response Time"
          value={summary.avgResponseMinutes ?? 0}
          formatter={(v) => (summary.avgResponseMinutes == null ? '—' : `${Math.round(v)} min`)}
          delta={`${summary.responseRatePercent || 0}% reply rate`}
          icon={Clock}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-8">
          <CardHeader
            title="Guest Rating Trend"
            subtitle="Average rating and NPS trajectory over time"
            action={
              <div className="flex rounded-[var(--radius-control)] border border-line bg-ivory p-0.5 text-xs">
                {['month', 'day'].map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => onGranularityChange(g)}
                    className={`rounded px-2.5 py-1 capitalize transition ${
                      granularity === g ? 'bg-navy text-ivory' : 'text-slate hover:text-ink'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            }
          />
          <CardBody>
            {ratingTrend.length > 0 ? (
              <LuxuryLineChart
                data={ratingTrend}
                xKey="period"
                height={270}
                series={[{ key: 'avgRating', label: 'Avg Stars (1-5)', color: TOKEN_COLORS.gold }]}
              />
            ) : (
              <EmptyState
                icon={MessageSquare}
                title="Not enough trend points yet"
                description="Trend lines populate automatically across dates as reviews arrive."
              />
            )}
          </CardBody>
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader title="Loyalty Net Promoter Score" subtitle="Recommendation score (0–10)" />
          <CardBody>
            <NpsGauge
              score={nps.score}
              promoters={nps.promoters}
              passives={nps.passives}
              detractors={nps.detractors}
              totalScored={nps.totalScored}
            />
          </CardBody>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader
            title="Residence Pillar Performance"
            subtitle="Cleanliness, Staff, Comfort, Dining, Value & Location (out of 5.0)"
          />
          <CardBody className="grid grid-cols-1 items-center gap-6 md:grid-cols-2">
            <LuxuryRadarChart
              data={categoryBreakdown}
              angleKey="category"
              valueKey="avgScore"
              label="Category Avg"
              height={260}
            />
            <div className="space-y-3">
              {categoryBreakdown.map((cat) => (
                <div key={cat.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-ink">{cat.category}</span>
                    <span className="tabular-nums text-slate">
                      {cat.count ? `${cat.avgScore.toFixed(2)} / 5 (${cat.count})` : '—'}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-sand">
                    <div
                      className="h-full rounded-full bg-gold transition-all"
                      style={{ width: `${Math.min(100, (cat.avgScore / 5) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader
            title="Rating Distribution"
            subtitle="Volume of submitted reviews per star rating"
          />
          <CardBody>
            <LuxuryBarChart
              data={ratingDistribution}
              xKey="stars"
              height={260}
              series={[{ key: 'count', label: 'Reviews', color: TOKEN_COLORS.navy }]}
            />
          </CardBody>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader
            title="Guest Comment Themes & Sentiment"
            subtitle="Automatically grouped from guest review comments and ratings"
          />
          <CardBody className="space-y-5">
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded border border-success/30 bg-success/10 p-2.5">
                <p className="font-semibold text-success tabular-nums">
                  {sentiment.positiveCount || 0}
                </p>
                <p className="text-muted">Positive</p>
              </div>
              <div className="rounded border border-line bg-sand/50 p-2.5">
                <p className="font-semibold text-ink tabular-nums">{sentiment.neutralCount || 0}</p>
                <p className="text-muted">Neutral</p>
              </div>
              <div className="rounded border border-danger/30 bg-danger/10 p-2.5">
                <p className="font-semibold text-danger tabular-nums">
                  {sentiment.negativeCount || 0}
                </p>
                <p className="text-muted">Negative</p>
              </div>
            </div>

            <div>
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-success">
                <Sparkles className="h-3.5 w-3.5" /> Top Praised Themes
              </p>
              {(sentiment.topPositiveThemes || []).length > 0 ? (
                <div className="flex flex-wrap gap-1.5" data-testid="positive-theme-chips">
                  {sentiment.topPositiveThemes.map((t) => (
                    <Badge key={t.theme} variant="success">
                      + {t.theme} ({t.count})
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted">No praised comment themes extracted yet.</p>
              )}
            </div>

            <div>
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-danger">
                <ShieldAlert className="h-3.5 w-3.5" /> Top Friction Themes
              </p>
              {(sentiment.topNegativeThemes || []).length > 0 ? (
                <div className="flex flex-wrap gap-1.5" data-testid="negative-theme-chips">
                  {sentiment.topNegativeThemes.map((t) => (
                    <Badge key={t.theme} variant="danger">
                      - {t.theme} ({t.count})
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted">No negative friction themes extracted.</p>
              )}
            </div>
          </CardBody>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader
            title="Department & Team Attribution"
            subtitle="Spot operational patterns by service department and staff touches"
          />
          <CardBody className="space-y-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                By Department
              </p>
              {departmentBreakdown.length === 0 ? (
                <p className="text-xs text-muted">No department data yet.</p>
              ) : (
                departmentBreakdown.map((d) => (
                  <div
                    key={d.department}
                    className="flex items-center justify-between rounded border border-line bg-ivory/60 px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-ink">{d.department}</span>
                    <div className="flex items-center gap-3 tabular-nums">
                      <span className="text-slate">{d.count} reviews</span>
                      <Badge
                        variant={
                          d.avgRating >= 4 ? 'success' : d.avgRating <= 3 ? 'danger' : 'gold'
                        }
                      >
                        {d.avgRating.toFixed(1)} ★
                      </Badge>
                      {d.complaints > 0 && <Badge variant="danger">{d.complaints} alerts</Badge>}
                    </div>
                  </div>
                ))
              )}
            </div>

            {staffLeaderboard.length > 0 && (
              <div className="space-y-2 border-t border-line pt-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Recognized Team Members
                </p>
                {staffLeaderboard.map((s) => (
                  <div
                    key={s.staffId}
                    className="flex items-center justify-between rounded border border-line bg-white px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-ink">{s.name}</span>
                    <span className="tabular-nums text-slate">
                      {s.count} stays •{' '}
                      <strong className="text-ink">{s.avgRating.toFixed(1)} ★</strong>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
