import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Grid,
  LuxuryAreaChart,
  LuxuryBarChart,
  LuxuryPieChart,
  LuxuryRadarChart,
  Skeleton,
  StatTile,
} from '../../../shared/components/index.js';
import { TOKEN_COLORS } from '../../../shared/constants/tokens.js';
import { formatMoney } from '../../../shared/utils/format.js';
import { AnomaliesPanel } from './AnomaliesPanel.jsx';
import { BookingFunnelCard } from './BookingFunnelCard.jsx';
import { OccupancyHeatmap } from './OccupancyHeatmap.jsx';

export function AnalyticsHubTab({ analytics, isLoading }) {
  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (!analytics) {
    return (
      <EmptyState
        title="No analytics snapshot loaded"
        description="Select a property and date window to compute hospitality KPIs."
      />
    );
  }

  const currency = analytics.branch?.currency || 'USD';
  const kpis = analytics.kpis || {};

  const chartSeries = (analytics.dailySeries || []).map((d) => ({
    date: d.date.slice(5),
    occupancy: d.occupancyPercent,
    roomRevenue: Math.round((d.roomRevenueMinor || 0) / 100),
    ancillaryRevenue: Math.round((d.ancillaryRevenueMinor || 0) / 100),
    adr: Math.round((d.adrMinor || 0) / 100),
    revpar: Math.round((d.revparMinor || 0) / 100),
  }));

  const sourceChartData = (analytics.revenueBySource || []).map((s) => ({
    name: s.source,
    value: Math.round((s.revenueMinor || 0) / 100),
  }));

  const roomTypeBarData = (analytics.revenueByRoomType || []).map((r) => ({
    name: r.code || r.roomType,
    revenue: Math.round((r.revenueMinor || 0) / 100),
    nights: r.roomNights,
  }));

  const hk = analytics.housekeepingPerformance || {};
  const maint = analytics.maintenancePerformance || {};
  const fb = analytics.feedbackSummary || {};
  const demo = analytics.guestDemographics || {};
  const tax = analytics.taxSummary || {};
  const audit = analytics.nightAuditSummary || {};

  return (
    <div className="space-y-6" data-testid="analytics-hub-tab">
      <Grid cols={3}>
        <StatTile
          label="Occupancy / ALOS"
          value={`${kpis.occupancyPercent || 0}%`}
          delta={`${kpis.occupiedRoomNights || 0} sold · ALOS ${kpis.avgLengthOfStay || 0}n`}
        />
        <StatTile
          label="ADR / RevPAR"
          value={formatMoney(kpis.adrMinor || 0, currency)}
          delta={`RevPAR ${formatMoney(kpis.revparMinor || 0, currency)}`}
        />
        <StatTile
          label="Net Revenue / Lead"
          value={formatMoney(kpis.totalRevenueMinor || 0, currency)}
          delta={`Lead ${kpis.avgLeadTimeDays || 0}d · Cancel ${kpis.cancellationRatePercent || 0}%`}
        />
      </Grid>

      <AnomaliesPanel anomalies={analytics.anomalies || []} />

      <Grid cols={2}>
        <Card>
          <CardHeader
            title="Daily Revenue Trajectory"
            subtitle={`Room & ancillary net revenue (${currency})`}
          />
          <CardBody>
            <LuxuryAreaChart
              data={chartSeries}
              xKey="date"
              height={260}
              series={[
                { key: 'roomRevenue', label: 'Room Revenue', color: TOKEN_COLORS.navy },
                { key: 'ancillaryRevenue', label: 'Ancillary', color: TOKEN_COLORS.gold },
              ]}
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="ADR & RevPAR Pace" subtitle="Daily rate yield performance" />
          <CardBody>
            <LuxuryAreaChart
              data={chartSeries}
              xKey="date"
              height={260}
              series={[
                { key: 'adr', label: 'ADR', color: TOKEN_COLORS.gold },
                { key: 'revpar', label: 'RevPAR', color: TOKEN_COLORS.info },
              ]}
            />
          </CardBody>
        </Card>
      </Grid>

      <Grid cols={2}>
        <OccupancyHeatmap dailySeries={analytics.dailySeries || []} currency={currency} />
        <BookingFunnelCard funnel={analytics.bookingFunnel || []} />
      </Grid>

      <Grid cols={2}>
        <Card>
          <CardHeader title="Revenue by Booking Source" subtitle="Channel share contribution" />
          <CardBody>
            {sourceChartData.length === 0 ? (
              <EmptyState
                title="No channel revenue yet"
                description="Bookings in range appear here."
              />
            ) : (
              <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
                <LuxuryPieChart data={sourceChartData} height={220} />
                <div className="space-y-2">
                  {(analytics.revenueBySource || []).map((s) => (
                    <div key={s.source} className="flex items-center justify-between text-xs">
                      <span className="font-medium text-ink">{s.source}</span>
                      <span className="tabular-nums text-slate">
                        {formatMoney(s.revenueMinor, currency)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Revenue by Room Category"
            subtitle="Accommodation performance by type"
          />
          <CardBody>
            {roomTypeBarData.length === 0 ? (
              <EmptyState
                title="No room type stays yet"
                description="Room performance renders once stays match the period."
              />
            ) : (
              <LuxuryBarChart
                data={roomTypeBarData}
                xKey="name"
                height={220}
                series={[
                  { key: 'revenue', label: `Revenue (${currency})`, color: TOKEN_COLORS.navy },
                ]}
              />
            )}
          </CardBody>
        </Card>
      </Grid>

      <Grid cols={3}>
        <Card>
          <CardHeader
            title="Guest Mix & Repeat Stays"
            subtitle="Nationality & returning clientele"
          />
          <CardBody className="space-y-3">
            <div className="flex items-center justify-between rounded-[var(--radius-input)] bg-ivory px-3 py-2 text-xs">
              <span>Repeat Guests</span>
              <Badge variant="gold" className="tabular-nums">
                {demo.repeatGuests || 0} / {demo.uniqueGuests || 0} ({demo.repeatRatePercent || 0}%)
              </Badge>
            </div>
            <div className="space-y-1.5">
              {(demo.nationalityMix || []).slice(0, 6).map((n) => (
                <div key={n.nationality} className="flex items-center justify-between text-xs">
                  <span className="text-ink">{n.nationality}</span>
                  <span className="tabular-nums text-muted">{n.guests} guest(s)</span>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Operations SLA Summary" subtitle="Housekeeping & Engineering speed" />
          <CardBody className="space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-line pb-2">
              <span className="text-slate">Housekeeping Completion</span>
              <strong className="tabular-nums text-ink">
                {hk.completedTasks || 0} / {hk.totalTasks || 0} ({hk.completionRatePercent || 0}%)
              </strong>
            </div>
            <div className="flex items-center justify-between border-b border-line pb-2">
              <span className="text-slate">HK Avg Clean Duration</span>
              <strong className="tabular-nums text-ink">{hk.avgDurationMinutes || 0} min</strong>
            </div>
            <div className="flex items-center justify-between border-b border-line pb-2">
              <span className="text-slate">Maintenance SLA Compliance</span>
              <strong className="tabular-nums text-ink">
                {maint.slaCompliancePercent ?? 100}%
              </strong>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate">Total Repair Cost</span>
              <strong className="tabular-nums text-ink">
                {formatMoney(maint.totalCostMinor || 0, currency)}
              </strong>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Tax & Night Audit Ledger" subtitle="Fiscal liabilities & closeouts" />
          <CardBody className="space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-line pb-2">
              <span className="text-slate">Total Folio Tax Collected</span>
              <strong className="tabular-nums text-ink">
                {formatMoney(tax.totalTaxMinor || 0, currency)}
              </strong>
            </div>
            <div className="flex items-center justify-between border-b border-line pb-2">
              <span className="text-slate">Service Charges</span>
              <strong className="tabular-nums text-ink">
                {formatMoney(tax.serviceChargeTotalMinor || 0, currency)}
              </strong>
            </div>
            <div className="flex items-center justify-between border-b border-line pb-2">
              <span className="text-slate">Night Audits Closed</span>
              <strong className="tabular-nums text-ink">{audit.daysClosed || 0} day(s)</strong>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate">Night Audit Net Revenue</span>
              <strong className="tabular-nums text-ink">
                {formatMoney(audit.netRevenueMinor || 0, currency)}
              </strong>
            </div>
          </CardBody>
        </Card>
      </Grid>

      {(fb.totalReviews || 0) > 0 && (
        <Card>
          <CardHeader
            title="Guest Feedback & Reputation Profile"
            subtitle={`${fb.totalReviews} reviews · Avg ${fb.avgOverallRating}/5 · NPS ${
              fb.npsScore != null ? fb.npsScore : '—'
            }`}
          />
          <CardBody>
            <LuxuryRadarChart data={fb.categoryAverages || []} height={260} />
          </CardBody>
        </Card>
      )}
    </div>
  );
}
