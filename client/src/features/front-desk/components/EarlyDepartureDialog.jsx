import { useEffect, useState } from 'react';
import {
  Button,
  Checkbox,
  Input,
  Modal,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { frontDeskApi } from '../api/frontDeskApi.js';

export function EarlyDepartureDialog({ open, booking, onClose, onCompleted }) {
  const { can } = usePermission();
  const checkInIso = booking?.checkIn ? String(booking.checkIn).slice(0, 10) : '';
  const checkOutIso = booking?.checkOut ? String(booking.checkOut).slice(0, 10) : '';
  const [newCheckOut, setNewCheckOut] = useState('');
  const [feeDollars, setFeeDollars] = useState('0');
  const [waiveFee, setWaiveFee] = useState(false);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (open && booking) {
      const todayIso = new Date().toISOString().slice(0, 10);
      setNewCheckOut(todayIso > checkInIso ? todayIso : checkOutIso);
      setFeeDollars('0');
      setWaiveFee(false);
      setReason('');
      setErrorMsg('');
    }
  }, [open, booking, checkInIso, checkOutIso]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (!newCheckOut || newCheckOut >= checkOutIso) {
      setErrorMsg('Early departure date must precede the scheduled check-out date.');
      return;
    }
    if (!reason.trim() || reason.trim().length < 2) {
      setErrorMsg('Please enter a reason for early departure.');
      return;
    }

    const parsedDollars = Number.parseFloat(feeDollars || '0');
    const feeMinor =
      Number.isFinite(parsedDollars) && parsedDollars > 0 ? Math.round(parsedDollars * 100) : 0;

    setSubmitting(true);
    try {
      const res = await frontDeskApi.earlyDeparture(booking._id, {
        newCheckOut,
        earlyDepartureFeeMinor: waiveFee ? 0 : feeMinor,
        waiveFee,
        reason: reason.trim(),
      });
      toast.success(`Early departure recalculated to ${newCheckOut}. Folio updated.`);
      onCompleted?.(res);
      onClose?.();
    } catch (err) {
      setErrorMsg(err?.response?.data?.message || 'Unable to process early departure.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Process Early Departure"
      subtitle={booking ? `${booking.reference} · Scheduled ${checkOutIso}` : undefined}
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
          label="Revised Check-Out Date"
          type="date"
          required
          value={newCheckOut}
          onChange={(e) => setNewCheckOut(e.target.value)}
          data-testid="early-departure-date"
        />

        <Input
          label={`Early Departure Fee (${booking?.priceSnapshot?.currency || 'USD'})`}
          type="number"
          min="0"
          step="0.01"
          disabled={waiveFee}
          value={feeDollars}
          onChange={(e) => setFeeDollars(e.target.value)}
          data-testid="early-departure-fee"
        />

        {can('billing.override') && (
          <Checkbox
            label="Waive early departure penalty (manager override)"
            checked={waiveFee}
            onChange={(e) => setWaiveFee(e.target.checked)}
          />
        )}

        <Textarea
          label="Reason"
          required
          placeholder="e.g. Travel plans changed ahead of schedule"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          data-testid="early-departure-reason"
        />

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting} data-testid="early-departure-submit">
            Recalculate & Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}
