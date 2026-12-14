import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  FileText,
  LogOut,
  Plus,
  Receipt,
} from 'lucide-react';
import {
  Badge,
  Button,
  Checkbox,
  DummyCardPayment,
  ErrorState,
  Input,
  Modal,
  Select,
  Skeleton,
  Switch,
  toast,
} from '../../../shared/components/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { formatMoney } from '../../../shared/utils/format.js';
import { frontDeskApi } from '../api/frontDeskApi.js';

export function CheckOutModal({ open, bookingId, onClose, onCheckedOut }) {
  const queryClient = useQueryClient();
  const { can } = usePermission();

  const [chargeCategory, setChargeCategory] = useState('Minibar');
  const [chargeDesc, setChargeDesc] = useState('');
  const [chargeDollars, setChargeDollars] = useState('');
  const [postingCharge, setPostingCharge] = useState(false);

  const [payMethod, setPayMethod] = useState('Card');
  const [payDollars, setPayDollars] = useState('');
  const [recordingPay, setRecordingPay] = useState(false);

  const [keysReturnedCount, setKeysReturnedCount] = useState(2);
  const [keysReturnNotes, setKeysReturnNotes] = useState('');
  const [applyLateFee, setApplyLateFee] = useState(false);
  const [waiveLateFee, setWaiveLateFee] = useState(false);
  const [lateWaiveReason, setLateWaiveReason] = useState('');
  const [overrideBalance, setOverrideBalance] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [sendFeedbackRequest, setSendFeedbackRequest] = useState(true);
  const [showInvoicePreview, setShowInvoicePreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const {
    data: folioData,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['front-desk-folio', bookingId],
    queryFn: () => frontDeskApi.getFolio(bookingId),
    enabled: Boolean(open && bookingId),
  });

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    setChargeDesc('');
    setChargeDollars('');
    setOverrideBalance(false);
    setOverrideReason('');
    setWaiveLateFee(false);
    setLateWaiveReason('');
    setSendFeedbackRequest(true);
    setShowInvoicePreview(false);
  }, [open, bookingId]);

  useEffect(() => {
    if (!folioData) return;
    const bal = Math.max(0, folioData.folio?.balanceMinor || 0);
    setPayDollars((bal / 100).toFixed(2));
    setKeysReturnedCount(folioData.booking?.checkInDetails?.keysIssuedCount || 2);
    if (
      folioData.lateCheckoutInfo?.isPastCheckOutTime &&
      folioData.lateCheckoutInfo?.request?.status !== 'Approved'
    ) {
      setApplyLateFee(true);
    } else {
      setApplyLateFee(false);
    }
  }, [folioData]);

  const booking = folioData?.booking;
  const folio = folioData?.folio;
  const charges = folioData?.charges || [];
  const payments = folioData?.payments || [];
  const currency = folio?.currency || booking?.priceSnapshot?.currency || 'USD';
  const balanceMinor = folio?.balanceMinor || 0;

  const refreshFolio = async () => {
    await refetch();
    queryClient.invalidateQueries({ queryKey: ['front-desk-dashboard'] });
  };

  const handleAddCharge = async () => {
    setErrorMsg('');
    const amt = Number.parseFloat(chargeDollars);
    if (!chargeDesc.trim() || !Number.isFinite(amt)) {
      setErrorMsg('Provide both charge description and valid amount.');
      return;
    }
    setPostingCharge(true);
    try {
      await frontDeskApi.postCharge(bookingId, {
        category: chargeCategory,
        description: chargeDesc.trim(),
        quantity: 1,
        unitPriceMinor: Math.round(amt * 100),
      });
      setChargeDesc('');
      setChargeDollars('');
      toast.success('Charge posted to folio.');
      await refreshFolio();
    } catch (err) {
      setErrorMsg(err?.response?.data?.message || 'Unable to post charge.');
    } finally {
      setPostingCharge(false);
    }
  };

  const handleRecordStaffPayment = async () => {
    setErrorMsg('');
    const amt = Number.parseFloat(payDollars);
    if (!Number.isFinite(amt) || amt <= 0) {
      setErrorMsg('Enter a valid positive payment amount.');
      return;
    }
    setRecordingPay(true);
    try {
      await frontDeskApi.recordPayment(bookingId, {
        amountMinor: Math.round(amt * 100),
        method: payMethod,
        notes: `${payMethod} settlement at check-out`,
      });
      toast.success(`${payMethod} payment recorded.`);
      await refreshFolio();
    } catch (err) {
      setErrorMsg(err?.response?.data?.message || 'Unable to record payment.');
    } finally {
      setRecordingPay(false);
    }
  };

  const handleCheckOut = async () => {
    setErrorMsg('');
    setSubmitting(true);
    try {
      const res = await frontDeskApi.checkOut(bookingId, {
        keysReturnedCount: Number(keysReturnedCount || 0),
        keysReturnNotes: keysReturnNotes.trim(),
        applyLateCheckoutFee: applyLateFee,
        waiveLateCheckoutFee: waiveLateFee,
        lateFeeWaiveReason: lateWaiveReason.trim(),
        overrideBalance,
        overrideReason: overrideReason.trim(),
        sendFeedbackRequest,
      });
      toast.success(`Checked out ${booking.reference}. Room status set to Dirty for housekeeping.`);
      onCheckedOut?.(res);
      onClose?.();
    } catch (err) {
      setErrorMsg(err?.response?.data?.message || 'Unable to complete check-out.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Guest Check-Out & Folio Settlement"
      subtitle={
        booking && folio
          ? `${booking.reference} · Folio ${folio.folioNumber}`
          : 'Loading guest folio…'
      }
      size="xl"
    >
      {isLoading ? (
        <div className="space-y-3 py-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-44 w-full" />
        </div>
      ) : isError || !folioData ? (
        <ErrorState
          title="Unable to load folio"
          description="Could not fetch folio charges or payments."
          onRetry={refetch}
        />
      ) : (
        <div className="space-y-5" data-testid="checkout-modal">
          {errorMsg && (
            <div
              role="alert"
              data-testid="checkout-error-banner"
              className="rounded-[var(--radius-control)] border border-danger/40 bg-danger/10 p-3 text-sm text-danger"
            >
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 rounded-[var(--radius-card)] border border-line bg-white p-4 sm:grid-cols-3">
            <div>
              <span className="text-xs uppercase tracking-wider text-muted">Total Charges</span>
              <p className="tabular-nums font-serif text-2xl font-semibold text-ink">
                {formatMoney(folio.chargesTotalMinor, currency)}
              </p>
            </div>
            <div>
              <span className="text-xs uppercase tracking-wider text-muted">Payments Received</span>
              <p className="tabular-nums font-serif text-2xl font-semibold text-success">
                {formatMoney(folio.paymentsTotalMinor, currency)}
              </p>
            </div>
            <div>
              <span className="text-xs uppercase tracking-wider text-muted">Balance Due</span>
              <p
                data-testid="checkout-folio-balance"
                className={`tabular-nums font-serif text-2xl font-semibold ${
                  balanceMinor > 0 ? 'text-danger' : 'text-success'
                }`}
              >
                {formatMoney(balanceMinor, currency)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-3 rounded-[var(--radius-card)] border border-line bg-white p-4">
              <div className="flex items-center justify-between">
                <h4 className="font-serif text-lg font-medium text-ink">Folio Charges</h4>
                <Badge variant="neutral">{charges.length} items</Badge>
              </div>
              <div className="max-h-48 space-y-1.5 overflow-y-auto text-xs">
                {charges.map((c) => (
                  <div
                    key={c._id}
                    className="flex items-center justify-between border-b border-line/60 pb-1.5"
                  >
                    <div>
                      <span className="font-medium text-ink">{c.description}</span>
                      <span className="ml-1.5 text-muted">({c.category})</span>
                    </div>
                    <span className="tabular-nums font-semibold text-ink">
                      {formatMoney(c.totalMinor, currency)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="border-t border-line pt-3">
                <p className="mb-2 text-xs font-semibold text-ink">Add Last-Minute Charge</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <Select
                    value={chargeCategory}
                    onChange={(e) => setChargeCategory(e.target.value)}
                    options={[
                      { value: 'Minibar', label: 'Minibar' },
                      { value: 'RoomService', label: 'Room Service' },
                      { value: 'Spa', label: 'Spa' },
                      { value: 'Penalty', label: 'Damage / Penalty' },
                      { value: 'Adjustment', label: 'Adjustment' },
                    ]}
                  />
                  <Input
                    placeholder="Item description"
                    value={chargeDesc}
                    onChange={(e) => setChargeDesc(e.target.value)}
                    data-testid="checkout-charge-desc"
                  />
                  <div className="flex gap-1.5">
                    <Input
                      type="number"
                      step="0.01"
                      placeholder="Amount"
                      value={chargeDollars}
                      onChange={(e) => setChargeDollars(e.target.value)}
                      data-testid="checkout-charge-amount"
                    />
                    <Button
                      type="button"
                      size="sm"
                      loading={postingCharge}
                      onClick={handleAddCharge}
                      data-testid="checkout-add-charge-btn"
                    >
                      <Plus className="h-4 w-4" strokeWidth={1.5} />
                    </Button>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-3 rounded-[var(--radius-card)] border border-line bg-white p-4">
              <div className="flex items-center justify-between">
                <h4 className="font-serif text-lg font-medium text-ink">
                  Settlement &amp; Invoice
                </h4>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    leftIcon={<Receipt className="h-3.5 w-3.5" strokeWidth={1.5} />}
                    onClick={() => setShowInvoicePreview((v) => !v)}
                    data-testid="checkout-invoice-link"
                  >
                    Folio Statement
                  </Button>
                  {can('billing.read') && (
                    <Link
                      to={`/console/finance?folio=${folio.folioNumber}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-gold underline"
                    >
                      <FileText className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Finance
                    </Link>
                  )}
                </div>
              </div>

              {payments.length > 0 && (
                <div className="max-h-28 space-y-1 overflow-y-auto text-xs">
                  {payments.map((p) => (
                    <div key={p._id} className="flex justify-between text-slate">
                      <span>
                        {p.method} {p.last4 ? `•••• ${p.last4}` : ''} ({p.providerRef})
                      </span>
                      <span className="tabular-nums font-medium text-success">
                        −{formatMoney(p.amountMinor, currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {balanceMinor > 0 ? (
                <div className="space-y-3 border-t border-line pt-3">
                  <div className="flex flex-wrap gap-1.5">
                    {['Card', 'Cash', 'BankTransfer', 'CorporateAccount'].map((m) => (
                      <button
                        key={m}
                        type="button"
                        data-testid={`checkout-pay-method-${m}`}
                        onClick={() => setPayMethod(m)}
                        className={`rounded-[var(--radius-control)] border px-2.5 py-1.5 text-xs font-semibold ${
                          payMethod === m
                            ? 'border-gold bg-navy text-ivory'
                            : 'border-line bg-ivory text-ink'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>

                  {payMethod === 'Card' ? (
                    <DummyCardPayment
                      key={`${bookingId}-${balanceMinor}`}
                      bookingId={bookingId}
                      mode="folio"
                      amountMinor={balanceMinor}
                      currency={currency}
                      defaultName={`${booking.guest?.firstName || ''} ${booking.guest?.lastName || ''}`.trim()}
                      defaultEmail={
                        booking.contact?.email || booking.guest?.email || 'guest@luxurystay.example'
                      }
                      submitLabel={`Settle ${formatMoney(balanceMinor, currency)}`}
                      onCreateIntent={({ bookingId: bId, idempotencyKey }) =>
                        frontDeskApi.createBookingPaymentIntent(bId, {
                          purpose: 'folio',
                          idempotencyKey,
                        })
                      }
                      onConfirmIntent={(intentId, payload) =>
                        frontDeskApi.confirmPaymentIntent(intentId, payload)
                      }
                      onSuccess={async () => {
                        toast.success('Card balance settled.');
                        await refreshFolio();
                      }}
                    />
                  ) : (
                    <div className="flex items-end gap-2">
                      <Input
                        label={`${payMethod} Amount (${currency})`}
                        type="number"
                        step="0.01"
                        value={payDollars}
                        onChange={(e) => setPayDollars(e.target.value)}
                        data-testid="checkout-staff-pay-amount"
                      />
                      <Button
                        type="button"
                        loading={recordingPay}
                        leftIcon={<CreditCard className="h-4 w-4" strokeWidth={1.5} />}
                        onClick={handleRecordStaffPayment}
                        data-testid="checkout-record-payment-btn"
                      >
                        Record
                      </Button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-[var(--radius-control)] border border-success/40 bg-success/10 p-3 text-sm text-ink">
                  <CheckCircle2 className="h-4 w-4 text-success" strokeWidth={1.5} />
                  <span>Folio balance is fully settled.</span>
                </div>
              )}
            </div>
          </div>

          {showInvoicePreview && (
            <div className="rounded-[var(--radius-card)] border border-gold/40 bg-white p-4 text-xs">
              <p className="font-serif text-base font-medium text-ink">
                Provisional Folio Statement — {folio.folioNumber}
              </p>
              <p className="mt-0.5 text-muted">
                Official finalised tax invoices &amp; PDF billing dispatches are managed in Finance
                &amp; Billing.
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <span>Booking: {booking.reference}</span>
                <span>Charges: {formatMoney(folio.chargesTotalMinor, currency)}</span>
                <span>Paid: {formatMoney(folio.paymentsTotalMinor, currency)}</span>
                <span>Balance: {formatMoney(balanceMinor, currency)}</span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 rounded-[var(--radius-card)] border border-line bg-white p-4 sm:grid-cols-2">
            <div className="space-y-3">
              <Input
                label="Keys Returned Count"
                type="number"
                min="0"
                max="20"
                value={keysReturnedCount}
                onChange={(e) => setKeysReturnedCount(e.target.value)}
                data-testid="checkout-keys-returned"
              />
              <Input
                label="Key Return Notes (optional)"
                placeholder="e.g. All 2 keycards returned intact"
                value={keysReturnNotes}
                onChange={(e) => setKeysReturnNotes(e.target.value)}
              />
            </div>

            <div className="space-y-3">
              {folioData.lateCheckoutInfo?.isPastCheckOutTime && (
                <div className="rounded border border-warning/40 bg-warning/10 p-2.5 text-xs">
                  <Checkbox
                    label={`Apply late check-out fee (${formatMoney(folioData.lateCheckoutInfo.configuredLateFeeMinor, currency)})`}
                    checked={applyLateFee && !waiveLateFee}
                    onChange={(e) => setApplyLateFee(e.target.checked)}
                  />
                  {applyLateFee && can('billing.override') && (
                    <div className="mt-2 space-y-1.5">
                      <Checkbox
                        label="Waive late check-out fee (manager override)"
                        checked={waiveLateFee}
                        onChange={(e) => setWaiveLateFee(e.target.checked)}
                      />
                      {waiveLateFee && (
                        <Input
                          placeholder="Waiver reason"
                          value={lateWaiveReason}
                          onChange={(e) => setLateWaiveReason(e.target.value)}
                        />
                      )}
                    </div>
                  )}
                </div>
              )}

              <div data-testid="checkout-feedback-toggle">
                <Switch
                  label="Send post-stay feedback request email after check-out"
                  checked={sendFeedbackRequest}
                  onChange={setSendFeedbackRequest}
                />
              </div>
            </div>
          </div>

          {balanceMinor > 0 && (
            <div className="space-y-2.5 rounded-[var(--radius-card)] border border-danger/40 bg-danger/10 p-4 text-sm">
              <div className="flex items-start gap-2 text-danger">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
                <div>
                  <p className="font-semibold">
                    Unpaid Balance ({formatMoney(balanceMinor, currency)})
                  </p>
                  <p className="text-xs">
                    Check-out is blocked until settled, unless overridden by a manager with an
                    audited reason.
                  </p>
                </div>
              </div>
              {can('billing.override') && (
                <div className="space-y-2 border-t border-danger/30 pt-2.5">
                  <Checkbox
                    label="Manager override: permit check-out with unpaid balance"
                    checked={overrideBalance}
                    onChange={(e) => setOverrideBalance(e.target.checked)}
                    data-testid="checkout-override-checkbox"
                  />
                  {overrideBalance && (
                    <Input
                      required
                      placeholder="Required audited override reason (e.g. Corporate direct bill guarantee)"
                      value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                      data-testid="checkout-override-reason"
                    />
                  )}
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="button"
              loading={submitting}
              leftIcon={<LogOut className="h-4 w-4" strokeWidth={1.5} />}
              onClick={handleCheckOut}
              data-testid="checkout-complete-btn"
            >
              Complete Check-Out
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
