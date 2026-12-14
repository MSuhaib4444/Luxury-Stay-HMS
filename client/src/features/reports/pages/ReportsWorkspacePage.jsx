import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart3, FileSpreadsheet, TrendingUp } from 'lucide-react';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { Badge, ErrorState, PageHeader, Select, Tabs } from '../../../shared/components/index.js';
import { reportsApi } from '../api/reportsApi.js';
import { AnalyticsHubTab } from '../components/AnalyticsHubTab.jsx';
import { ForecastTab } from '../components/ForecastTab.jsx';
import { ReportBuilderTab } from '../components/ReportBuilderTab.jsx';

export default function ReportsWorkspacePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const activeTab = searchParams.get('tab') || 'analytics';

  const role = useAuthStore((s) => s.role);
  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  const user = useAuthStore((s) => s.user);

  const branchId = selectedBranchId || user?.branches?.[0]?._id || user?.branches?.[0] || null;
  const [datePreset, setDatePreset] = useState('last_30d');
  const [horizonDays, setHorizonDays] = useState(30);

  const {
    data: analyticsData,
    isLoading: loadingAnalytics,
    isError: errorAnalytics,
    refetch: refetchAnalytics,
  } = useQuery({
    queryKey: ['reports-analytics', branchId || 'all', datePreset],
    queryFn: () =>
      reportsApi.getAnalytics({
        branchId: branchId || (role === 'Super Admin' ? 'all' : undefined),
        datePreset,
      }),
  });

  const { data: catalogData, isLoading: loadingCatalog } = useQuery({
    queryKey: ['reports-catalog'],
    queryFn: () => reportsApi.getCatalog(),
  });

  const { data: savedData, refetch: refetchSaved } = useQuery({
    queryKey: ['reports-saved', branchId || 'all'],
    queryFn: () =>
      reportsApi.listSaved({
        branchId: branchId || undefined,
      }),
  });

  const {
    data: forecastData,
    isLoading: loadingForecast,
    refetch: refetchForecast,
  } = useQuery({
    queryKey: ['reports-forecast', branchId || 'first', horizonDays],
    queryFn: () =>
      reportsApi.getForecast({
        branchId: branchId || undefined,
        horizonDays,
      }),
    enabled: activeTab === 'forecast' || Boolean(branchId || role === 'Super Admin'),
  });

  const branchMeta = analyticsData?.branch || forecastData?.branch || null;
  const currency = branchMeta?.currency || 'USD';

  const tabs = [
    {
      id: 'analytics',
      label: (
        <span className="inline-flex items-center gap-1.5">
          <BarChart3 className="h-4 w-4" strokeWidth={1.5} /> Analytics Hub
        </span>
      ),
      content: errorAnalytics ? (
        <ErrorState
          title="Unable to compute hospitality analytics"
          description="Please retry or choose a narrower date range."
          onRetry={refetchAnalytics}
        />
      ) : (
        <AnalyticsHubTab analytics={analyticsData} isLoading={loadingAnalytics} />
      ),
    },
    {
      id: 'builder',
      label: (
        <span className="inline-flex items-center gap-1.5">
          <FileSpreadsheet className="h-4 w-4" strokeWidth={1.5} /> Report Builder &amp; Exports
        </span>
      ),
      content: (
        <ReportBuilderTab
          catalog={catalogData?.items || []}
          savedReports={savedData?.items || []}
          branchId={branchId}
          currency={currency}
          isLoading={loadingCatalog}
          onSavedChanged={() => {
            refetchSaved();
            queryClient.invalidateQueries({ queryKey: ['reports-saved'] });
          }}
        />
      ),
    },
    {
      id: 'forecast',
      label: (
        <span className="inline-flex items-center gap-1.5">
          <TrendingUp className="h-4 w-4" strokeWidth={1.5} /> Demand Forecast &amp; Yield
        </span>
      ),
      content: (
        <ForecastTab
          forecast={forecastData}
          horizonDays={horizonDays}
          onHorizonChange={setHorizonDays}
          branchId={branchId}
          isLoading={loadingForecast}
          onRefetch={refetchForecast}
        />
      ),
    },
  ];

  return (
    <div className="space-y-6" data-testid="reports-workspace">
      <PageHeader
        eyebrow="Business Intelligence"
        title="Reports, Analytics & Forecasting"
        subtitle="Audit revenue yields, guest trends, operational SLAs, custom exports, and transparent demand forecasting."
        breadcrumbs={[
          { label: 'Console', to: '/console/dashboard' },
          { label: 'Reports & Forecast' },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            {branchMeta?.name && <Badge variant="gold">{branchMeta.name}</Badge>}
            <Select
              aria-label="Analytics timeframe"
              value={datePreset}
              onChange={(e) => setDatePreset(e.target.value)}
              data-testid="reports-date-select"
              options={[
                { value: 'last_7d', label: 'Last 7 Days' },
                { value: 'last_14d', label: 'Last 14 Days' },
                { value: 'last_30d', label: 'Last 30 Days' },
                { value: 'last_90d', label: 'Last 90 Days' },
                { value: 'mtd', label: 'Month to Date' },
              ]}
              className="w-40"
            />
          </div>
        }
      />

      <Tabs
        tabs={tabs}
        activeId={activeTab}
        onChange={(nextId) => setSearchParams({ tab: nextId }, { replace: true })}
      />
    </div>
  );
}
