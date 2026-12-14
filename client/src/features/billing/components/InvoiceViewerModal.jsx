import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileDown, FileText, Lock, Mail, Printer, RotateCcw } from 'lucide-react';
import {
  Badge,
  Button,
  ErrorState,
  Input,
  Modal,
  Select,
  Skeleton,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { formatDate, formatMoney } from '../../../shared/utils/format.js';
import { billingApi } from '../api/billingApi.js';

function savePdfBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function InvoiceViewerModal({ open, invoiceId, onClose, onUpdated }) {
  const { can } = usePermission();
  const [viewMode, setViewMode] = useState('structured'); // structured | html
  const [emailInput, setEmailInput] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const [showCreditForm, setShowCreditForm] = useState(false);
  const [cnDollars, setCnDollars] = useState('');
  const [cnType, setCnType] = useState('Correction');
  const [cnReason, setCnReason] = useState('');
  const [submittingCn, setSubmittingCn] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['billing-invoice-detail', invoiceId],
    queryFn: () => billingApi.getInvoice(invoiceId),
    enabled: Boolean(open && invoiceId),
  });

  const { data: htmlPreview } = useQuery({
    queryKey: ['billing-invoice-html', invoiceId],
    queryFn: () => billingApi.getInvoiceHtml(invoiceId),
    enabled: Boolean(open && invoiceId && viewMode === 'html'),
  });

  const invoice = data?.invoice;
  const creditNotes = data?.creditNotes || [];
  const creditedTotalMinor = data?.creditedTotalMinor || 0;
  const netBalanceMinor = data?.netBalanceMinor ?? invoice?.balanceMinor ?? 0;
  const currency = invoice?.currency || 'USD';
  const maxCreditableMinor = Math.max(0, (invoice?.totalMinor || 0) - creditedTotalMinor);

  const handleDownloadPdf = async () => {
    if (!invoice) return;
    setDownloadingPdf(true);
    try {
      const blob = await billingApi.downloadInvoicePdf(invoice._id);
      savePdfBlob(blob, `${invoice.invoiceNumber}.pdf`);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to generate PDF invoice');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handlePrint = async () => {
    if (!invoice) return;
    try {
      const html = htmlPreview || (await billingApi.getInvoiceHtml(invoice._id));
      const win = window.open('', '_blank', 'width=880,height=920');
      if (!win) {
        window.print();
        return;
      }
      win.document.write(
        `<!doctype html><html><head><title>${invoice.invoiceNumber}</title></head><body>${html}</body></html>`
      );
      win.document.close();
      win.focus();
      win.print();
    } catch {
      window.print();
    }
  };

  const handleSendEmail = async () => {
    if (!invoice) return;
    setSendingEmail(true);
    try {
      const res = await billingApi.emailInvoice(invoice._id, {
        toEmail: emailInput.trim() || undefined,
      });
      toast.success(`Invoice emailed to ${res.sentTo}.`);
      await refetch();
      onUpdated?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to send invoice email');
    } finally {
      setSendingEmail(false);
    }
  };

  const handleIssueCreditNote = async (e) => {
    e.preventDefault();
    const amtMinor = Math.round((Number.parseFloat(cnDollars || '0') || 0) * 100);
    if (!Number.isFinite(amtMinor) || amtMinor < 1) {
      toast.error('Enter a credit note amount greater than zero.');
      return;
    }
    if (amtMinor > maxCreditableMinor) {
      toast.error(
        `Credit note exceeds remaining creditable amount (${formatMoney(maxCreditableMinor, currency)}).`
      );
      return;
    }
    if (!cnReason.trim() || cnReason.trim().length < 3) {
      toast.error('Credit note requires a clear audit reason.');
      return;
    }

    setSubmittingCn(true);
    try {
      const res = await billingApi.issueCreditNote(invoice._id, {
        amountMinor: amtMinor,
        creditNoteType: cnType,
        postToFolio: true,
        reason: cnReason.trim(),
      });
      toast.success(`Issued Credit Note ${res.creditNote?.creditNoteNumber}`);
      setShowCreditForm(false);
      setCnDollars('');
      setCnReason('');
      await refetch();
      onUpdated?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to issue credit note');
    } finally {
      setSubmittingCn(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={invoice ? `${invoice.invoiceNumber}` : 'Invoice Viewer'}
      subtitle={
        invoice
          ? `${invoice.type} · ${invoice.branchSnapshot?.name || ''} · Issued ${formatDate(invoice.issuedAt)}`
          : 'Loading statement…'
      }
      size="xl"
    >
      {isLoading ? (
        <div className="space-y-3 py-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-56 w-full" />
        </div>
      ) : isError || !invoice ? (
        <ErrorState
          title="Unable to load invoice"
          description="Could not fetch invoice lines and tax breakdown."
          onRetry={refetch}
        />
      ) : (
        <div className="space-y-4" data-testid="invoice-viewer-modal">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-line bg-white p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={invoice.status === 'Finalised' ? 'success' : 'gold'}>
                {invoice.status}
              </Badge>
              {invoice.isImmutable && (
                <Badge variant="navy">
                  <Lock className="mr-1 h-3 w-3" strokeWidth={1.5} />
                  Immutable Final
                </Badge>
              )}
              <button
                type="button"
                onClick={() => setViewMode(viewMode === 'structured' ? 'html' : 'structured')}
                className="rounded border border-line px-2.5 py-1 text-xs font-medium text-ink hover:border-gold"
              >
                {viewMode === 'structured' ? 'HTML Preview' : 'Structured View'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                loading={downloadingPdf}
                leftIcon={<FileDown className="h-3.5 w-3.5" strokeWidth={1.5} />}
                onClick={handleDownloadPdf}
                data-testid="invoice-download-pdf-btn"
              >
                PDF
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                leftIcon={<Printer className="h-3.5 w-3.5" strokeWidth={1.5} />}
                onClick={handlePrint}
                data-testid="invoice-print-btn"
              >
                Print
              </Button>
              {can('billing.refund') &&
                invoice.type === 'Final' &&
                invoice.status === 'Finalised' &&
                maxCreditableMinor > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    leftIcon={<RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />}
                    onClick={() => {
                      setShowCreditForm((v) => !v);
                      setCnDollars((Math.min(5000, maxCreditableMinor) / 100).toFixed(2));
                    }}
                    data-testid="open-credit-note-btn"
                  >
                    Issue Credit Note
                  </Button>
                )}
            </div>
          </div>

          {viewMode === 'html' ? (
            <div
              data-testid="invoice-html-preview"
              className="max-h-[420px] overflow-auto rounded-[var(--radius-card)] border border-line bg-white p-2"
              dangerouslySetInnerHTML={{
                __html: htmlPreview || '<p class="p-4">Loading preview…</p>',
              }}
            />
          ) : (
            <div className="space-y-4 rounded-[var(--radius-card)] border border-line bg-white p-5">
              <div className="grid grid-cols-1 gap-4 border-b border-line pb-4 sm:grid-cols-2 text-xs">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Guest / Bill To
                  </p>
                  <p className="mt-1 text-sm font-semibold text-ink">
                    {invoice.guestSnapshot?.name}
                  </p>
                  <p className="text-slate">{invoice.guestSnapshot?.email || '—'}</p>
                  <p className="text-slate">{invoice.guestSnapshot?.phone || '—'}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Property &amp; Stay
                  </p>
                  <p className="mt-1 text-sm font-semibold text-ink">
                    {invoice.branchSnapshot?.name} ({invoice.branchSnapshot?.code})
                  </p>
                  <p className="text-slate">
                    Booking {invoice.bookingSnapshot?.reference} · Rooms:{' '}
                    {invoice.bookingSnapshot?.roomNumbers || '—'}
                  </p>
                  <p className="text-slate">
                    {formatDate(invoice.bookingSnapshot?.checkIn)} –{' '}
                    {formatDate(invoice.bookingSnapshot?.checkOut)}
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-line bg-sand/60 text-ink">
                      <th className="px-2.5 py-2 font-semibold">Date</th>
                      <th className="px-2.5 py-2 font-semibold">Item / Category</th>
                      <th className="px-2.5 py-2 text-center font-semibold">Qty</th>
                      <th className="px-2.5 py-2 text-right font-semibold">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(invoice.lineItems || []).map((li, idx) => (
                      <tr key={idx} className="border-b border-line/60">
                        <td className="px-2.5 py-2 text-slate">{formatDate(li.serviceDate)}</td>
                        <td className="px-2.5 py-2">
                          <span className="font-medium text-ink">{li.description}</span>
                          <span className="ml-1.5 text-muted">({li.category})</span>
                        </td>
                        <td className="px-2.5 py-2 text-center">{li.quantity}</td>
                        <td className="tabular-nums px-2.5 py-2 text-right font-medium text-ink">
                          {formatMoney(li.totalMinor, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="ml-auto max-w-sm space-y-1.5 border-t border-line pt-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate">Subtotal</span>
                  <span className="tabular-nums text-ink">
                    {formatMoney(invoice.subtotalMinor, currency)}
                  </span>
                </div>
                {invoice.discountTotalMinor > 0 && (
                  <div className="flex justify-between text-success">
                    <span>Discounts</span>
                    <span className="tabular-nums">
                      -{formatMoney(invoice.discountTotalMinor, currency)}
                    </span>
                  </div>
                )}
                {invoice.serviceChargeMinor > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate">Service Charge</span>
                    <span className="tabular-nums text-ink">
                      {formatMoney(invoice.serviceChargeMinor, currency)}
                    </span>
                  </div>
                )}
                {(invoice.taxBreakdown || []).map((tax, i) => (
                  <div key={i} className="flex justify-between">
                    <span className="text-slate">
                      {tax.name} ({tax.ratePercent}% · {tax.isInclusive ? 'Incl.' : 'Excl.'})
                    </span>
                    <span className="tabular-nums text-ink">
                      {formatMoney(tax.amountMinor, currency)}
                    </span>
                  </div>
                ))}
                <div className="flex justify-between border-t border-line pt-1.5 text-sm font-semibold text-ink">
                  <span>Invoice Total</span>
                  <span className="tabular-nums" data-testid="invoice-total">
                    {formatMoney(invoice.totalMinor, currency)}
                  </span>
                </div>
                <div className="flex justify-between text-success">
                  <span>Payments Applied</span>
                  <span className="tabular-nums">-{formatMoney(invoice.paidMinor, currency)}</span>
                </div>
                {creditNotes.map((cn) => (
                  <div key={cn._id} className="flex justify-between text-danger">
                    <span>
                      Credit Note {cn.creditNoteNumber} ({cn.reason})
                    </span>
                    <span className="tabular-nums">-{formatMoney(cn.amountMinor, currency)}</span>
                  </div>
                ))}
                <div className="flex justify-between border-t border-gold pt-2 text-sm font-bold text-ink">
                  <span>Net Balance Due</span>
                  <span className="tabular-nums" data-testid="invoice-net-balance">
                    {formatMoney(netBalanceMinor, currency)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {showCreditForm && (
            <form
              onSubmit={handleIssueCreditNote}
              data-testid="credit-note-form"
              className="space-y-3 rounded-[var(--radius-card)] border border-gold/50 bg-sand/40 p-4"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                <FileText className="h-4 w-4 text-gold" strokeWidth={1.5} />
                Issue Formal Credit Note (Immutable Invoice Adjustment)
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  label={`Credit Amount (${currency}, max ${formatMoney(maxCreditableMinor, currency)})`}
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={cnDollars}
                  onChange={(e) => setCnDollars(e.target.value)}
                  data-testid="credit-note-amount-input"
                />
                <Select
                  label="Credit Note Type"
                  value={cnType}
                  onChange={(e) => setCnType(e.target.value)}
                  options={[
                    { value: 'Correction', label: 'Billing Correction' },
                    { value: 'Allowance', label: 'Guest Goodwill Allowance' },
                    { value: 'RefundLinked', label: 'Refund Linked Credit' },
                  ]}
                />
              </div>
              <Textarea
                label="Audit Reason"
                required
                placeholder="Explain why the finalised invoice requires a credit note…"
                value={cnReason}
                onChange={(e) => setCnReason(e.target.value)}
                data-testid="credit-note-reason-input"
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={() => setShowCreditForm(false)}>
                  Cancel
                </Button>
                <Button type="submit" loading={submittingCn} data-testid="credit-note-submit-btn">
                  Issue Credit Note
                </Button>
              </div>
            </form>
          )}

          {can('billing.write') && (
            <div className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-line bg-white p-3 sm:flex-row sm:items-end">
              <div className="flex-1">
                <Input
                  label="Email PDF Invoice To"
                  type="email"
                  placeholder={invoice.guestSnapshot?.email || 'guest@email.example'}
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  data-testid="invoice-email-input"
                />
              </div>
              <Button
                type="button"
                loading={sendingEmail}
                leftIcon={<Mail className="h-4 w-4" strokeWidth={1.5} />}
                onClick={handleSendEmail}
                data-testid="invoice-email-send-btn"
              >
                Send Invoice ({invoice.emailCount || 0})
              </Button>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
