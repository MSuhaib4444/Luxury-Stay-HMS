import { useEffect, useState } from 'react';
import { Banknote, Building2, CreditCard, Landmark } from 'lucide-react';
import {
  Button,
  Checkbox,
  DummyCardPayment,
  Input,
  Modal,
  Select,
  toast,
} from '../../../shared/components/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { formatMoney } from '../../../shared/utils/format.js';
import { billingApi } from '../api/billingApi.js';

const METHODS = [
  { id: 'Card', label: 'Card Terminal', icon: CreditCard },
  { id: 'Cash', label: 'Cash', icon: Banknote },
  { id: 'BankTransfer', label: 'Bank Transfer', icon: Landmark },
  { id: 'CorporateAccount', label: 'Corporate Account', icon: Building2 },
];

export function FolioPaymentDialog({
  open,
  folio,
  guest,
  splitAccounts = [],
  onClose,
  onCompleted,
}) {
  const { can } = usePermission();
  const [method, setMethod] = useState('Card');
  const [amountDollars, setAmountDollars] = useState('0.00');
  const [splitId, setSplitId] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [companyCode, setCompanyCode] = useState('');
  const [notes, setNotes] = useState('');
  const [markReceivedImmediately, setMarkReceivedImmediately] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const currency = folio?.currency || 'USD';
  const maxBalanceMinor = Math.max(0, folio?.balanceMinor || 0);

  useEffect(() => {
    if (!open || !folio) return;
    setMethod('Card');
    setAmountDollars((Math.max(0, folio.balanceMinor || 0) / 100).toFixed(2));
    setSplitId('');
    setReferenceNumber('');
    setCompanyCode(folio.companyCode || '');
    setNotes('');
    setMarkReceivedImmediately(false);
    setErrorMsg('');
  }, [open, folio]);

  const parsedMinor = Math.round((Number.parseFloat(amountDollars || '0') || 0) * 100);
  const cardChargeMinor =
    parsedMinor >= 1 && (maxBalanceMinor === 0 || parsedMinor <= maxBalanceMinor)
      ? parsedMinor
      : maxBalanceMinor;

  const handleStaffSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (!Number.isFinite(parsedMinor) || parsedMinor < 1) {
      setErrorMsg('Enter a valid payment amount greater than zero.');
      return;
    }
    if (method === 'BankTransfer' && !referenceNumber.trim()) {
      setErrorMsg('Bank transfer requires a bank reference number.');
      return;
    }
    if (method === 'CorporateAccount' && !companyCode.trim()) {
      setErrorMsg('Corporate account payment requires an active company code.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await billingApi.recordPayment(folio._id, {
        amountMinor: parsedMinor,
        method,
        referenceNumber: referenceNumber.trim(),
        companyCode: companyCode.trim().toUpperCase(),
        markReceivedImmediately: method === 'BankTransfer' ? markReceivedImmediately : false,
        splitId,
        notes: notes.trim(),
      });
      toast.success(
        method === 'BankTransfer' && !markReceivedImmediately
          ? 'Bank transfer recorded (awaiting Accountant receipt verification).'
          : `${method} payment recorded (${res.payment?.receiptNumber || res.payment?.providerRef || ''}).`
      );
      onCompleted?.(res);
      onClose?.();
    } catch (err) {
      setErrorMsg(err?.response?.data?.message || 'Unable to record payment.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!folio) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record Folio Payment"
      subtitle={`Folio ${folio.folioNumber} · Balance Due ${formatMoney(folio.balanceMinor, currency)}`}
      size="lg"
    >
      <div className="space-y-4" data-testid="folio-payment-dialog">
        {errorMsg && (
          <div
            role="alert"
            data-testid="folio-pay-error"
            className="rounded-[var(--radius-control)] border border-danger/40 bg-danger/10 p-3 text-sm text-danger"
          >
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {METHODS.map((m) => {
            const Icon = m.icon;
            const active = method === m.id;
            return (
              <button
                key={m.id}
                type="button"
                data-testid={`pay-tab-${m.id}`}
                onClick={() => {
                  setMethod(m.id);
                  setErrorMsg('');
                }}
                className={`flex items-center justify-center gap-1.5 rounded-[var(--radius-control)] border px-3 py-2.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-gold bg-navy text-ivory'
                    : 'border-line bg-white text-ink hover:border-gold'
                }`}
              >
                <Icon className="h-3.5 w-3.5" strokeWidth={1.5} />
                {m.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label={`Amount to Apply (${currency}) — Partial Supported`}
            type="number"
            min="0.01"
            step="0.01"
            value={amountDollars}
            onChange={(e) => setAmountDollars(e.target.value)}
            data-testid="pay-amount-input"
          />
          {splitAccounts.length > 0 && (
            <Select
              label="Allocate to Split Payer (optional)"
              value={splitId}
              onChange={(e) => setSplitId(e.target.value)}
              options={[
                { value: '', label: 'General Folio (Unassigned)' },
                ...splitAccounts.map((s) => ({
                  value: s.splitId,
                  label: `${s.payerName} (${s.payerType})`,
                })),
              ]}
            />
          )}
        </div>

        {method === 'Card' ? (
          cardChargeMinor > 0 ? (
            <DummyCardPayment
              key={`${folio._id}-${cardChargeMinor}`}
              bookingId={String(folio.booking?._id || folio.booking)}
              mode="folio"
              amountMinor={cardChargeMinor}
              currency={currency}
              defaultName={`${guest?.firstName || ''} ${guest?.lastName || ''}`.trim() || 'Guest'}
              defaultEmail={guest?.email || 'guest@luxurystay.example'}
              submitLabel={`Charge ${formatMoney(cardChargeMinor, currency)}`}
              onCreateIntent={({ idempotencyKey }) =>
                billingApi.createFolioCardIntent(folio._id, {
                  amountMinor: cardChargeMinor,
                  splitId,
                  idempotencyKey,
                })
              }
              onConfirmIntent={(intentId, payload) =>
                billingApi.confirmPaymentIntent(intentId, payload)
              }
              onSuccess={(res) => {
                toast.success('Card payment posted to folio.');
                onCompleted?.(res);
                onClose?.();
              }}
            />
          ) : (
            <div className="rounded-[var(--radius-control)] border border-line bg-sand/50 p-4 text-sm text-slate">
              Folio has no positive balance remaining for card settlement.
            </div>
          )
        ) : (
          <form onSubmit={handleStaffSubmit} className="space-y-3">
            {method === 'BankTransfer' && (
              <>
                <Input
                  label="Bank Wire Reference Number"
                  required
                  placeholder="e.g. WIRE-2026-88421"
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  data-testid="pay-bank-ref-input"
                />
                {can('billing.refund') && (
                  <Checkbox
                    label="Mark transfer as received & verified immediately"
                    checked={markReceivedImmediately}
                    onChange={(e) => setMarkReceivedImmediately(e.target.checked)}
                    data-testid="pay-bank-immediate-checkbox"
                  />
                )}
              </>
            )}

            {method === 'CorporateAccount' && (
              <Input
                label="Corporate Account Code"
                required
                placeholder="e.g. ACME-CORP"
                value={companyCode}
                onChange={(e) => setCompanyCode(e.target.value.toUpperCase())}
                data-testid="pay-company-code-input"
              />
            )}

            <Input
              label="Receipt Notes (optional)"
              placeholder="Desk shift / payer reference note"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              data-testid="pay-notes-input"
            />

            <div className="flex justify-end gap-2 border-t border-line pt-3">
              <Button type="button" variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" loading={submitting} data-testid="pay-submit-btn">
                Record {method} Payment
              </Button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}
