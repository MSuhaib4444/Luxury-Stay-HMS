import { useEffect, useState } from 'react';
import { Button, Input, Modal, Textarea, toast } from '../../../shared/components/index.js';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { formatMoney } from '../../../shared/utils/format.js';
import { frontDeskApi } from '../api/frontDeskApi.js';

function shiftDateIso(iso, days) {
  const dt = new Date(`${String(iso).slice(0, 10)}T00:00:00.000Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function ExtendStayDialog({ open, booking, onClose, onCompleted }) {
  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  const currentCheckOutIso = booking?.checkOut ? String(booking.checkOut).slice(0, 10) : '';
  const [newCheckOut, setNewCheckOut] = useState('');
  const [reason, setReason] = useState('');
  const [quotePreview, setQuotePreview] = useState(null);
  const [quoting, setQuoting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (open && currentCheckOutIso) {
      setNewCheckOut(shiftDateIso(currentCheckOutIso, 1));
      setReason('');
      setQuotePreview(null);
      setErrorMsg('');
    }
  }, [open, currentCheckOutIso]);

  useEffect(() => {
    if (!open || !booking || !newCheckOut || newCheckOut <= currentCheckOutIso) {
      setQuotePreview(null);
      return;
    }
    let active = true;
    setQuoting(true);
    setErrorMsg('');
    const branchId = booking.branch?._id || booking.branch || selectedBranchId;
    const checkInIso = String(booking.checkIn).slice(0, 10);
    const lines = (booking.lines || []).map((l) => ({
      branchId,
      roomTypeId: String(l.roomType?._id || l.roomType),
      quantity: l.quantity || 1,
      ratePlanId: l.ratePlan ? String(l.ratePlan._id || l.ratePlan) : null,
      checkIn: checkInIso,
      checkOut: newCheckOut,
      adults: l.adults || booking.adults || 2,
      children: l.children ?? booking.children ?? 0,
    }));

    Promise.all(lines.map((linePayload) => frontDeskApi.quoteStay(linePayload)))
      .then((quotes) => {
        if (!active) return;
        const grandTotalMinor = quotes.reduce(
          (sum, q) => sum + (q?.totals?.grandTotalMinor || 0),
          0
        );
        setQuotePreview({ totals: { grandTotalMinor } });
      })
      .catch((err) => {
        if (active) {
          setQuotePreview(null);
          setErrorMsg(err?.response?.data?.message || 'Unable to re-quote extended stay.');
        }
      })
      .finally(() => {
        if (active) setQuoting(false);
      });

    return () => {
      active = false;
    };
  }, [open, booking, newCheckOut, currentCheckOutIso, selectedBranchId]);

  const currency = booking?.priceSnapshot?.currency || 'USD';
  const oldTotal = booking?.priceSnapshot?.grandTotalMinor || 0;
  const newTotal = quotePreview?.totals?.grandTotalMinor;
  const deltaMinor = typeof newTotal === 'number' ? newTotal - oldTotal : null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (!newCheckOut || newCheckOut <= currentCheckOutIso) {
      setErrorMsg('New departure date must be after current check-out date.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await frontDeskApi.extendStay(booking._id, {
        newCheckOut,
        reason: reason.trim(),
      });
      toast.success(`Stay extended to ${newCheckOut}. Folio updated.`);
      onCompleted?.(res);
      onClose?.();
    } catch (err) {
      setErrorMsg(err?.response?.data?.message || 'Unable to extend stay.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Extend In-House Stay"
      subtitle={
        booking ? `${booking.reference} · Current departure ${currentCheckOutIso}` : undefined
      }
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMsg && (
          <div
            role="alert"
            className="rounded-[var(--radius-control)] border border-danger/40 bg-danger/10 p-3 text-sm text-danger"
          >
            {errorMsg}
          </div>
        )}

        <Input
          label="New Check-Out Date"
          type="date"
          required
          min={currentCheckOutIso ? shiftDateIso(currentCheckOutIso, 1) : undefined}
          value={newCheckOut}
          onChange={(e) => setNewCheckOut(e.target.value)}
          data-testid="extend-stay-date"
        />

        {quoting && <p className="text-xs text-muted">Checking room availability and rates…</p>}

        {quotePreview && deltaMinor !== null && (
          <div className="space-y-1 rounded-[var(--radius-control)] border border-line bg-white p-3.5 text-sm">
            <div className="flex justify-between">
              <span className="text-slate">Previous Total</span>
              <span className="tabular-nums font-medium text-ink">
                {formatMoney(oldTotal, currency)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate">Updated Stay Total</span>
              <span className="tabular-nums font-medium text-ink">
                {formatMoney(newTotal, currency)}
              </span>
            </div>
            <div className="flex justify-between border-t border-line pt-1.5 font-semibold text-ink">
              <span>Additional Charge to Folio</span>
              <span className="tabular-nums text-gold">
                +{formatMoney(Math.max(0, deltaMinor), currency)}
              </span>
            </div>
          </div>
        )}

        <Textarea
          label="Reason / Guest Request Note"
          placeholder="Optional note for front desk log"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          data-testid="extend-stay-reason"
        />

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting} data-testid="extend-stay-submit">
            Confirm Extension
          </Button>
        </div>
      </form>
    </Modal>
  );
}
