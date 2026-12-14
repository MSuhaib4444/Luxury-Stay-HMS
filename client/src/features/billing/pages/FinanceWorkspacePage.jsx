import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Banknote,
  Building2,
  CircleDollarSign,
  Receipt,
  RotateCcw,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  Input,
  LuxuryAreaChart,
  LuxuryBarChart,
  LuxuryPieChart,
  PageHeader,
  Skeleton,
  StatTile,
  StatusPill,
  Tabs,
} from '../../../shared/components/index.js';
import { TOKEN_COLORS } from '../../../shared/constants/tokens.js';
import { formatDate, formatMoney } from '../../../shared/utils/format.js';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { useReservationSocket } from '../../reservations/hooks/useReservationSocket.js';
import { billingApi } from '../api/billingApi.js';
import { CashUpTab } from '../components/CashUpTab.jsx';
import { CityLedgerTab } from '../components/CityLedgerTab.jsx';
import { FolioDetailDrawer } from '../components/FolioDetailDrawer.jsx';
import { InvoiceViewerModal } from '../components/InvoiceViewerModal.jsx';
import { NightAuditTab } from '../components/NightAuditTab.jsx';
import { RefundQueueTab } from '../components/RefundQueueTab.jsx';

export default function FinanceWorkspacePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);

  const [activeTab, setActiveTab] = useState('overview');
  const [folioSearch, setFolioSearch] = useState('');
  const [folioStatusFilter, setFolioStatusFilter] = useState('');
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [selectedFolioId, setSelectedFolioId] = useState(null);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState(null);

  useReservationSocket(selectedBranchId);

  const {
    data: dashboard,
    isLoading: loadingDash,
    isError: errorDash,
    refetch: refetchDash,
  } = useQuery({
    queryKey: ['billing-dashboard', selectedBranchId],
    queryFn: () => billingApi.getDashboard({ branchId: selectedBranchId || undefined }),
  });

  const branchId = dashboard?.branch?._id || selectedBranchId;
  const currency = dashboard?.branch?.currency || 'USD';

  const {
    data: foliosData,
    isLoading: loadingFolios,
    refetch: refetchFolios,
  } = useQuery({
    queryKey: [
      'billing-folios',
      branchId,
      folioSearch,
      folioStatusFilter,
      flaggedOnly ? 'true' : 'false',
    ],
    queryFn: () =>
      billingApi.listFolios({
        branchId,
        search: folioSearch || undefined,
        status: folioStatusFilter || undefined,
        flaggedUnpaid: flaggedOnly ? 'true' : undefined,
        limit: 50,
      }),
    enabled: Boolean(branchId),
  });

  const {
    data: invoicesData,
    isLoading: loadingInvoices,
    refetch: refetchInvoices,
  } = useQuery({
    queryKey: ['billing-invoices', branchId, invoiceSearch],
    queryFn: () =>
      billingApi.listInvoices({
        branchId,
        search: invoiceSearch || undefined,
        limit: 50,
      }),
    enabled: Boolean(branchId),
  });

  const folioList = useMemo(() => foliosData?.items || [], [foliosData]);
  const invoiceList = invoicesData?.items || [];

  useEffect(() => {
    const qFolio = searchParams.get('folio');
    const qTab = searchParams.get('tab');
    if (qTab) setActiveTab(qTab);
    if (qFolio && folioList.length > 0) {
      const match = folioList.find((f) => f.folioNumber === qFolio || String(f._id) === qFolio);
      if (match) {
        setSelectedFolioId(match._id);
        setActiveTab('folios');
        const next = new URLSearchParams(searchParams);
        next.delete('folio');
        setSearchParams(next, { replace: true });
      }
    }
  }, [searchParams, folioList, setSearchParams]);

  const kpis = dashboard?.kpis || {
    grossRevenueMinor: 0,
    collectedNetMinor: 0,
    openReceivablesMinor: 0,
    refundsTotalMinor: 0,
    pendingRefundsCount: 0,
    pendingTransfersCount: 0,
    flaggedUnpaidCount: 0,
    cityLedgerReceivableMinor: 0,
  };

  const handleRefreshAll = () => {
    refetchDash();
    refetchFolios();
    refetchInvoices();
    queryClient.invalidateQueries({ queryKey: ['billing-refunds'] });
  };

  if (loadingDash && !dashboard) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-16 w-72" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <Skeleton key={n} className="h-28 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (errorDash) {
    return (
      <ErrorState
        title="Unable to load Finance & Billing console"
        description="Could not fetch revenue analytics or property folios."
        onRetry={refetchDash}
      />
    );
  }

  const tabs = [
    {
      id: 'overview',
      label: 'Accountant Overview',
      content: (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <CardHeader
                title="Revenue, Collections & Refunds (14 Days)"
                subtitle={`Amounts in ${currency}`}
              />
              <CardBody>
                {(dashboard?.dailyTrend || []).length === 0 ? (
                  <p className="text-sm text-muted">No financial postings in this period.</p>
                ) : (
                  <LuxuryAreaChart
                    data={dashboard.dailyTrend}
                    xKey="date"
                    series={[
                      { key: 'revenue', label: 'Posted Charges', color: TOKEN_COLORS.gold },
                      { key: 'collected', label: 'Collected', color: TOKEN_COLORS.success },
                      { key: 'refunds', label: 'Refunds', color: TOKEN_COLORS.danger },
                    ]}
                    height={250}
                  />
                )}
              </CardBody>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader title="Payment Mix" subtitle="Share of settled collections by method" />
              <CardBody>
                {(dashboard?.paymentMix || []).length === 0 ? (
                  <EmptyState
                    title="No collections recorded yet"
                    description="Collected Card, Cash, Bank Transfer, and Corporate payments appear here."
                  />
                ) : (
                  <>
                    <LuxuryPieChart
                      data={dashboard.paymentMix}
                      nameKey="name"
                      valueKey="value"
                      height={195}
                    />
                    <div className="mt-2 space-y-1 text-xs">
                      {dashboard.paymentMix.map((m) => (
                        <div key={m.name} className="flex justify-between">
                          <span className="text-slate">{m.name}</span>
                          <strong className="tabular-nums text-ink">
                            {formatMoney(m.valueMinor, currency)}
                          </strong>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </CardBody>
            </Card>
          </div>

          <Card>
            <CardHeader
              title="Revenue by Charge Category"
              subtitle="Room, Dining, Spa, Minibar, Laundry, Transport & Fees"
            />
            <CardBody>
              {(dashboard?.revenueByCategory || []).length === 0 ? (
                <p className="text-sm text-muted">No categorised charges posted yet.</p>
              ) : (
                <LuxuryBarChart
                  data={dashboard.revenueByCategory}
                  xKey="category"
                  series={[
                    { key: 'amount', label: `Revenue (${currency})`, color: TOKEN_COLORS.navy },
                  ]}
                  height={230}
                />
              )}
            </CardBody>
          </Card>
        </div>
      ),
    },
    {
      id: 'folios',
      label: `Folios (${foliosData?.total ?? folioList.length})`,
      content: (
        <Card data-testid="folios-list-panel">
          <CardHeader
            title="Guest & Room Folios"
            subtitle="Inspect itemized timelines, split billing, charge transfers, payments & refunds"
            action={
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  placeholder="Search folio, booking ref, guest…"
                  value={folioSearch}
                  onChange={(e) => setFolioSearch(e.target.value)}
                  className="w-56"
                  data-testid="folios-search-input"
                />
                <div className="flex gap-1">
                  {['', 'Open', 'Settled', 'Closed'].map((st) => (
                    <button
                      key={st || 'all'}
                      type="button"
                      onClick={() => setFolioStatusFilter(st)}
                      className={`rounded border px-2.5 py-1 text-xs font-medium ${
                        folioStatusFilter === st
                          ? 'border-gold bg-navy text-ivory'
                          : 'border-line bg-white text-ink'
                      }`}
                    >
                      {st || 'All'}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setFlaggedOnly((v) => !v)}
                    className={`rounded border px-2.5 py-1 text-xs font-medium ${
                      flaggedOnly
                        ? 'border-danger bg-danger text-white'
                        : 'border-line bg-white text-ink'
                    }`}
                  >
                    Unpaid Flagged ({kpis.flaggedUnpaidCount})
                  </button>
                </div>
              </div>
            }
          />
          <CardBody>
            {loadingFolios ? (
              <Skeleton className="h-44 w-full" />
            ) : folioList.length === 0 ? (
              <EmptyState
                title="No folios match current filter"
                description="Folios open automatically on check-in or night audit."
              />
            ) : (
              <div className="space-y-2.5">
                {folioList.map((f) => (
                  <div
                    key={f._id}
                    data-testid={`folio-row-${f.folioNumber}`}
                    className="flex flex-col justify-between gap-3 rounded-[var(--radius-control)] border border-line bg-ivory/40 p-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-ink">{f.folioNumber}</span>
                        <StatusPill status={f.status} />
                        {f.flaggedUnpaid && f.balanceMinor > 0 && (
                          <Badge variant="danger">Unpaid Flagged</Badge>
                        )}
                        {f.booking?.reference && (
                          <span className="text-xs font-medium text-slate">
                            {f.booking.reference}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate">
                        {f.guest?.firstName} {f.guest?.lastName} · Charges:{' '}
                        <strong className="tabular-nums text-ink">
                          {formatMoney(f.chargesTotalMinor, currency)}
                        </strong>{' '}
                        · Paid:{' '}
                        <strong className="tabular-nums text-success">
                          {formatMoney(f.paymentsTotalMinor, currency)}
                        </strong>
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <span
                        className={`tabular-nums font-serif text-xl font-semibold ${
                          f.balanceMinor > 0 ? 'text-danger' : 'text-success'
                        }`}
                      >
                        {formatMoney(f.balanceMinor, currency)}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => setSelectedFolioId(f._id)}
                        data-testid={`open-folio-btn-${f.folioNumber}`}
                      >
                        Open Folio
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      ),
    },
    {
      id: 'invoices',
      label: `Invoices (${invoicesData?.total ?? invoiceList.length})`,
      content: (
        <Card data-testid="invoices-list-panel">
          <CardHeader
            title="Sequential Invoices & Proforma Statements"
            subtitle="Immutable finalised tax invoices, HTML/PDF downloads, email dispatch, and credit notes"
            action={
              <Input
                placeholder="Search invoice #, booking, guest…"
                value={invoiceSearch}
                onChange={(e) => setInvoiceSearch(e.target.value)}
                className="w-56"
              />
            }
          />
          <CardBody>
            {loadingInvoices ? (
              <Skeleton className="h-44 w-full" />
            ) : invoiceList.length === 0 ? (
              <EmptyState
                title="No invoices issued yet"
                description="Finalised invoices generate on check-out or manually from any folio."
              />
            ) : (
              <div className="space-y-2.5">
                {invoiceList.map((inv) => (
                  <div
                    key={inv._id}
                    data-testid={`invoice-row-${inv.invoiceNumber}`}
                    className="flex flex-col justify-between gap-3 rounded-[var(--radius-control)] border border-line bg-ivory/40 p-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-ink">{inv.invoiceNumber}</span>
                        <Badge variant={inv.status === 'Finalised' ? 'success' : 'gold'}>
                          {inv.type} · {inv.status}
                        </Badge>
                      </div>
                      <p className="text-xs text-slate">
                        {inv.guestSnapshot?.name} · Ref {inv.bookingSnapshot?.reference} · Issued{' '}
                        {formatDate(inv.issuedAt)}
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right tabular-nums text-xs">
                        <p className="font-serif text-lg font-semibold text-ink">
                          {formatMoney(inv.totalMinor, currency)}
                        </p>
                        <p className="text-slate">Bal: {formatMoney(inv.balanceMinor, currency)}</p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => setSelectedInvoiceId(inv._id)}
                        data-testid={`view-invoice-btn-${inv.invoiceNumber}`}
                      >
                        Open Invoice
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      ),
    },
    {
      id: 'refunds',
      label: `Refund Queue (${kpis.pendingRefundsCount})`,
      content: <RefundQueueTab branchId={branchId} currency={currency} />,
    },
    {
      id: 'city-ledger',
      label: 'City Ledger',
      content: (
        <CityLedgerTab
          branchId={branchId}
          currency={currency}
          onOpenFolio={(id) => setSelectedFolioId(id)}
        />
      ),
    },
    {
      id: 'cash-up',
      label: 'Cashier Cash-Up',
      content: <CashUpTab branchId={branchId} currency={currency} />,
    },
    {
      id: 'night-audit',
      label: 'Night Audit',
      content: <NightAuditTab branchId={branchId} currency={currency} />,
    },
  ];

  return (
    <div className="space-y-6" data-testid="finance-workspace-page">
      <PageHeader
        eyebrow="Financial Operations & Accounting"
        title="Billing & Finance"
        subtitle={`${dashboard?.branch?.name || 'Property'} · Folios, settlements, tax invoices, cash-up & night audit`}
        actions={
          <Button type="button" size="sm" variant="secondary" onClick={handleRefreshAll}>
            Refresh Ledger
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatTile
          label="Gross Charges"
          value={kpis.grossRevenueMinor}
          formatter={(v) => formatMoney(Math.round(v), currency)}
          icon={CircleDollarSign}
        />
        <StatTile
          label="Collected Net"
          value={kpis.collectedNetMinor}
          formatter={(v) => formatMoney(Math.round(v), currency)}
          icon={Banknote}
        />
        <StatTile
          label="Open Receivables"
          value={kpis.openReceivablesMinor}
          formatter={(v) => formatMoney(Math.round(v), currency)}
          icon={AlertTriangle}
        />
        <StatTile
          label="City Ledger AR"
          value={kpis.cityLedgerReceivableMinor}
          formatter={(v) => formatMoney(Math.round(v), currency)}
          icon={Building2}
        />
        <StatTile
          label="Refunds Issued"
          value={kpis.refundsTotalMinor}
          formatter={(v) => formatMoney(Math.round(v), currency)}
          icon={RotateCcw}
        />
        <StatTile
          label="Pending Approvals"
          value={kpis.pendingRefundsCount + kpis.pendingTransfersCount}
          icon={Receipt}
        />
      </div>

      <Tabs tabs={tabs} activeId={activeTab} onChange={setActiveTab} />

      <FolioDetailDrawer
        open={Boolean(selectedFolioId)}
        folioId={selectedFolioId}
        otherFolios={folioList}
        onClose={() => setSelectedFolioId(null)}
        onOpenInvoice={(invId) => setSelectedInvoiceId(invId)}
        onUpdated={handleRefreshAll}
      />

      <InvoiceViewerModal
        open={Boolean(selectedInvoiceId)}
        invoiceId={selectedInvoiceId}
        onClose={() => setSelectedInvoiceId(null)}
        onUpdated={handleRefreshAll}
      />
    </div>
  );
}
