import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRightLeft,
  CheckCircle2,
  CreditCard,
  FileText,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  ShieldAlert,
  Split,
  Trash2,
} from 'lucide-react';
import {
  Badge,
  Button,
  Checkbox,
  Drawer,
  ErrorState,
  Input,
  Modal,
  Select,
  Skeleton,
  StatusPill,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { formatDate, formatMoney } from '../../../shared/utils/format.js';
import { billingApi } from '../api/billingApi.js';
import { FolioPaymentDialog } from './FolioPaymentDialog.jsx';

const CATEGORY_OPTIONS = [
  { value: 'Room', label: 'Room' },
  { value: 'FoodBeverage', label: 'Food & Beverage' },
  { value: 'Laundry', label: 'Laundry' },
  { value: 'Spa', label: 'Spa' },
  { value: 'Minibar', label: 'Minibar' },
  { value: 'Transport', label: 'Transport' },
  { value: 'Damage', label: 'Damage' },
  { value: 'Fee', label: 'Fee' },
  { value: 'RoomService', label: 'Room Service' },
  { value: 'Penalty', label: 'Penalty' },
  { value: 'Discount', label: 'Discount' },
  { value: 'Adjustment', label: 'Adjustment' },
  { value: 'Other', label: 'Other' },
];

export function FolioDetailDrawer({
  open,
  folioId,
  otherFolios = [],
  onClose,
  onOpenInvoice,
  onUpdated,
}) {
  const queryClient = useQueryClient();
  const { can } = usePermission();

  const [showPayDialog, setShowPayDialog] = useState(false);
  const [showAddCharge, setShowAddCharge] = useState(false);
  const [voidTarget, setVoidTarget] = useState(null);
  const [adjustTarget, setAdjustTarget] = useState(null);
  const [showSplitModal, setShowSplitModal] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [refundTarget, setRefundTarget] = useState(null);

  const [chargeCat, setChargeCat] = useState('FoodBeverage');
  const [chargeDesc, setChargeDesc] = useState('');
  const [chargeQty, setChargeQty] = useState(1);
  const [chargeUnitDollars, setChargeUnitDollars] = useState('');
  const [chargeDiscountDollars, setChargeDiscountDollars] = useState('0');
  const [applyBranchTaxes, setApplyBranchTaxes] = useState(true);
  const [chargeSplitId, setChargeSplitId] = useState('');
  const [overrideClosedDay, setOverrideClosedDay] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  const [actionReason, setActionReason] = useState('');
  const [adjustDollars, setAdjustDollars] = useState('');
  const [refundDollars, setRefundDollars] = useState('');
  const [submitRefundQueue, setSubmitRefundQueue] = useState(false);

  const [splitsDraft, setSplitsDraft] = useState([
    { splitId: 'PAYER-1', payerName: '', payerType: 'Guest', sharePercent: 50, companyCode: '' },
    { splitId: 'PAYER-2', payerName: '', payerType: 'Company', sharePercent: 50, companyCode: '' },
  ]);

  const [selectedChargeIds, setSelectedChargeIds] = useState([]);
  const [transferTargetFolioId, setTransferTargetFolioId] = useState('');
  const [transferReason, setTransferReason] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['billing-folio-detail', folioId],
    queryFn: () => billingApi.getFolio(folioId),
    enabled: Boolean(open && folioId),
  });

  const folio = data?.folio;
  const booking = data?.booking;
  const guest = data?.guest;
  const charges = data?.charges || [];
  const payments = data?.payments || [];
  const paymentIntents = data?.paymentIntents || [];
  const invoices = data?.invoices || [];
  const splitSummary = data?.splitSummary || [];
  const thresholdMinor = data?.approvalThresholdMinor ?? 10000;
  const currency = folio?.currency || 'USD';

  useEffect(() => {
    if (!open) {
      setSelectedChargeIds([]);
      return;
    }
    if (folio?.splitAccounts?.length) {
      setSplitsDraft(
        folio.splitAccounts.map((s) => ({
          splitId: s.splitId,
          payerName: s.payerName,
          payerType: s.payerType || 'Guest',
          sharePercent: s.sharePercent ?? 0,
          companyCode: s.companyCode || '',
        }))
      );
    } else if (guest) {
      setSplitsDraft([
        {
          splitId: 'PAYER-1',
          payerName: `${guest.firstName || ''} ${guest.lastName || ''}`.trim() || 'Primary Guest',
          payerType: 'Guest',
          sharePercent: 50,
          companyCode: '',
        },
        {
          splitId: 'PAYER-2',
          payerName: 'Company / Secondary Payer',
          payerType: 'Company',
          sharePercent: 50,
          companyCode: '',
        },
      ]);
    }
  }, [open, folio, guest]);

  const refreshAll = async () => {
    await refetch();
    queryClient.invalidateQueries({ queryKey: ['billing-folios'] });
    queryClient.invalidateQueries({ queryKey: ['billing-dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['billing-refunds'] });
    queryClient.invalidateQueries({ queryKey: ['billing-invoices'] });
    onUpdated?.();
  };

  const preauthIntent = paymentIntents.find(
    (pi) => (pi.isPreauth || pi.purpose === 'preauth') && pi.status === 'Succeeded'
  );
  const availablePreauthMinor = preauthIntent
    ? Math.max(0, preauthIntent.amountMinor - (folio?.preauthCapturedMinor || 0))
    : 0;

  const handleAddCharge = async (e) => {
    e.preventDefault();
    const unitMinor = Math.round((Number.parseFloat(chargeUnitDollars || '0') || 0) * 100);
    const discountMinor = Math.round((Number.parseFloat(chargeDiscountDollars || '0') || 0) * 100);
    if (!chargeDesc.trim() || !Number.isFinite(unitMinor) || unitMinor === 0) {
      toast.error('Enter a valid description and unit amount.');
      return;
    }
    setBusyAction(true);
    try {
      await billingApi.postCharge(folio._id, {
        category: chargeCat,
        description: chargeDesc.trim(),
        quantity: Number(chargeQty || 1),
        unitPriceMinor: unitMinor,
        discountMinor,
        applyBranchTaxes,
        splitId: chargeSplitId,
        overrideClosedDay,
        overrideReason: overrideReason.trim(),
      });
      toast.success('Charge posted to folio.');
      setShowAddCharge(false);
      setChargeDesc('');
      setChargeUnitDollars('');
      setChargeDiscountDollars('0');
      setOverrideClosedDay(false);
      setOverrideReason('');
      await refreshAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to post charge');
    } finally {
      setBusyAction(false);
    }
  };

  const handleVoidSubmit = async (e) => {
    e.preventDefault();
    if (!voidTarget) return;
    setBusyAction(true);
    try {
      await billingApi.voidCharge(folio._id, voidTarget._id, {
        reason: actionReason.trim(),
        overrideClosedDay,
        overrideReason: overrideReason.trim(),
      });
      toast.success('Charge voided and folio recalculated.');
      setVoidTarget(null);
      setActionReason('');
      await refreshAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to void charge');
    } finally {
      setBusyAction(false);
    }
  };

  const handleAdjustSubmit = async (e) => {
    e.preventDefault();
    if (!adjustTarget) return;
    const newTotalMinor = Math.round((Number.parseFloat(adjustDollars || '0') || 0) * 100);
    setBusyAction(true);
    try {
      await billingApi.adjustCharge(folio._id, adjustTarget._id, {
        newTotalMinor,
        reason: actionReason.trim(),
        overrideClosedDay,
        overrideReason: overrideReason.trim(),
      });
      toast.success('Charge adjusted with audit trail.');
      setAdjustTarget(null);
      setActionReason('');
      await refreshAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to adjust charge');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveSplits = async (e) => {
    e.preventDefault();
    setBusyAction(true);
    try {
      await billingApi.configureSplits(folio._id, {
        splitAccounts: splitsDraft.map((s) => ({
          splitId: s.splitId,
          payerName: s.payerName.trim(),
          payerType: s.payerType,
          sharePercent: Number(s.sharePercent || 0),
          companyCode: s.companyCode.trim(),
        })),
      });
      toast.success('Split billing payers updated.');
      setShowSplitModal(false);
      await refreshAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to configure split billing');
    } finally {
      setBusyAction(false);
    }
  };

  const handleTransferSubmit = async (e) => {
    e.preventDefault();
    if (!transferTargetFolioId || selectedChargeIds.length === 0) return;
    setBusyAction(true);
    try {
      await billingApi.transferCharges(folio._id, {
        targetFolioId: transferTargetFolioId,
        chargeIds: selectedChargeIds,
        reason: transferReason.trim(),
      });
      toast.success('Charges transferred to destination folio.');
      setShowTransferModal(false);
      setSelectedChargeIds([]);
      setTransferReason('');
      await refreshAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to transfer charges');
    } finally {
      setBusyAction(false);
    }
  };

  const handleCapturePreauth = async () => {
    if (!preauthIntent) return;
    setBusyAction(true);
    try {
      const res = await billingApi.capturePreauth(folio._id, {
        intentId: preauthIntent._id,
      });
      toast.success(
        `Captured ${formatMoney(res.payment?.amountMinor || 0, currency)} from security pre-authorisation.`
      );
      await refreshAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to capture pre-authorisation');
    } finally {
      setBusyAction(false);
    }
  };

  const handleMarkBankReceived = async (paymentId) => {
    setBusyAction(true);
    try {
      await billingApi.markBankTransferReceived(paymentId, {});
      toast.success('Bank transfer marked received and credited to folio.');
      await refreshAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to mark transfer received');
    } finally {
      setBusyAction(false);
    }
  };

  const handleRefundSubmit = async (e) => {
    e.preventDefault();
    if (!refundTarget) return;
    const amtMinor = Math.round((Number.parseFloat(refundDollars || '0') || 0) * 100);
    setBusyAction(true);
    try {
      const res = await billingApi.createRefund(folio._id, {
        paymentId: refundTarget._id,
        amountMinor: amtMinor,
        reason: actionReason.trim(),
        submitForApproval: submitRefundQueue,
      });
      toast.success(
        res.queuedForApproval
          ? `Refund ${res.refund?.refundNumber} queued for approval.`
          : 'Refund processed to folio.'
      );
      setRefundTarget(null);
      setActionReason('');
      await refreshAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to submit refund');
    } finally {
      setBusyAction(false);
    }
  };

  const handleFinaliseInvoice = async () => {
    setBusyAction(true);
    try {
      const res = await billingApi.finaliseInvoice(folio._id);
      toast.success(`Invoice ${res.invoice?.invoiceNumber} ready.`);
      await refreshAll();
      if (res.invoice?._id) onOpenInvoice?.(res.invoice._id);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to finalise invoice');
    } finally {
      setBusyAction(false);
    }
  };

  const handleProforma = async () => {
    if (!booking?._id) return;
    setBusyAction(true);
    try {
      const res = await billingApi.generateProforma(booking._id);
      toast.success(`Proforma ${res.invoice?.invoiceNumber} generated.`);
      await refreshAll();
      if (res.invoice?._id) onOpenInvoice?.(res.invoice._id);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to generate proforma');
    } finally {
      setBusyAction(false);
    }
  };

  const transferableTargets = otherFolios.filter(
    (f) => String(f._id) !== String(folio?._id) && f.status !== 'Closed'
  );

  return (
    <>
      <Drawer
        open={open}
        onClose={onClose}
        title={folio ? `Folio ${folio.folioNumber}` : 'Guest Folio'}
        subtitle={
          booking
            ? `${booking.reference} · ${guest?.firstName || ''} ${guest?.lastName || ''}`.trim()
            : 'Loading folio ledger…'
        }
        size="xl"
      >
        {isLoading ? (
          <div className="space-y-3 p-2">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-52 w-full" />
          </div>
        ) : isError || !folio ? (
          <ErrorState
            title="Unable to load folio"
            description="Could not fetch charges, payments, or invoices."
            onRetry={refetch}
          />
        ) : (
          <div className="space-y-5" data-testid="folio-detail-drawer">
            <div className="rounded-[var(--radius-card)] border border-line bg-white p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill status={folio.status} />
                  {folio.flaggedUnpaid && folio.balanceMinor > 0 && (
                    <Badge variant="danger">Flagged Unpaid</Badge>
                  )}
                  {folio.cityLedgerStatus && folio.cityLedgerStatus !== 'None' && (
                    <Badge variant="info">
                      City Ledger ({folio.companyCode}): {folio.cityLedgerStatus}
                    </Badge>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {can('billing.write') && (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        leftIcon={<Plus className="h-3.5 w-3.5" strokeWidth={1.5} />}
                        onClick={() => setShowAddCharge(true)}
                        data-testid="folio-add-charge-btn"
                      >
                        Add Charge
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        leftIcon={<CreditCard className="h-3.5 w-3.5" strokeWidth={1.5} />}
                        onClick={() => setShowPayDialog(true)}
                        data-testid="folio-pay-btn"
                      >
                        Collect Payment
                      </Button>
                    </>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 border-t border-line pt-3">
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-muted">Charges</span>
                  <p className="tabular-nums font-serif text-xl font-semibold text-ink">
                    {formatMoney(folio.chargesTotalMinor, currency)}
                  </p>
                </div>
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-muted">Payments</span>
                  <p className="tabular-nums font-serif text-xl font-semibold text-success">
                    {formatMoney(folio.paymentsTotalMinor, currency)}
                  </p>
                </div>
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-muted">Balance</span>
                  <p
                    data-testid="folio-drawer-balance"
                    className={`tabular-nums font-serif text-xl font-semibold ${
                      folio.balanceMinor > 0 ? 'text-danger' : 'text-success'
                    }`}
                  >
                    {formatMoney(folio.balanceMinor, currency)}
                  </p>
                </div>
              </div>

              {preauthIntent && availablePreauthMinor > 0 && can('billing.write') && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-gold/40 bg-sand/50 px-3 py-2 text-xs">
                  <span>
                    Pre-Authorised Card Hold ({preauthIntent.cardSummary?.brand} ••••{' '}
                    {preauthIntent.cardSummary?.last4}):{' '}
                    <strong className="tabular-nums">
                      {formatMoney(availablePreauthMinor, currency)}
                    </strong>{' '}
                    available
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    loading={busyAction}
                    onClick={handleCapturePreauth}
                    data-testid="folio-capture-preauth-btn"
                  >
                    Capture Hold
                  </Button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {can('billing.write') && (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    leftIcon={<Split className="h-3.5 w-3.5" strokeWidth={1.5} />}
                    onClick={() => setShowSplitModal(true)}
                    data-testid="folio-split-btn"
                  >
                    Split Billing ({folio.splitAccounts?.length || 0})
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={selectedChargeIds.length === 0 || transferableTargets.length === 0}
                    leftIcon={<ArrowRightLeft className="h-3.5 w-3.5" strokeWidth={1.5} />}
                    onClick={() => setShowTransferModal(true)}
                    data-testid="folio-transfer-btn"
                  >
                    Transfer Selected ({selectedChargeIds.length})
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    loading={busyAction}
                    leftIcon={<Receipt className="h-3.5 w-3.5" strokeWidth={1.5} />}
                    onClick={handleFinaliseInvoice}
                    data-testid="folio-finalise-invoice-btn"
                  >
                    Finalise Invoice
                  </Button>
                </>
              )}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                loading={busyAction}
                leftIcon={<FileText className="h-3.5 w-3.5" strokeWidth={1.5} />}
                onClick={handleProforma}
                data-testid="folio-proforma-btn"
              >
                Proforma Statement
              </Button>
            </div>

            {splitSummary.length > 0 && (
              <div className="rounded-[var(--radius-card)] border border-line bg-white p-4">
                <h4 className="mb-2 font-serif text-base font-medium text-ink">
                  Split Payer Breakdown
                </h4>
                <div className="space-y-2 text-xs">
                  {splitSummary.map((s) => (
                    <div
                      key={s.splitId}
                      className="flex items-center justify-between rounded border border-line/70 bg-ivory/60 px-3 py-2"
                    >
                      <div>
                        <span className="font-semibold text-ink">{s.payerName}</span>
                        <span className="ml-2 text-muted">
                          ({s.payerType} · {s.sharePercent}% unassigned share)
                        </span>
                      </div>
                      <div className="text-right tabular-nums">
                        <span className="text-slate">
                          Allocated {formatMoney(s.allocatedMinor, currency)}
                        </span>
                        <strong className="ml-3 text-ink">
                          Due {formatMoney(s.balanceMinor, currency)}
                        </strong>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-[var(--radius-card)] border border-line bg-white p-4">
              <div className="mb-3 flex items-center justify-between">
                <h4 className="font-serif text-lg font-medium text-ink">Charges Timeline</h4>
                <Badge variant="neutral">{charges.filter((c) => !c.voided).length} active</Badge>
              </div>
              <div className="space-y-2 text-xs">
                {charges.length === 0 ? (
                  <p className="text-muted">No charges posted on this folio yet.</p>
                ) : (
                  charges.map((ch) => {
                    const checked = selectedChargeIds.includes(ch._id);
                    return (
                      <div
                        key={ch._id}
                        data-testid={`folio-charge-row-${ch._id}`}
                        className={`flex flex-col justify-between gap-2 rounded border p-2.5 sm:flex-row sm:items-center ${
                          ch.voided
                            ? 'border-line/50 bg-sand/30 opacity-65'
                            : 'border-line bg-ivory/40'
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          {!ch.voided && transferableTargets.length > 0 && can('billing.write') && (
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                setSelectedChargeIds((prev) =>
                                  e.target.checked
                                    ? [...prev, ch._id]
                                    : prev.filter((id) => id !== ch._id)
                                );
                              }}
                              aria-label={`Select charge ${ch.description} for transfer`}
                              className="mt-0.5 h-3.5 w-3.5 accent-gold"
                            />
                          )}
                          <div>
                            <p
                              className={`font-medium text-ink ${
                                ch.voided ? 'line-through text-muted' : ''
                              }`}
                            >
                              {ch.description}
                            </p>
                            <p className="text-[11px] text-slate">
                              {formatDate(ch.serviceDate || ch.createdAt)} · {ch.category} · Qty{' '}
                              {ch.quantity}
                              {ch.payerName ? ` · Payer: ${ch.payerName}` : ''}
                              {ch.voided ? ` · VOIDED: ${ch.voidReason}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="tabular-nums font-semibold text-ink">
                            {formatMoney(ch.totalMinor, currency)}
                          </span>
                          {!ch.voided && can('billing.write') && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                title="Adjust charge"
                                onClick={() => {
                                  setAdjustTarget(ch);
                                  setAdjustDollars((ch.totalMinor / 100).toFixed(2));
                                  setActionReason('');
                                }}
                                data-testid={`adjust-charge-btn-${ch._id}`}
                                className="rounded p-1 text-slate hover:bg-sand hover:text-ink"
                              >
                                <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} />
                              </button>
                              <button
                                type="button"
                                title="Void charge"
                                onClick={() => {
                                  setVoidTarget(ch);
                                  setActionReason('');
                                }}
                                data-testid={`void-charge-btn-${ch._id}`}
                                className="rounded p-1 text-danger hover:bg-danger/10"
                              >
                                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="rounded-[var(--radius-card)] border border-line bg-white p-4">
              <h4 className="mb-3 font-serif text-lg font-medium text-ink">
                Payments, Receipts &amp; Refunds
              </h4>
              <div className="space-y-2 text-xs">
                {payments.length === 0 ? (
                  <p className="text-muted">No payments recorded yet.</p>
                ) : (
                  payments.map((pay) => {
                    const maxRefundable = Math.max(0, pay.amountMinor - (pay.refundedMinor || 0));
                    return (
                      <div
                        key={pay._id}
                        className="flex flex-col justify-between gap-2 rounded border border-line bg-ivory/40 p-2.5 sm:flex-row sm:items-center"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-ink">
                              {pay.isRefund ? `Refund (${pay.method})` : pay.method}
                            </span>
                            {pay.last4 && <span className="text-muted">•••• {pay.last4}</span>}
                            <StatusPill status={pay.status} />
                            {pay.receiptNumber && (
                              <span className="font-mono text-[11px] text-slate">
                                {pay.receiptNumber}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate">
                            Ref: {pay.referenceNumber || pay.providerRef} ·{' '}
                            {formatDate(pay.createdAt, 'MMM d, HH:mm')}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`tabular-nums font-semibold ${
                              pay.amountMinor < 0 ? 'text-danger' : 'text-success'
                            }`}
                          >
                            {formatMoney(pay.amountMinor, currency)}
                          </span>

                          {pay.method === 'BankTransfer' &&
                            pay.bankTransferStatus === 'PendingReceipt' &&
                            can('billing.refund') && (
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                loading={busyAction}
                                leftIcon={<CheckCircle2 className="h-3 w-3" strokeWidth={1.5} />}
                                onClick={() => handleMarkBankReceived(pay._id)}
                                data-testid={`mark-transfer-received-${pay._id}`}
                              >
                                Mark Received
                              </Button>
                            )}

                          {!pay.isRefund &&
                            maxRefundable > 0 &&
                            ['Succeeded', 'Partially Refunded'].includes(pay.status) &&
                            can('billing.write') && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                leftIcon={<RotateCcw className="h-3 w-3" strokeWidth={1.5} />}
                                onClick={() => {
                                  setRefundTarget(pay);
                                  setRefundDollars((maxRefundable / 100).toFixed(2));
                                  setActionReason('');
                                  setSubmitRefundQueue(
                                    !can('billing.refund') ||
                                      (maxRefundable > thresholdMinor && !can('billing.override'))
                                  );
                                }}
                                data-testid={`refund-payment-btn-${pay._id}`}
                              >
                                Refund
                              </Button>
                            )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {invoices.length > 0 && (
              <div className="rounded-[var(--radius-card)] border border-line bg-white p-4">
                <h4 className="mb-2 font-serif text-lg font-medium text-ink">Issued Invoices</h4>
                <div className="space-y-2 text-xs">
                  {invoices.map((inv) => (
                    <div
                      key={inv._id}
                      className="flex items-center justify-between rounded border border-line bg-ivory/50 px-3 py-2"
                    >
                      <div>
                        <span className="font-semibold text-ink">{inv.invoiceNumber}</span>
                        <span className="ml-2 text-muted">
                          ({inv.type} · {inv.status})
                        </span>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => onOpenInvoice?.(inv._id)}
                        data-testid={`open-invoice-btn-${inv.invoiceNumber}`}
                      >
                        View Statement
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Drawer>

      <FolioPaymentDialog
        open={showPayDialog}
        folio={folio}
        guest={guest}
        splitAccounts={folio?.splitAccounts || []}
        onClose={() => setShowPayDialog(false)}
        onCompleted={refreshAll}
      />

      <Modal
        open={showAddCharge}
        onClose={() => setShowAddCharge(false)}
        title="Post Folio Charge"
        subtitle={`Threshold for manager discount approval: ${formatMoney(thresholdMinor, currency)}`}
        size="md"
      >
        <form onSubmit={handleAddCharge} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Category"
              value={chargeCat}
              onChange={(e) => setChargeCat(e.target.value)}
              options={CATEGORY_OPTIONS}
              data-testid="add-charge-category"
            />
            <Input
              label="Quantity"
              type="number"
              min="1"
              value={chargeQty}
              onChange={(e) => setChargeQty(e.target.value)}
            />
          </div>
          <Input
            label="Description"
            required
            placeholder="e.g. Dining Room Wine Pairing or Valet Transfer"
            value={chargeDesc}
            onChange={(e) => setChargeDesc(e.target.value)}
            data-testid="add-charge-desc"
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label={`Unit Amount (${currency})`}
              type="number"
              step="0.01"
              required
              value={chargeUnitDollars}
              onChange={(e) => setChargeUnitDollars(e.target.value)}
              data-testid="add-charge-unit-price"
            />
            <Input
              label={`Discount (${currency})`}
              type="number"
              min="0"
              step="0.01"
              value={chargeDiscountDollars}
              onChange={(e) => setChargeDiscountDollars(e.target.value)}
            />
          </div>
          {folio?.splitAccounts?.length > 0 && (
            <Select
              label="Assign Directly to Split Payer (optional)"
              value={chargeSplitId}
              onChange={(e) => setChargeSplitId(e.target.value)}
              options={[
                { value: '', label: 'Shared / Unassigned' },
                ...folio.splitAccounts.map((s) => ({ value: s.splitId, label: s.payerName })),
              ]}
            />
          )}
          <Checkbox
            label="Apply branch tax rules & service charges automatically"
            checked={applyBranchTaxes}
            onChange={(e) => setApplyBranchTaxes(e.target.checked)}
          />
          {can('billing.override') && (
            <div className="space-y-2 rounded border border-line bg-sand/40 p-2.5">
              <Checkbox
                label="Manager closed-day override (if business day already closed)"
                checked={overrideClosedDay}
                onChange={(e) => setOverrideClosedDay(e.target.checked)}
              />
              {overrideClosedDay && (
                <Input
                  label="Closed-Day Override Reason"
                  required
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                />
              )}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setShowAddCharge(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={busyAction} data-testid="add-charge-submit-btn">
              Post Charge
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(voidTarget)}
        onClose={() => setVoidTarget(null)}
        title="Void Folio Charge"
        subtitle={
          voidTarget
            ? `${voidTarget.description} (${formatMoney(voidTarget.totalMinor, currency)})`
            : undefined
        }
        size="sm"
      >
        <form onSubmit={handleVoidSubmit} className="space-y-3">
          {voidTarget && Math.abs(voidTarget.totalMinor) > thresholdMinor && (
            <div className="flex items-start gap-2 rounded border border-warning/40 bg-warning/10 p-2.5 text-xs text-ink">
              <ShieldAlert className="mt-0.5 h-4 w-4 text-warning" strokeWidth={1.5} />
              <span>
                Exceeds {formatMoney(thresholdMinor, currency)} threshold — requires{' '}
                <code>billing.override</code> manager approval.
              </span>
            </div>
          )}
          <Textarea
            label="Mandatory Void Reason"
            required
            value={actionReason}
            onChange={(e) => setActionReason(e.target.value)}
            data-testid="void-reason-input"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setVoidTarget(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="danger"
              loading={busyAction}
              data-testid="void-submit-btn"
            >
              Confirm Void
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(adjustTarget)}
        onClose={() => setAdjustTarget(null)}
        title="Adjust Folio Charge"
        subtitle={adjustTarget?.description}
        size="sm"
      >
        <form onSubmit={handleAdjustSubmit} className="space-y-3">
          <Input
            label={`New Total (${currency})`}
            type="number"
            step="0.01"
            required
            value={adjustDollars}
            onChange={(e) => setAdjustDollars(e.target.value)}
            data-testid="adjust-amount-input"
          />
          <Textarea
            label="Mandatory Adjustment Reason"
            required
            value={actionReason}
            onChange={(e) => setActionReason(e.target.value)}
            data-testid="adjust-reason-input"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAdjustTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={busyAction} data-testid="adjust-submit-btn">
              Apply Adjustment
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={showSplitModal}
        onClose={() => setShowSplitModal(false)}
        title="Split Billing Configuration"
        subtitle="Distribute unassigned folio balance across multiple payers"
        size="lg"
      >
        <form onSubmit={handleSaveSplits} className="space-y-3">
          {splitsDraft.map((s, idx) => (
            <div
              key={s.splitId}
              className="grid grid-cols-1 gap-2 rounded border border-line bg-ivory/50 p-3 sm:grid-cols-4"
            >
              <Input
                label="Payer Name"
                required
                value={s.payerName}
                onChange={(e) =>
                  setSplitsDraft((prev) =>
                    prev.map((row, i) => (i === idx ? { ...row, payerName: e.target.value } : row))
                  )
                }
                data-testid={`split-payer-name-${idx}`}
              />
              <Select
                label="Type"
                value={s.payerType}
                onChange={(e) =>
                  setSplitsDraft((prev) =>
                    prev.map((row, i) => (i === idx ? { ...row, payerType: e.target.value } : row))
                  )
                }
                options={[
                  { value: 'Guest', label: 'Guest' },
                  { value: 'Company', label: 'Company' },
                  { value: 'Other', label: 'Other' },
                ]}
              />
              <Input
                label="Share %"
                type="number"
                min="0"
                max="100"
                value={s.sharePercent}
                onChange={(e) =>
                  setSplitsDraft((prev) =>
                    prev.map((row, i) =>
                      i === idx ? { ...row, sharePercent: e.target.value } : row
                    )
                  )
                }
                data-testid={`split-share-pct-${idx}`}
              />
              <Input
                label="Corp Code (opt.)"
                value={s.companyCode}
                onChange={(e) =>
                  setSplitsDraft((prev) =>
                    prev.map((row, i) =>
                      i === idx ? { ...row, companyCode: e.target.value.toUpperCase() } : row
                    )
                  )
                }
              />
            </div>
          ))}
          <div className="flex justify-between pt-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() =>
                setSplitsDraft((prev) => [
                  ...prev,
                  {
                    splitId: `PAYER-${prev.length + 1}`,
                    payerName: '',
                    payerType: 'Guest',
                    sharePercent: 0,
                    companyCode: '',
                  },
                ])
              }
            >
              + Add Payer
            </Button>
            <div className="flex gap-2">
              <Button type="button" variant="secondary" onClick={() => setShowSplitModal(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={busyAction} data-testid="split-save-btn">
                Save Split Plan
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      <Modal
        open={showTransferModal}
        onClose={() => setShowTransferModal(false)}
        title="Transfer Selected Charges"
        subtitle={`Moving ${selectedChargeIds.length} charge(s) to another active room folio`}
        size="sm"
      >
        <form onSubmit={handleTransferSubmit} className="space-y-3">
          <Select
            label="Destination Folio"
            required
            value={transferTargetFolioId}
            onChange={(e) => setTransferTargetFolioId(e.target.value)}
            placeholder="Choose destination folio"
            options={transferableTargets.map((f) => ({
              value: f._id,
              label: `${f.folioNumber} — ${f.booking?.reference || ''} (${f.guest?.lastName || ''})`,
            }))}
            data-testid="transfer-target-select"
          />
          <Textarea
            label="Transfer Reason"
            required
            value={transferReason}
            onChange={(e) => setTransferReason(e.target.value)}
            data-testid="transfer-reason-input"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setShowTransferModal(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={busyAction} data-testid="transfer-submit-btn">
              Confirm Transfer
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(refundTarget)}
        onClose={() => setRefundTarget(null)}
        title="Refund Folio Payment"
        subtitle={
          refundTarget
            ? `${refundTarget.method} (${refundTarget.providerRef}) · Paid ${formatMoney(refundTarget.amountMinor, currency)}`
            : undefined
        }
        size="sm"
      >
        <form onSubmit={handleRefundSubmit} className="space-y-3">
          <Input
            label={`Refund Amount (${currency})`}
            type="number"
            step="0.01"
            min="0.01"
            required
            value={refundDollars}
            onChange={(e) => setRefundDollars(e.target.value)}
            data-testid="refund-amount-input"
          />
          <Textarea
            label="Audit Reason"
            required
            placeholder="Reason for refund request or reversal…"
            value={actionReason}
            onChange={(e) => setActionReason(e.target.value)}
            data-testid="refund-reason-input"
          />
          {can('billing.refund') && (
            <Checkbox
              label="Queue in refund approval workflow instead of processing now"
              checked={submitRefundQueue}
              onChange={(e) => setSubmitRefundQueue(e.target.checked)}
            />
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRefundTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={busyAction} data-testid="refund-submit-btn">
              {submitRefundQueue || !can('billing.refund')
                ? 'Submit Refund Request'
                : 'Process Refund'}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
