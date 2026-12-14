import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Calendar,
  CheckCircle2,
  CreditCard,
  Crown,
  Edit3,
  FileDown,
  MapPin,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  Badge,
  Button,
  Drawer,
  ErrorState,
  Input,
  Skeleton,
  StatusPill,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { formatDate, formatMoney } from '../../../shared/utils/format.js';
import { portalApi, triggerBlobDownload } from '../api/portalApi.js';

function isoDayInput(d) {
  if (!d) return '';
  return String(d).slice(0, 10);
}

export function PortalBookingDrawer({
  open,
  bookingId,
  onClose,
  onUpdated,
  onStartPreCheckIn,
  onPayFolio,
}) {
  const queryClient = useQueryClient();
  const [editingRequests, setEditingRequests] = useState(false);
  const [requestsText, setRequestsText] = useState('');
  const [savingRequests, setSavingRequests] = useState(false);

  const [modifying, setModifying] = useState(false);
  const [modForm, setModForm] = useState({ checkIn: '', checkOut: '', adults: 2, children: 0 });
  const [savingMod, setSavingMod] = useState(false);

  const [cancelPreview, setCancelPreview] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [loadingCancelPreview, setLoadingCancelPreview] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['portal-stay-detail', bookingId],
    queryFn: () => portalApi.getStayDetail(bookingId),
    enabled: Boolean(open && bookingId),
  });

  const booking = data?.booking;
  const folio = data?.folio;

  useEffect(() => {
    if (!booking) return;
    setRequestsText(booking.specialRequests || '');
    setModForm({
      checkIn: isoDayInput(booking.checkIn),
      checkOut: isoDayInput(booking.checkOut),
      adults: booking.adults || 2,
      children: booking.children || 0,
    });
    setEditingRequests(false);
    setModifying(false);
    setCancelPreview(null);
    setCancelReason('');
  }, [booking]);

  const refreshPortalData = () => {
    queryClient.invalidateQueries({ queryKey: ['portal-stays'] });
    queryClient.invalidateQueries({ queryKey: ['portal-dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['portal-billing'] });
    refetch();
    onUpdated?.();
  };

  const handleSaveRequests = async (e) => {
    e.preventDefault();
    setSavingRequests(true);
    try {
      await portalApi.updateSpecialRequests(booking._id, { specialRequests: requestsText });
      toast.success('Special requests updated');
      setEditingRequests(false);
      refreshPortalData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to update requests');
    } finally {
      setSavingRequests(false);
    }
  };

  const handleSaveModify = async (e) => {
    e.preventDefault();
    setSavingMod(true);
    try {
      await portalApi.modifyStay(booking._id, {
        checkIn: modForm.checkIn,
        checkOut: modForm.checkOut,
        adults: Number(modForm.adults),
        children: Number(modForm.children),
      });
      toast.success('Reservation dates updated');
      setModifying(false);
      refreshPortalData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to modify reservation');
    } finally {
      setSavingMod(false);
    }
  };

  const handleOpenCancelPreview = async () => {
    setLoadingCancelPreview(true);
    try {
      const preview = await portalApi.getCancellationPreview(booking._id);
      setCancelPreview(preview);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to compute cancellation fee');
    } finally {
      setLoadingCancelPreview(false);
    }
  };

  const handleConfirmCancel = async () => {
    setCancelling(true);
    try {
      await portalApi.cancelStay(booking._id, {
        reason: cancelReason.trim() || 'Cancelled by guest via Guest Portal',
      });
      toast.success('Reservation cancelled');
      setCancelPreview(null);
      refreshPortalData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to cancel reservation');
    } finally {
      setCancelling(false);
    }
  };

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    try {
      const blob = await portalApi.downloadConfirmationPdf(booking._id);
      triggerBlobDownload(blob, `${booking.reference}-confirmation.pdf`);
    } catch {
      toast.error('Unable to download confirmation PDF');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const currency = booking?.priceSnapshot?.currency || booking?.branch?.currency || 'USD';
  const canPreCheckIn = booking && ['Pending', 'Confirmed'].includes(booking.status);
  const canModifyOrCancel = booking && ['Pending', 'Confirmed'].includes(booking.status);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={booking ? `Stay ${booking.reference}` : 'Reservation Details'}
      subtitle={booking?.branch?.name || 'LuxuryStay Hospitality'}
      size="lg"
    >
      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-44 w-full" />
        </div>
      ) : isError || !booking ? (
        <ErrorState
          title="Unable to load reservation"
          description="Please retry loading your stay summary."
          onRetry={refetch}
        />
      ) : (
        <div className="space-y-5" data-testid="portal-booking-drawer">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-card)] border border-line bg-ivory p-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status={booking.status} />
                {booking.preCheckIn?.status === 'Ready' && (
                  <Badge variant="success">
                    <CheckCircle2 className="mr-1 h-3 w-3" strokeWidth={1.5} />
                    Pre-Checked-In (ETA {booking.preCheckIn.estimatedArrivalTime})
                  </Badge>
                )}
                {booking.upgradeRequest?.requested && (
                  <Badge variant="gold">
                    <Crown className="mr-1 h-3 w-3" strokeWidth={1.5} />
                    Upgrade {booking.upgradeRequest.status}
                  </Badge>
                )}
              </div>
              <p className="flex items-center gap-1.5 text-xs text-slate">
                <MapPin className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                {booking.branch?.name} ·{' '}
                {[
                  booking.branch?.address?.city || booking.branch?.city,
                  booking.branch?.address?.country || booking.branch?.country,
                ]
                  .filter(Boolean)
                  .join(', ') || 'LuxuryStay Residence'}
              </p>
            </div>

            <Button
              size="sm"
              variant="secondary"
              leftIcon={<FileDown className="h-4 w-4" strokeWidth={1.5} />}
              loading={downloadingPdf}
              onClick={handleDownloadPdf}
              data-testid="drawer-download-confirmation"
            >
              Confirmation PDF
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-3 rounded-[var(--radius-card)] border border-line bg-white p-4 sm:grid-cols-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
                Check-In / Check-Out
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-ink">
                <Calendar className="h-4 w-4 text-gold" strokeWidth={1.5} />
                {formatDate(booking.checkIn)} — {formatDate(booking.checkOut)}
              </p>
              <p className="mt-0.5 text-xs text-slate">
                {booking.nights} night{booking.nights === 1 ? '' : 's'} · {booking.adults} adult
                {booking.adults === 1 ? '' : 's'}
                {booking.children ? `, ${booking.children} child` : ''}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
                Room & Allocation
              </p>
              <p className="mt-1 text-sm font-medium text-ink">
                {(booking.lines || [])
                  .map((l) => `${l.quantity}× ${l.roomType?.name || 'Suite'}`)
                  .join(', ')}
              </p>
              <p className="mt-0.5 text-xs text-slate">
                {(booking.lines || []).some((l) => l.assignedRooms?.length > 0)
                  ? `Suite ${booking.lines
                      .flatMap((l) => l.assignedRooms.map((r) => r.roomNumber))
                      .join(', ')}`
                  : 'Assigned prior to arrival'}
              </p>
            </div>
          </div>

          <div className="space-y-2 rounded-[var(--radius-card)] border border-line bg-white p-4 text-sm">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gold">
              Rate & Folio Summary
            </p>
            <div className="flex justify-between text-slate">
              <span>Room Subtotal</span>
              <span className="tabular-nums">
                {formatMoney(booking.priceSnapshot?.roomSubtotalMinor || 0, currency)}
              </span>
            </div>
            {(booking.priceSnapshot?.discountTotalMinor || 0) > 0 && (
              <div className="flex justify-between text-success">
                <span>Member & Offer Savings</span>
                <span className="tabular-nums">
                  -{formatMoney(booking.priceSnapshot.discountTotalMinor, currency)}
                </span>
              </div>
            )}
            <div className="flex justify-between text-slate">
              <span>Taxes & Service Charge</span>
              <span className="tabular-nums">
                {formatMoney(
                  (booking.priceSnapshot?.taxTotalMinor || 0) +
                    (booking.priceSnapshot?.serviceChargeMinor || 0),
                  currency
                )}
              </span>
            </div>
            <div className="flex justify-between border-t border-line pt-2 font-semibold text-ink">
              <span>{folio ? `Folio ${folio.folioNumber} Balance` : 'Total Stay Value'}</span>
              <span className="tabular-nums">
                {folio
                  ? formatMoney(folio.balanceMinor, folio.currency || currency)
                  : formatMoney(booking.priceSnapshot?.grandTotalMinor || 0, currency)}
              </span>
            </div>

            {folio && folio.balanceMinor > 0 && (
              <div className="pt-2">
                <Button
                  size="sm"
                  leftIcon={<CreditCard className="h-4 w-4" strokeWidth={1.5} />}
                  onClick={() => onPayFolio?.({ ...folio, booking })}
                  data-testid="drawer-pay-folio"
                >
                  Settle {formatMoney(folio.balanceMinor, folio.currency || currency)} by Card
                </Button>
              </div>
            )}
          </div>

          <div className="space-y-2 rounded-[var(--radius-card)] border border-line bg-white p-4">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gold">
                Special Requests & Preferences
              </p>
              {canModifyOrCancel && !editingRequests && (
                <Button
                  size="sm"
                  variant="ghost"
                  leftIcon={<Edit3 className="h-3.5 w-3.5" strokeWidth={1.5} />}
                  onClick={() => setEditingRequests(true)}
                >
                  Edit
                </Button>
              )}
            </div>
            {editingRequests ? (
              <form onSubmit={handleSaveRequests} className="space-y-3">
                <Textarea
                  rows={2}
                  value={requestsText}
                  onChange={(e) => setRequestsText(e.target.value)}
                  placeholder="Feather-free bedding, sparkling water, airport transfer note..."
                  data-testid="drawer-requests-input"
                />
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setEditingRequests(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    loading={savingRequests}
                    data-testid="drawer-requests-save"
                  >
                    Save Note
                  </Button>
                </div>
              </form>
            ) : (
              <p className="text-sm text-slate">
                {booking.specialRequests || 'No special requests added yet.'}
              </p>
            )}
          </div>

          {modifying && canModifyOrCancel && (
            <form
              onSubmit={handleSaveModify}
              className="space-y-3 rounded-[var(--radius-card)] border border-gold/40 bg-ivory p-4"
              data-testid="drawer-modify-form"
            >
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-gold">
                Modify Stay Dates & Occupancy
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  label="Check-In Date"
                  type="date"
                  required
                  value={modForm.checkIn}
                  onChange={(e) => setModForm((f) => ({ ...f, checkIn: e.target.value }))}
                />
                <Input
                  label="Check-Out Date"
                  type="date"
                  required
                  value={modForm.checkOut}
                  onChange={(e) => setModForm((f) => ({ ...f, checkOut: e.target.value }))}
                />
                <Input
                  label="Adults"
                  type="number"
                  min={1}
                  max={10}
                  value={modForm.adults}
                  onChange={(e) => setModForm((f) => ({ ...f, adults: e.target.value }))}
                />
                <Input
                  label="Children"
                  type="number"
                  min={0}
                  max={10}
                  value={modForm.children}
                  onChange={(e) => setModForm((f) => ({ ...f, children: e.target.value }))}
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" size="sm" variant="ghost" onClick={() => setModifying(false)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  loading={savingMod}
                  data-testid="drawer-modify-submit"
                >
                  Confirm Changes
                </Button>
              </div>
            </form>
          )}

          {cancelPreview && (
            <div
              className="space-y-3 rounded-[var(--radius-card)] border border-danger/40 bg-danger/5 p-4"
              data-testid="drawer-cancel-preview"
            >
              <p className="font-semibold text-danger">Review Cancellation Terms</p>
              <p className="text-xs text-ink">
                {cancelPreview.policyText ||
                  cancelPreview.summary ||
                  'Confirming below immediately releases your room reservation.'}
              </p>
              <div className="grid grid-cols-2 gap-3 rounded-[var(--radius-control)] bg-white p-3 text-xs">
                <div>
                  <span className="text-muted">Estimated Fee</span>
                  <p className="font-semibold tabular-nums text-danger">
                    {formatMoney(
                      cancelPreview.feeMinor ?? cancelPreview.cancellationFeeMinor ?? 0,
                      currency
                    )}
                  </p>
                </div>
                <div>
                  <span className="text-muted">Estimated Refund</span>
                  <p className="font-semibold tabular-nums text-success">
                    {formatMoney(cancelPreview.refundMinor ?? 0, currency)}
                  </p>
                </div>
              </div>
              <Input
                label="Reason (Optional)"
                placeholder="Plans changed..."
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
              />
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="ghost" onClick={() => setCancelPreview(null)}>
                  Keep Reservation
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  loading={cancelling}
                  onClick={handleConfirmCancel}
                  data-testid="drawer-cancel-confirm"
                >
                  Confirm Cancellation
                </Button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
            <div className="flex flex-wrap gap-2">
              {canPreCheckIn && (
                <Button
                  size="sm"
                  leftIcon={<Sparkles className="h-4 w-4" strokeWidth={1.5} />}
                  onClick={() => onStartPreCheckIn?.(booking)}
                  data-testid="drawer-precheckin-btn"
                >
                  {booking.preCheckIn?.status === 'Ready'
                    ? 'Update Pre-Check-In'
                    : 'Digital Pre-Check-In'}
                </Button>
              )}
              {canModifyOrCancel && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setModifying((v) => !v)}
                  data-testid="drawer-modify-btn"
                >
                  Modify Stay
                </Button>
              )}
            </div>

            {canModifyOrCancel && !cancelPreview && (
              <Button
                size="sm"
                variant="danger"
                leftIcon={<XCircle className="h-4 w-4" strokeWidth={1.5} />}
                loading={loadingCancelPreview}
                onClick={handleOpenCancelPreview}
                data-testid="drawer-cancel-btn"
              >
                Cancel Stay
              </Button>
            )}
          </div>
        </div>
      )}
    </Drawer>
  );
}
