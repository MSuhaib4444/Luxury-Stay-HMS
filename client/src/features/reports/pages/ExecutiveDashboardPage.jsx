import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  BedDouble,
  Building2,
  CreditCard,
  DollarSign,
  TrendingUp,
  Users,
  Wrench,
} from 'lucide-react';
import { useAuthStore } from '../../../app/providers/authStore.js';
import {
  Badge,
  Button,
  Can,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  Grid,
  LuxuryAreaChart,
  LuxuryBarChart,
  LuxuryPieChart,
  PageHeader,
  Select,
  Skeleton,
  StatTile,
} from '../../../shared/components/index.js';
import { TOKEN_COLORS } from '../../../shared/constants/tokens.js';
import { formatMoney } from '../../../shared/utils/format.js';
import AdminOverviewPage from '../../users/pages/AdminOverviewPage.jsx';
import { reportsApi } from '../api/reportsApi.js';
import { AnomaliesPanel } from '../components/AnomaliesPanel.jsx';
import { BookingFunnelCard } from '../components/BookingFunnelCard.jsx';
import { OccupancyHeatmap } from '../components/OccupancyHeatmap.jsx';

export default function ExecutiveDashboardPage() {
  const role = useAuthStore((s) => s.role);
  const permissions = useAuthStore((s) => s.permissions || []);
  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  const user = useAuthStore((s) => s.user);

  const canViewReports = permissions.includes('reports.view');

  const defaultView =
    role === 'Super Admin' ? 'super_admin' : role === 'Accountant' ? 'accountant' : 'manager';

  const [viewMode, setViewMode] = useState(defaultView);
  const [datePreset, setDatePreset] = useState('last_30d');
  const [branchOverride, setBranchOverride] = useState(
    role === 'Super Admin' ? 'all' : selectedBranchId || ''
  );

  const effectiveBranchParam =
    branchOverride || selectedBranchId || user?.branches?.[0]?._id || user?.branches?.[0] || 'all';

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['reports-dashboard', viewMode, datePreset, effectiveBranchParam],
    queryFn: () =>
      reportsApi.getDashboard({
        view: viewMode,
        datePreset,
        branchId: effectiveBranchParam !== 'all' ? effectiveBranchParam : undefined,
      }),
    enabled: canViewReports,
  });

  if (!canViewReports) {
    return <AdminOverviewPage />;
  }

  const currency = data?.branch?.currency || 'USD';
  const kpis = data?.kpis || {};
  const live = data?.liveOperations || {};
  const finance = data?.financeSnapshot || {};

  const chartSeries = (data?.dailySeries || []).map((d) => ({
    date: d.date.slice(5),
    revenue: Math.round((d.totalRevenueMinor || 0) / 100),
    occupancy: d.occupancyPercent,
    revpar: Math.round((d.revparMinor || 0) / 100),
  }));

  const paymentMixChart = (finance.paymentMix || []).map((p) => ({
    name: p.method,
    value: Math.round((p.totalMinor || 0) / 100),
  }));

  const sourceChart = (data?.revenueBySource || []).map((s) => ({
    name: s.source,
    value: Math.round((s.revenueMinor || 0) / 100),
  }));

  const branchChart = (data?.branchComparison || []).map((b) => ({
    name: b.code || b.name,
    revenue: Math.round((b.totalRevenueMinor || 0) / 100),
    occupancy: b.occupancyPercent,
  }));

  const renderHeadlineTiles = () => {
    if (viewMode === 'super_admin') {
      return (
        <Grid cols={3}>
          <StatTile
            label="Chain Occupancy"
            value={`${kpis.occupancyPercent || 0}%`}
            delta={`${kpis.occupiedRoomNights || 0} / ${kpis.availableRoomNights || 0} nights`}
            icon={BedDouble}
          />
          <StatTile
            label="Chain ADR"
            value={formatMoney(kpis.adrMinor || 0, currency)}
            delta={`Across ${data?.branches?.length || 1} property`}
            icon={DollarSign}
          />
          <StatTile
            label="Chain RevPAR"
            value={formatMoney(kpis.revparMinor || 0, currency)}
            delta={`ALOS ${kpis.avgLengthOfStay || 0} nights`}
            icon={TrendingUp}
          />
          <StatTile
            label="Chain Net Revenue"
            value={formatMoney(kpis.totalRevenueMinor || 0, currency)}
            delta={`Lead ${kpis.avgLeadTimeDays || 0}d avg`}
            icon={Building2}
          />
          <StatTile
            label="In-House Guests"
            value={live.inHouseCount || 0}
            delta={`${live.arrivalsDue || 0} arrivals · ${live.departuresDue || 0} departures`}
            icon={Users}
          />
          <StatTile
            label="Open Ops / Tickets"
            value={(live.openTicketsCount || 0) + (live.pendingHousekeepingTasks || 0)}
            delta={`${live.openTicketsCount || 0} Maint · ${live.pendingHousekeepingTasks || 0} HK`}
            icon={Wrench}
          />
        </Grid>
      );
    }

    if (viewMode === 'accountant') {
      return (
        <Grid cols={3}>
          <StatTile
            label="Open Receivables"
            value={formatMoney(finance.receivables?.totalReceivableMinor || 0, currency)}
            delta={`${finance.receivables?.openFoliosCount || 0} open folio(s)`}
            icon={CreditCard}
          />
          <StatTile
            label="City Ledger Due"
            value={formatMoney(finance.receivables?.cityLedgerBalanceMinor || 0, currency)}
            delta={`${finance.receivables?.flaggedUnpaidCount || 0} unpaid flag(s)`}
            icon={Building2}
          />
          <StatTile
            label="Collected Payments"
            value={formatMoney(finance.collectedPaymentsMinor || 0, currency)}
            delta={`${finance.paymentMix?.length || 0} payment method(s)`}
            icon={DollarSign}
          />
          <StatTile
            label="Tax Collected"
            value={formatMoney(data?.taxSummary?.totalTaxMinor || 0, currency)}
            delta={`Svc ${formatMoney(data?.taxSummary?.serviceChargeTotalMinor || 0, currency)}`}
            icon={BarChart3}
          />
          <StatTile
            label="Pending Refunds"
            value={finance.pendingRefundsCount || 0}
            delta={formatMoney(finance.pendingRefundsMinor || 0, currency)}
            icon={TrendingUp}
          />
          <StatTile
            label="Night Audit Net Rev"
            value={formatMoney(data?.nightAuditSummary?.netRevenueMinor || 0, currency)}
            delta={`${data?.nightAuditSummary?.daysClosed || 0} closeout(s)`}
            icon={BedDouble}
          />
        </Grid>
      );
    }

    return (
      <Grid cols={3} data-testid="dashboard-headline-tiles">
        <StatTile
          label="Live Occupancy Now"
          value={`${live.occupancyNowPercent || 0}%`}
          delta={`${live.occupiedRoomsNow || 0} / ${live.sellableRoomsNow || 0} rooms occupied`}
          icon={BedDouble}
        />
        <StatTile
          label="Arrivals / Departures"
          value={`${live.arrivalsDue || 0} / ${live.departuresDue || 0}`}
          delta={`${live.inHouseCount || 0} stays in-house today`}
          icon={Users}
        />
        <StatTile
          label="Revenue Today"
          value={formatMoney(live.revenueTodayMinor || 0, currency)}
          delta={`Period: ${formatMoney(kpis.totalRevenueMinor || 0, currency)}`}
          icon={DollarSign}
        />
        <StatTile
          label="Period ADR / RevPAR"
          value={formatMoney(kpis.adrMinor || 0, currency)}
          delta={`RevPAR ${formatMoney(kpis.revparMinor || 0, currency)} · Occ ${kpis.occupancyPercent || 0}%`}
          icon={TrendingUp}
        />
        <StatTile
          label="Open Maintenance"
          value={live.openTicketsCount || 0}
          delta={`SLA ${data?.maintenancePerformance?.slaCompliancePercent ?? 100}% compliant`}
          icon={Wrench}
        />
        <StatTile
          label="Pending Housekeeping"
          value={live.pendingHousekeepingTasks || 0}
          delta={`${data?.housekeepingPerformance?.completionRatePercent || 0}% completed`}
          icon={Building2}
        />
      </Grid>
    );
  };

  return (
    <div className="space-y-6" data-testid="executive-dashboard-page">
      <PageHeader
        eyebrow="Executive Intelligence"
        title={
          viewMode === 'super_admin'
            ? 'Chain Hospitality Overview'
            : viewMode === 'accountant'
              ? 'Financial Receivables & Treasury'
              : 'Property Operations Dashboard'
        }
        subtitle={`${data?.branch?.name || 'LuxuryStay'} · Real-time revenue, occupancy pace, operational SLAs, and forecasting signals.`}
        breadcrumbs={[{ label: 'Console' }, { label: 'Dashboard' }]}
        actions={
          <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
            <Select
              aria-label="Dashboard perspective"
              value={viewMode}
              onChange={(e) => setViewMode(e.target.value)}
              data-testid="dashboard-view-select"
              options={[
                ...(role === 'Super Admin' ? [{ value: 'super_admin', label: 'Chain View' }] : []),
                { value: 'manager', label: 'Manager View' },
                { value: 'accountant', label: 'Accountant' },
              ]}
              className="w-40"
            />
            <Select
              aria-label="Date range"
              value={datePreset}
              onChange={(e) => setDatePreset(e.target.value)}
              data-testid="dashboard-date-select"
              options={[
                { value: 'last_7d', label: 'Last 7d' },
                { value: 'last_14d', label: 'Last 14d' },
                { value: 'last_30d', label: 'Last 30d' },
                { value: 'last_90d', label: 'Last 90d' },
                { value: 'mtd', label: 'Month to Date' },
              ]}
              className="w-36"
            />
            {(data?.branches?.length || 0) > 1 && (
              <Select
                aria-label="Branch scope"
                value={effectiveBranchParam}
                onChange={(e) => setBranchOverride(e.target.value)}
                data-testid="dashboard-branch-select"
                options={[
                  ...(role === 'Super Admin' ? [{ value: 'all', label: 'All Properties' }] : []),
                  ...(data?.branches || []).map((b) => ({
                    value: String(b._id),
                    label: `${b.name} (${b.code})`,
                  })),
                ]}
                className="w-48"
              />
            )}
            <Can permission="reports.view">
              <Link to="/console/reports?tab=forecast">
                <Button size="sm" variant="secondary">
                  Forecast & Reports
                </Button>
              </Link>
            </Can>
          </div>
        }
      />

      {isLoading ? (
        <div className="space-y-6">
          <Grid cols={3}>
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-28 w-full" />
            ))}
          </Grid>
          <Grid cols={2}>
            <Skeleton className="h-72 w-full" />
            <Skeleton className="h-72 w-full" />
          </Grid>
        </div>
      ) : isError ? (
        <ErrorState
          title="Unable to load executive dashboard"
          description="Verify branch access and connection, then retry."
          onRetry={refetch}
        />
      ) : (
        <>
          <div data-testid="dashboard-headline-tiles">{renderHeadlineTiles()}</div>

          <AnomaliesPanel anomalies={data?.anomalies || []} />

          <Grid cols={2}>
            <Card>
              <CardHeader
                title="Revenue & RevPAR Trend"
                subtitle={`Daily net revenue (${currency}) across ${data?.window?.days || 30} days`}
              />
              <CardBody>
                <LuxuryAreaChart
                  data={chartSeries}
                  xKey="date"
                  height={260}
                  series={[
                    { key: 'revenue', label: `Revenue (${currency})`, color: TOKEN_COLORS.gold },
                    { key: 'revpar', label: `RevPAR (${currency})`, color: TOKEN_COLORS.navy },
                  ]}
                />
              </CardBody>
            </Card>

            {viewMode === 'super_admin' && branchChart.length > 0 ? (
              <Card data-testid="branch-comparison-card">
                <CardHeader
                  title="Chain Property Comparison"
                  subtitle="Period revenue contribution & occupancy by property"
                />
                <CardBody>
                  <LuxuryBarChart
                    data={branchChart}
                    xKey="name"
                    height={260}
                    series={[
                      { key: 'revenue', label: `Revenue (${currency})`, color: TOKEN_COLORS.navy },
                      { key: 'occupancy', label: 'Occupancy %', color: TOKEN_COLORS.gold },
                    ]}
                  />
                </CardBody>
              </Card>
            ) : (
              <Card>
                <CardHeader
                  title={viewMode === 'accountant' ? 'Payment Method Mix' : 'Revenue by Channel'}
                  subtitle={
                    viewMode === 'accountant'
                      ? 'Collected folio receipts by tender type'
                      : 'Distribution across Web, Front Desk & Direct sources'
                  }
                />
                <CardBody>
                  {(viewMode === 'accountant' ? paymentMixChart : sourceChart).length === 0 ? (
                    <EmptyState
                      title="No transactions recorded"
                      description="Share breakdown populates automatically once folios or bookings post."
                    />
                  ) : (
                    <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
                      <LuxuryPieChart
                        data={viewMode === 'accountant' ? paymentMixChart : sourceChart}
                        height={220}
                      />
                      <div className="space-y-2 text-xs">
                        {(viewMode === 'accountant'
                          ? finance.paymentMix || []
                          : data?.revenueBySource || []
                        ).map((item) => (
                          <div
                            key={item.method || item.source}
                            className="flex items-center justify-between border-b border-line/60 pb-1.5"
                          >
                            <span className="font-medium text-ink">
                              {item.method || item.source}
                            </span>
                            <span className="tabular-nums text-slate">
                              {formatMoney(item.totalMinor ?? item.revenueMinor ?? 0, currency)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </CardBody>
              </Card>
            )}
          </Grid>

          {viewMode === 'manager' && (live.availableByType || []).length > 0 && (
            <Card data-testid="available-by-type-card">
              <CardHeader
                title="Live Suite Readiness by Room Category"
                subtitle="Available / Ready inventory vs Occupied & Out-of-Order rooms"
              />
              <CardBody>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {live.availableByType.map((rt) => (
                    <div
                      key={rt.roomType}
                      className="rounded-[var(--radius-input)] border border-line bg-ivory p-3.5"
                    >
                      <p className="font-serif text-base font-medium text-ink">{rt.roomType}</p>
                      <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                        <Badge variant="success">{rt.availableNow} Ready</Badge>
                        <Badge variant="info">{rt.occupiedNow} Occupied</Badge>
                        {rt.oooNow > 0 && <Badge variant="danger">{rt.oooNow} OOO</Badge>}
                      </div>
                    </div>
                  ))}
                </div>
              </CardBody>
            </Card>
          )}

          {viewMode === 'super_admin' && (data?.branchComparison || []).length > 0 && (
            <Card>
              <CardHeader
                title="Portfolio Benchmarking Table"
                subtitle="Side-by-side occupancy, ADR, RevPAR, revenue & guest satisfaction"
              />
              <CardBody className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-line text-xs uppercase text-muted">
                    <tr>
                      <th className="py-2 pr-4">Property</th>
                      <th className="py-2 pr-4 text-right">Occ %</th>
                      <th className="py-2 pr-4 text-right">ADR</th>
                      <th className="py-2 pr-4 text-right">RevPAR</th>
                      <th className="py-2 pr-4 text-right">Period Revenue</th>
                      <th className="py-2 text-right">Rating</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {data.branchComparison.map((b) => (
                      <tr key={b.branchId}>
                        <td className="py-2.5 pr-4 font-medium text-ink">
                          {b.name}{' '}
                          <span className="text-xs font-normal text-muted">({b.code})</span>
                        </td>
                        <td className="tabular-nums py-2.5 pr-4 text-right">
                          {b.occupancyPercent}%
                        </td>
                        <td className="tabular-nums py-2.5 pr-4 text-right">
                          {formatMoney(b.adrMinor, b.currency)}
                        </td>
                        <td className="tabular-nums py-2.5 pr-4 text-right">
                          {formatMoney(b.revparMinor, b.currency)}
                        </td>
                        <td className="tabular-nums py-2.5 pr-4 text-right font-medium">
                          {formatMoney(b.totalRevenueMinor, b.currency)}
                        </td>
                        <td className="tabular-nums py-2.5 text-right">
                          {b.avgRating > 0 ? `${b.avgRating}/5` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardBody>
            </Card>
          )}

          <Grid cols={2}>
            <OccupancyHeatmap dailySeries={data?.dailySeries || []} currency={currency} />
            <BookingFunnelCard funnel={data?.bookingFunnel || []} />
          </Grid>
        </>
      )}
    </div>
  );
}
