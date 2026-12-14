import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowUpRight,
  BedDouble,
  CalendarClock,
  CreditCard,
  Mail,
  MessageSquarePlus,
  Users,
  XCircle,
} from 'lucide-react';
import {
  Badge,
  Button,
  Can,
  Drawer,
  DummyCardPayment,
  ErrorState,
  Input,
  Select,
  Skeleton,
  StatusPill,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { cn } from '../../../shared/utils/cn.js';
import { formatDateInBranchTz, formatMoney } from '../../../shared/utils/format.js';
import { pricingApi } from '../../rates/api/pricingApi.js';
import { roomsApi } from '../../rooms/api/roomsApi.js';
import { reservationsApi } from '../api/reservationsApi.js';
import { formatIsoRange } from '../utils/bookingStyles.js';

export function ReservationDetailDrawer({ bookingId, open, onClose }) {
  const queryClient = useQueryClient();
  const { canAny } = usePermission();

  const [activeAction, setActiveAction] = useState(null); // 'assign' | 'modify' | 'cancel' | 'group' | 'card' | null
  const [selectedRoomsByLine, setSelectedRoomsByLine] = useState({});
  const [assignableByLine, setAssignableByLine] = useState({});
  const [modifyForm, setModifyForm] = useState({
    checkIn: '',
    checkOut: '',
    roomTypeId: '',
    ratePlanId: '',
    adults: 2,
    children: 0,
    specialRequests: '',
  });
  const [cancelReason, setCancelReason] = useState('');
  const [groupForm, setGroupForm] = useState({
    groupName: '',
    addRoomTypeId: '',
    addQuantity: 1,
  });
  const [noteText, setNoteText] = useState('');
  const [busy, setBusy] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['booking-detail', bookingId],
    queryFn: () => reservationsApi.getBooking(bookingId),
    enabled: Boolean(open && bookingId),
  });

  const booking = data?.booking || null;
  const paymentIntents = data?.paymentIntents || [];
  const branchId = booking?.branch?._id || booking?.branch || '';
  const currency = booking?.priceSnapshot?.currency || booking?.branch?.currency || 'USD';
  const tz = booking?.branch?.timezone || 'UTC';

  const { data: roomTypesData } = useQuery({
    queryKey: ['drawer-room-types', branchId],
    queryFn: () => roomsApi.listRoomTypes({ branchId }),
    enabled: Boolean(open && branchId),
  });
  const { data: ratePlansData } = useQuery({
    queryKey: ['drawer-rate-plans', branchId],
    queryFn: () => pricingApi.listRatePlans({ branch: branchId }),
    enabled: Boolean(open && branchId),
  });
  const { data: cancelPreviewData } = useQuery({
    queryKey: ['cancel-preview', bookingId],
    queryFn: () => reservationsApi.getCancellationPreview(bookingId),
    enabled: Boolean(open && bookingId && activeAction === 'cancel'),
  });

  useEffect(() => {
    setActiveAction(null);
    setCancelReason('');
    setNoteText('');
  }, [bookingId, open]);

  useEffect(() => {
    if (!booking) return;
    const initAssigned = {};
    for (const line of booking.lines || []) {
      initAssigned[String(line._id)] = (line.assignedRooms || []).map((r) => String(r._id || r));
    }
    setSelectedRoomsByLine(initAssigned);
    setModifyForm({
      checkIn: String(booking.checkIn || '').slice(0, 10),
      checkOut: String(booking.checkOut || '').slice(0, 10),
      roomTypeId: String(booking.lines?.[0]?.roomType?._id || booking.lines?.[0]?.roomType || ''),
      ratePlanId: String(booking.lines?.[0]?.ratePlan?._id || booking.lines?.[0]?.ratePlan || ''),
      adults: booking.adults || 2,
      children: booking.children || 0,
      specialRequests: booking.specialRequests || '',
    });
    setGroupForm({
      groupName: booking.groupName || '',
      addRoomTypeId: '',
      addQuantity: 1,
    });
  }, [booking]);

  useEffect(() => {
    if (!open || activeAction !== 'assign' || !booking || !branchId) return;
    const ci = String(booking.checkIn).slice(0, 10);
    const co = String(booking.checkOut).slice(0, 10);
    for (const line of booking.lines || []) {
      const rtId = String(line.roomType?._id || line.roomType);
      roomsApi
        .listAssignableRooms({
          branchId,
          roomTypeId: rtId,
          checkIn: ci,
          checkOut: co,
          includeAllStatuses: 'true',
        })
        .then((res) => {
          setAssignableByLine((prev) => ({ ...prev, [String(line._id)]: res?.items || [] }));
        })
        .catch(() => {});
    }
  }, [activeAction, booking, branchId, open]);

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['booking-detail', bookingId] });
    queryClient.invalidateQueries({ queryKey: ['reservation-calendar'] });
    queryClient.invalidateQueries({ queryKey: ['reservation-day-lists'] });
    queryClient.invalidateQueries({ queryKey: ['reservations-list'] });
  };

  const handleAssignSave = async (line) => {
    const lineId = String(line._id);
    setBusy(true);
    try {
      await reservationsApi.assignRoom(bookingId, {
        lineId,
        roomIds: selectedRoomsByLine[lineId] || [],
      });
      toast.success('Room assignment updated');
      refreshAll();
      setActiveAction(null);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to assign room');
    } finally {
      setBusy(false);
    }
  };

  const handleModifySave = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        checkIn: modifyForm.checkIn,
        checkOut: modifyForm.checkOut,
        specialRequests: modifyForm.specialRequests,
      };
      if ((booking?.lines?.length || 0) <= 1) {
        payload.roomTypeId = modifyForm.roomTypeId;
        payload.ratePlanId = modifyForm.ratePlanId || null;
        payload.adults = Number(modifyForm.adults);
        payload.children = Number(modifyForm.children);
      }
      const res = await reservationsApi.modifyBooking(bookingId, payload);
      const delta = res?.priceDifference?.deltaMinor || 0;
      toast.success(
        delta > 0
          ? `Reservation upgraded (+${formatMoney(delta, currency)})`
          : delta < 0
            ? `Reservation modified (${formatMoney(delta, currency)})`
            : 'Reservation updated'
      );
      refreshAll();
      setActiveAction(null);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to modify reservation');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelSubmit = async () => {
    setBusy(true);
    try {
      const res = await reservationsApi.cancelBooking(bookingId, { reason: cancelReason.trim() });
      toast.success(
        `Cancelled ${booking.reference}. Policy fee: ${formatMoney(res.cancellationFeeMinor || 0, currency)}`
      );
      refreshAll();
      setActiveAction(null);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to cancel reservation');
    } finally {
      setBusy(false);
    }
  };

  const handleAddNote = async (e) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    setBusy(true);
    try {
      await reservationsApi.addNote(bookingId, { note: noteText.trim() });
      toast.success('Staff note added');
      setNoteText('');
      refreshAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to add note');
    } finally {
      setBusy(false);
    }
  };

  const handleResendConfirmation = async () => {
    setBusy(true);
    try {
      const res = await reservationsApi.resendConfirmation(bookingId);
      toast.success(`Confirmation sent to ${res.recipient}`);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to send confirmation email');
    } finally {
      setBusy(false);
    }
  };

  const handleConvertToGroup = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        groupName: groupForm.groupName.trim() || undefined,
      };
      if (groupForm.addRoomTypeId) {
        payload.additionalLines = [
          {
            roomTypeId: groupForm.addRoomTypeId,
            quantity: Number(groupForm.addQuantity || 1),
            adults: 2,
            children: 0,
          },
        ];
      }
      const res = await reservationsApi.convertToGroup(bookingId, payload);
      toast.success(`Converted to group ${res.booking.groupCode}`);
      refreshAll();
      setActiveAction(null);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to convert to group');
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (nextStatus) => {
    setBusy(true);
    try {
      await reservationsApi.transitionStatus(bookingId, { status: nextStatus });
      toast.success(`Reservation moved to ${nextStatus}`);
      refreshAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || `Unable to move to ${nextStatus}`);
    } finally {
      setBusy(false);
    }
  };

  const totalMinor = booking?.priceSnapshot?.grandTotalMinor || 0;
  const paidMinor = booking?.paidAmountMinor || 0;
  const balanceMinor = Math.max(0, totalMinor - paidMinor);
  const canModify = booking && ['Pending', 'Confirmed'].includes(booking.status);
  const canAssign = booking && ['Pending', 'Confirmed', 'Checked-in'].includes(booking.status);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      size="xl"
      title={booking ? `Reservation ${booking.reference}` : 'Reservation Detail'}
      subtitle={
        booking
          ? `${formatIsoRange(booking.checkIn, booking.checkOut)} · ${booking.nights} night${booking.nights === 1 ? '' : 's'}`
          : undefined
      }
    >
      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : isError || !booking ? (
        <ErrorState
          title="Could not load reservation"
          message="Please retry fetching reservation details."
          onRetry={refetch}
        />
      ) : (
        <div className="space-y-6" data-testid="reservation-detail-drawer">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill status={booking.status} />
            <Badge variant="neutral">{booking.source}</Badge>
            {booking.isGroup && (
              <Badge variant="navy">
                <Users className="h-3 w-3" strokeWidth={1.5} />
                {booking.groupCode || 'Group'}
                {booking.groupName ? ` · ${booking.groupName}` : ''}
              </Badge>
            )}
            {booking.guest?.vipTier && booking.guest.vipTier !== 'None' && (
              <Badge variant="gold">VIP {booking.guest.vipTier}</Badge>
            )}
            {booking.guest?.doNotRent && <Badge variant="danger">DNR Flagged</Badge>}
          </div>

          <div className="rounded-[var(--radius-card)] border border-line bg-white p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted">Guest</p>
                <p className="mt-0.5 font-serif text-xl font-medium text-ink">
                  {booking.guest?.firstName || booking.contact?.firstName}{' '}
                  {booking.guest?.lastName || booking.contact?.lastName}
                </p>
                <p className="text-xs text-slate">
                  {booking.contact?.email || booking.guest?.email || 'No email'} ·{' '}
                  {booking.contact?.phone || booking.guest?.phone || 'No phone'}
                </p>
              </div>
              {booking.guest?._id && (
                <Link
                  to={`/console/guests/${booking.guest._id}`}
                  data-testid="drawer-guest-link"
                  className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-line px-2.5 py-1.5 text-xs font-medium text-ink hover:border-gold"
                >
                  Open Profile
                  <ArrowUpRight className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                </Link>
              )}
            </div>
            {booking.specialRequests && (
              <p className="mt-3 rounded-[var(--radius-control)] bg-ivory px-3 py-2 text-xs text-slate">
                <strong className="text-ink">Special requests:</strong> {booking.specialRequests}
              </p>
            )}
          </div>

          <div className="space-y-2 rounded-[var(--radius-card)] border border-line bg-white p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">
              Rooms &amp; Categories
            </p>
            {(booking.lines || []).map((line) => (
              <div
                key={line._id}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-line/60 py-2 last:border-b-0"
              >
                <div>
                  <p className="text-sm font-medium text-ink">
                    {line.quantity}× {line.roomType?.name || 'Suite'}
                  </p>
                  <p className="text-xs text-slate">
                    {line.ratePlan?.name || 'Standard Rate'} · {line.adults} adults
                    {line.children ? `, ${line.children} children` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {line.assignedRooms?.length > 0 ? (
                    line.assignedRooms.map((r) => (
                      <Badge key={r._id} variant="gold">
                        Room {r.roomNumber} (F{r.floor})
                      </Badge>
                    ))
                  ) : (
                    <Badge variant="warning">Unassigned</Badge>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            {canAssign && canAny(['bookings.update', 'checkin.execute']) && (
              <Button
                type="button"
                size="sm"
                variant={activeAction === 'assign' ? 'primary' : 'secondary'}
                onClick={() => setActiveAction((a) => (a === 'assign' ? null : 'assign'))}
                data-testid="drawer-action-assign"
              >
                <BedDouble className="h-3.5 w-3.5" strokeWidth={1.5} />
                Assign / Change Room
              </Button>
            )}

            {canModify && (
              <Can permission="bookings.update">
                <Button
                  type="button"
                  size="sm"
                  variant={activeAction === 'modify' ? 'primary' : 'secondary'}
                  onClick={() => setActiveAction((a) => (a === 'modify' ? null : 'modify'))}
                  data-testid="drawer-action-modify"
                >
                  <CalendarClock className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Modify / Upgrade
                </Button>
              </Can>
            )}

            {canModify && (
              <Can permission="bookings.update">
                <Button
                  type="button"
                  size="sm"
                  variant={activeAction === 'group' ? 'primary' : 'secondary'}
                  onClick={() => setActiveAction((a) => (a === 'group' ? null : 'group'))}
                  data-testid="drawer-action-group"
                >
                  <Users className="h-3.5 w-3.5" strokeWidth={1.5} />
                  {booking.isGroup ? 'Add Group Rooms' : 'Convert to Group'}
                </Button>
              </Can>
            )}

            {['Confirmed', 'Checked-in'].includes(booking.status) && (
              <Can permission="bookings.read">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  loading={busy}
                  onClick={handleResendConfirmation}
                  data-testid="drawer-action-resend"
                >
                  <Mail className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Resend Confirmation
                </Button>
              </Can>
            )}

            {booking.status === 'Pending' && (
              <Can permission="bookings.update">
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  loading={busy}
                  onClick={() => handleStatusChange('Confirmed')}
                >
                  Confirm Pay at Hotel
                </Button>
              </Can>
            )}

            {booking.status === 'Confirmed' && (
              <Can permission="checkin.execute">
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  loading={busy}
                  onClick={() => handleStatusChange('Checked-in')}
                >
                  Check In
                </Button>
              </Can>
            )}

            {booking.status === 'Checked-in' && (
              <Can permission="checkin.execute">
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  loading={busy}
                  onClick={() => handleStatusChange('Checked-out')}
                >
                  Check Out
                </Button>
              </Can>
            )}

            {canModify && (
              <Can permission="bookings.cancel">
                <Button
                  type="button"
                  size="sm"
                  variant="danger"
                  onClick={() => setActiveAction((a) => (a === 'cancel' ? null : 'cancel'))}
                  data-testid="drawer-action-cancel"
                >
                  <XCircle className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Cancel
                </Button>
              </Can>
            )}
          </div>

          {activeAction === 'assign' && (
            <div className="space-y-3 rounded-[var(--radius-card)] border border-gold/50 bg-white p-4">
              <h4 className="font-serif text-lg font-medium text-ink">Assign Physical Rooms</h4>
              {(booking.lines || []).map((line) => {
                const lineId = String(line._id);
                const selected = selectedRoomsByLine[lineId] || [];
                const currentAssigned = line.assignedRooms || [];
                const fetched = assignableByLine[lineId] || [];
                const mergedMap = new Map();
                for (const r of [...currentAssigned, ...fetched]) {
                  mergedMap.set(String(r._id), r);
                }
                const options = [...mergedMap.values()];

                return (
                  <div
                    key={lineId}
                    className="space-y-2 border-b border-line/60 pb-3 last:border-b-0"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-ink">
                        {line.roomType?.name} (select up to {line.quantity})
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        loading={busy}
                        onClick={() => handleAssignSave(line)}
                        data-testid={`save-assign-${lineId}`}
                      >
                        Save Room
                      </Button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {options.map((r) => {
                        const rid = String(r._id);
                        const active = selected.includes(rid);
                        return (
                          <button
                            key={rid}
                            type="button"
                            onClick={() =>
                              setSelectedRoomsByLine((prev) => {
                                const cur = prev[lineId] || [];
                                const next = cur.includes(rid)
                                  ? cur.filter((x) => x !== rid)
                                  : cur.length < line.quantity
                                    ? [...cur, rid]
                                    : [...cur.slice(1), rid];
                                return { ...prev, [lineId]: next };
                              })
                            }
                            className={cn(
                              'rounded-[var(--radius-control)] border px-2.5 py-1 text-xs font-medium',
                              active
                                ? 'border-gold bg-navy text-ivory'
                                : 'border-line bg-ivory text-ink hover:border-gold'
                            )}
                          >
                            Room {r.roomNumber} · F{r.floor} ({r.status})
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {activeAction === 'modify' && (
            <form
              onSubmit={handleModifySave}
              className="space-y-3 rounded-[var(--radius-card)] border border-gold/50 bg-white p-4"
            >
              <h4 className="font-serif text-lg font-medium text-ink">Modify or Upgrade Stay</h4>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  label="Check-in"
                  type="date"
                  value={modifyForm.checkIn}
                  onChange={(e) => setModifyForm((p) => ({ ...p, checkIn: e.target.value }))}
                />
                <Input
                  label="Check-out"
                  type="date"
                  value={modifyForm.checkOut}
                  onChange={(e) => setModifyForm((p) => ({ ...p, checkOut: e.target.value }))}
                />
                <Select
                  label="Room Category (Upgrade / Downgrade)"
                  value={modifyForm.roomTypeId}
                  onChange={(e) => setModifyForm((p) => ({ ...p, roomTypeId: e.target.value }))}
                  options={(roomTypesData?.items || []).map((rt) => ({
                    value: String(rt._id),
                    label: `${rt.name} (${formatMoney(rt.baseRateMinor, currency)})`,
                  }))}
                />
                <Select
                  label="Rate Plan"
                  value={modifyForm.ratePlanId}
                  onChange={(e) => setModifyForm((p) => ({ ...p, ratePlanId: e.target.value }))}
                  options={[
                    { value: '', label: 'Best Available' },
                    ...(ratePlansData?.items || []).map((rp) => ({
                      value: String(rp._id),
                      label: rp.name,
                    })),
                  ]}
                />
                <Input
                  label="Adults"
                  type="number"
                  min={1}
                  value={modifyForm.adults}
                  onChange={(e) => setModifyForm((p) => ({ ...p, adults: e.target.value }))}
                />
                <Input
                  label="Children"
                  type="number"
                  min={0}
                  value={modifyForm.children}
                  onChange={(e) => setModifyForm((p) => ({ ...p, children: e.target.value }))}
                />
              </div>
              <Textarea
                label="Special Requests"
                rows={2}
                value={modifyForm.specialRequests}
                onChange={(e) => setModifyForm((p) => ({ ...p, specialRequests: e.target.value }))}
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={() => setActiveAction(null)}>
                  Close
                </Button>
                <Button type="submit" loading={busy} data-testid="drawer-modify-save">
                  Save Changes
                </Button>
              </div>
            </form>
          )}

          {activeAction === 'group' && (
            <form
              onSubmit={handleConvertToGroup}
              className="space-y-3 rounded-[var(--radius-card)] border border-gold/50 bg-white p-4"
            >
              <h4 className="font-serif text-lg font-medium text-ink">
                {booking.isGroup ? 'Add Group Rooms' : 'Convert to Group Reservation'}
              </h4>
              <Input
                label="Group / Party Name"
                placeholder="e.g. Meridian Board Retreat"
                value={groupForm.groupName}
                onChange={(e) => setGroupForm((p) => ({ ...p, groupName: e.target.value }))}
              />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Select
                  label="Add Additional Category (optional)"
                  value={groupForm.addRoomTypeId}
                  onChange={(e) => setGroupForm((p) => ({ ...p, addRoomTypeId: e.target.value }))}
                  options={[
                    { value: '', label: 'None (keep current rooms)' },
                    ...(roomTypesData?.items || []).map((rt) => ({
                      value: String(rt._id),
                      label: rt.name,
                    })),
                  ]}
                  className="sm:col-span-2"
                />
                <Input
                  label="Qty"
                  type="number"
                  min={1}
                  max={10}
                  value={groupForm.addQuantity}
                  onChange={(e) => setGroupForm((p) => ({ ...p, addQuantity: e.target.value }))}
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={() => setActiveAction(null)}>
                  Close
                </Button>
                <Button type="submit" loading={busy} data-testid="drawer-group-submit">
                  Confirm Group Update
                </Button>
              </div>
            </form>
          )}

          {activeAction === 'cancel' && (
            <div
              data-testid="drawer-cancel-preview"
              className="space-y-3 rounded-[var(--radius-card)] border border-danger/45 bg-danger/5 p-4"
            >
              <div className="flex items-start gap-2.5 text-danger">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
                <div>
                  <h4 className="font-serif text-lg font-medium text-ink">
                    Cancel Reservation — Policy Fee Preview
                  </h4>
                  <p className="text-xs text-slate">
                    {cancelPreviewData?.policySummary ||
                      'Review cancellation penalty before releasing room inventory.'}
                  </p>
                </div>
              </div>
              {cancelPreviewData && (
                <div className="grid grid-cols-2 gap-2 rounded-[var(--radius-control)] border border-line bg-white p-3 text-xs">
                  <div>
                    <span className="text-muted">Cancellation Fee</span>
                    <p className="tabular-nums text-sm font-semibold text-danger">
                      {formatMoney(cancelPreviewData.cancellationFeeMinor, currency)}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted">Refund Eligible</span>
                    <p className="tabular-nums text-sm font-semibold text-success">
                      {formatMoney(cancelPreviewData.refundEligibleMinor, currency)}
                    </p>
                  </div>
                </div>
              )}
              <Input
                label="Cancellation Reason"
                placeholder="Guest requested cancellation..."
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={() => setActiveAction(null)}>
                  Keep Reservation
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  loading={busy}
                  onClick={handleCancelSubmit}
                  data-testid="drawer-cancel-confirm"
                >
                  Confirm Cancellation
                </Button>
              </div>
            </div>
          )}

          <div className="space-y-3 rounded-[var(--radius-card)] border border-line bg-white p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                Price &amp; Payments
              </p>
              {balanceMinor > 0 && canModify && (
                <Can permission="bookings.create">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setActiveAction((a) => (a === 'card' ? null : 'card'))}
                  >
                    <CreditCard className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Virtual Card Terminal
                  </Button>
                </Can>
              )}
            </div>

            <dl className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <dt className="text-slate">Room subtotal</dt>
                <dd className="tabular-nums text-ink">
                  {formatMoney(booking.priceSnapshot?.roomSubtotalMinor || 0, currency)}
                </dd>
              </div>
              {(booking.priceSnapshot?.discountTotalMinor || 0) > 0 && (
                <div className="flex justify-between text-success">
                  <dt>Discounts</dt>
                  <dd className="tabular-nums">
                    -{formatMoney(booking.priceSnapshot.discountTotalMinor, currency)}
                  </dd>
                </div>
              )}
              {(booking.priceSnapshot?.extrasTotalMinor || 0) > 0 && (
                <div className="flex justify-between">
                  <dt className="text-slate">Extras</dt>
                  <dd className="tabular-nums text-ink">
                    {formatMoney(booking.priceSnapshot.extrasTotalMinor, currency)}
                  </dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-slate">Service charge &amp; taxes</dt>
                <dd className="tabular-nums text-ink">
                  {formatMoney(
                    (booking.priceSnapshot?.serviceChargeMinor || 0) +
                      (booking.priceSnapshot?.taxTotalMinor || 0),
                    currency
                  )}
                </dd>
              </div>
              <div className="flex justify-between border-t border-line pt-2 text-sm font-semibold text-ink">
                <dt>Grand Total</dt>
                <dd className="tabular-nums">{formatMoney(totalMinor, currency)}</dd>
              </div>
              <div className="flex justify-between text-xs">
                <dt className="text-slate">Paid ({booking.paymentMethod})</dt>
                <dd className="tabular-nums font-medium text-success">
                  {formatMoney(paidMinor, currency)}
                </dd>
              </div>
              <div className="flex justify-between text-xs">
                <dt className="text-slate">Remaining Balance</dt>
                <dd className="tabular-nums font-semibold text-ink">
                  {formatMoney(balanceMinor, currency)}
                </dd>
              </div>
            </dl>

            {paymentIntents.length > 0 && (
              <div className="space-y-1.5 border-t border-line/70 pt-2.5">
                {paymentIntents.map((pi) => (
                  <div
                    key={pi._id}
                    className="flex items-center justify-between text-xs text-slate"
                  >
                    <span>
                      {pi.intentNumber} · {pi.method}
                      {pi.cardSummary?.last4 ? ` (•••• ${pi.cardSummary.last4})` : ''}
                    </span>
                    <span className="tabular-nums font-medium text-ink">
                      {formatMoney(pi.amountMinor, pi.currency)} · {pi.status}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {activeAction === 'card' && balanceMinor > 0 && (
              <div className="pt-2">
                <DummyCardPayment
                  bookingId={booking._id}
                  amountMinor={balanceMinor}
                  currency={currency}
                  mode="full"
                  defaultName={`${booking.contact?.firstName || ''} ${booking.contact?.lastName || ''}`.trim()}
                  defaultEmail={booking.contact?.email || booking.guest?.email || ''}
                  holdExpiresAt={booking.holdExpiresAt}
                  onCreateIntent={(payload) => reservationsApi.createPaymentIntent(payload)}
                  onConfirmIntent={(intentId, payload) =>
                    reservationsApi.confirmPaymentIntent(intentId, payload)
                  }
                  onSuccess={() => {
                    toast.success('Card payment captured');
                    setActiveAction(null);
                    refreshAll();
                  }}
                />
              </div>
            )}
          </div>

          <div className="space-y-3 rounded-[var(--radius-card)] border border-line bg-white p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">Staff Notes</p>
            <Can permission="bookings.update">
              <form onSubmit={handleAddNote} className="flex items-start gap-2">
                <Input
                  aria-label="Add staff note"
                  placeholder="Add an internal note (VIP setup, flight ETA, preference)..."
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  className="flex-1"
                  data-testid="drawer-note-input"
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="secondary"
                  loading={busy}
                  data-testid="drawer-note-submit"
                >
                  <MessageSquarePlus className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Add
                </Button>
              </form>
            </Can>
            {(booking.staffNotes || []).length === 0 ? (
              <p className="text-xs text-muted">No staff notes yet.</p>
            ) : (
              <div className="space-y-2">
                {[...(booking.staffNotes || [])].reverse().map((n) => (
                  <div
                    key={n._id}
                    className="rounded-[var(--radius-control)] border border-line/70 bg-ivory/60 px-3 py-2 text-xs"
                  >
                    <p className="text-ink">{n.note}</p>
                    <p className="mt-1 text-[11px] text-muted">
                      {n.author ? `${n.author.firstName} ${n.author.lastName}` : 'Staff'} ·{' '}
                      {formatDateInBranchTz(n.createdAt, tz, {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3 rounded-[var(--radius-card)] border border-line bg-white p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">
              Status &amp; Audit Timeline
            </p>
            <ol className="space-y-2.5 border-l-2 border-gold/40 pl-3.5">
              {[...(booking.statusHistory || [])].reverse().map((entry, idx) => (
                <li key={`${entry.changedAt}-${idx}`} className="text-xs">
                  <div className="flex flex-wrap items-center gap-1.5 font-medium text-ink">
                    <span>
                      {entry.fromStatus
                        ? `${entry.fromStatus} → ${entry.toStatus}`
                        : entry.toStatus}
                    </span>
                    <span className="text-[11px] font-normal text-muted">
                      ·{' '}
                      {entry.changedBy
                        ? `${entry.changedBy.firstName} ${entry.changedBy.lastName}`
                        : 'System'}
                    </span>
                  </div>
                  {entry.reason && <p className="text-slate">{entry.reason}</p>}
                  <p className="text-[11px] text-muted">
                    {formatDateInBranchTz(entry.changedAt, tz, {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </Drawer>
  );
}
