import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CreditCard, FileDown, Receipt } from 'lucide-react';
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
import { Reveal } from '../../../shared/motion/index.js';
import { formatDate, formatMoney } from '../../../shared/utils/format.js';
import { portalApi, triggerBlobDownload } from '../api/portalApi.js';
import { PortalInvoicePayModal } from '../components/PortalInvoicePayModal.jsx';

export function PortalBillingPage() {
  const queryClient = useQueryClient();
  const [payFolio, setPayFolio] = useState(null);
  const [downloadingId, setDownloadingId] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['portal-billing'],
    queryFn: () => portalApi.listBilling(),
  });

  const handleDownloadInvoice = async (inv) => {
    setDownloadingId(inv._id);
    try {
      const blob = await portalApi.downloadInvoicePdf(inv._id);
      triggerBlobDownload(blob, `${inv.invoiceNumber}.pdf`);
    } catch {
      toast.error('Unable to download invoice PDF');
    } finally {
      setDownloadingId('');
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <ErrorState
        title="Unable to load statements"
        description="Retry retrieving your folios and invoices."
        onRetry={refetch}
      />
    );
  }

  const { folios = [], invoices = [] } = data;

  return (
    <div className="space-y-8" data-testid="portal-billing-page">
      <Reveal className="border-b border-line pb-5">
        <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold">
          Folios & Statements
        </span>
        <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Invoices & Payments</h1>
        <p className="mt-1 text-sm text-slate">
          Inspect itemized room charges, settle open folio balances securely by card, and download
          official invoices.
        </p>
      </Reveal>

      <Reveal className="space-y-4">
        <h2 className="font-serif text-xl font-semibold text-ink">Stay Folios ({folios.length})</h2>
        {folios.length === 0 ? (
          <EmptyState
            title="No folios available yet"
            description="Your live stay folio opens automatically at check-in."
          />
        ) : (
          <div className="space-y-4" data-testid="portal-folios-list">
            {folios.map((folio) => {
              const currency = folio.currency || folio.branch?.currency || 'USD';
              return (
                <Card key={folio._id} data-testid={`portal-folio-${folio.folioNumber}`}>
                  <CardHeader
                    title={`Folio ${folio.folioNumber} · ${folio.branch?.name || 'Hotel'}`}
                    subtitle={`Stay ${folio.booking?.reference || '—'} · ${formatDate(
                      folio.booking?.checkIn
                    )} – ${formatDate(folio.booking?.checkOut)}`}
                    action={
                      <div className="flex items-center gap-2">
                        <StatusPill status={folio.status} />
                        {folio.balanceMinor > 0 && (
                          <Button
                            size="sm"
                            leftIcon={<CreditCard className="h-4 w-4" strokeWidth={1.5} />}
                            onClick={() => setPayFolio(folio)}
                            data-testid={`pay-folio-${folio.folioNumber}`}
                          >
                            Pay {formatMoney(folio.balanceMinor, currency)}
                          </Button>
                        )}
                      </div>
                    }
                  />
                  <CardBody className="space-y-4">
                    <div className="grid grid-cols-1 gap-3 rounded-[var(--radius-control)] border border-line bg-ivory p-3.5 text-sm sm:grid-cols-3">
                      <div>
                        <span className="text-xs text-muted">Charges Posted</span>
                        <p className="font-semibold tabular-nums text-ink">
                          {formatMoney(folio.chargesTotalMinor || 0, currency)}
                        </p>
                      </div>
                      <div>
                        <span className="text-xs text-muted">Payments & Credits</span>
                        <p className="font-semibold tabular-nums text-success">
                          {formatMoney(folio.paymentsTotalMinor || 0, currency)}
                        </p>
                      </div>
                      <div>
                        <span className="text-xs text-muted">Outstanding Balance</span>
                        <p
                          className={`font-serif text-lg font-semibold tabular-nums ${
                            folio.balanceMinor > 0 ? 'text-danger' : 'text-success'
                          }`}
                        >
                          {formatMoney(folio.balanceMinor || 0, currency)}
                        </p>
                      </div>
                    </div>

                    {folio.charges?.length > 0 && (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-line text-muted">
                              <th className="py-2 pr-3 font-medium">Date</th>
                              <th className="py-2 pr-3 font-medium">Description</th>
                              <th className="py-2 pr-3 font-medium">Category</th>
                              <th className="py-2 text-right font-medium">Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-line/60">
                            {folio.charges.map((ch) => (
                              <tr key={ch._id}>
                                <td className="py-2 pr-3 text-slate">
                                  {formatDate(ch.serviceDate)}
                                </td>
                                <td className="py-2 pr-3 font-medium text-ink">{ch.description}</td>
                                <td className="py-2 pr-3">
                                  <Badge variant="outline">{ch.category}</Badge>
                                </td>
                                <td className="py-2 text-right font-medium tabular-nums text-ink">
                                  {formatMoney(ch.totalMinor, currency)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </CardBody>
                </Card>
              );
            })}
          </div>
        )}
      </Reveal>

      <Reveal className="space-y-4">
        <h2 className="font-serif text-xl font-semibold text-ink">
          Issued Tax Invoices ({invoices.length})
        </h2>
        {invoices.length === 0 ? (
          <EmptyState
            title="No finalised invoices yet"
            description="Official tax invoices are issued upon check-out or request at reception."
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2" data-testid="portal-invoices-list">
            {invoices.map((inv) => (
              <Card key={inv._id}>
                <CardBody className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Receipt className="h-4 w-4 text-gold" strokeWidth={1.5} />
                      <span className="font-mono text-sm font-semibold text-ink">
                        {inv.invoiceNumber}
                      </span>
                      <StatusPill status={inv.status} />
                    </div>
                    <p className="text-xs text-slate">
                      {inv.branch?.name} · Stay {inv.booking?.reference || '—'}
                    </p>
                    <p className="pt-1 font-serif text-xl font-semibold tabular-nums text-ink">
                      {formatMoney(inv.totalMinor || 0, inv.currency || 'USD')}
                    </p>
                    <p className="text-[11px] text-muted">Issued {formatDate(inv.issuedAt)}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    leftIcon={<FileDown className="h-4 w-4" strokeWidth={1.5} />}
                    loading={downloadingId === inv._id}
                    onClick={() => handleDownloadInvoice(inv)}
                    data-testid={`download-invoice-${inv.invoiceNumber}`}
                  >
                    PDF
                  </Button>
                </CardBody>
              </Card>
            ))}
          </div>
        )}
      </Reveal>

      <PortalInvoicePayModal
        open={Boolean(payFolio)}
        folio={payFolio}
        onClose={() => setPayFolio(null)}
        onPaid={() => {
          refetch();
          queryClient.invalidateQueries({ queryKey: ['portal-dashboard'] });
          queryClient.invalidateQueries({ queryKey: ['portal-stays'] });
        }}
      />
    </div>
  );
}
