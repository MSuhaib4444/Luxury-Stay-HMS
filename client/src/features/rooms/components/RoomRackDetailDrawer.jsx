import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, CalendarDays, Clock, Crown, Sparkles, UserCheck, Wrench } from 'lucide-react';
import {
  Badge,
  Button,
  Can,
  Drawer,
  Input,
  Skeleton,
  StatusPill,
  toast,
} from '../../../shared/components/index.js';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { formatDateInBranchTz } from '../../../shared/utils/format.js';
import { roomsApi } from '../api/roomsApi.js';
import { getAllowedClientTransitions, ROOM_TRANSITION_LABELS } from '../utils/roomTransitions.js';

export function RoomRackDetailDrawer({ room, timezone = 'UTC', open, onClose, onUpdated }) {
  const queryClient = useQueryClient();
  const role = useAuthStore((s) => s.role);
  const permissions = useAuthStore((s) => s.permissions);

  const [reason, setReason] = useState('');
  const [transitioningTo, setTransitioningTo] = useState(null);

  const [oooStart, setOooStart] = useState('');
  const [oooEnd, setOooEnd] = useState('');
  const [oooReason, setOooReason] = useState('');
  const [oooConflicts, setOooConflicts] = useState([]);
  const [savingOoo, setSavingOoo] = useState(false);
  const [cancellingId, setCancellingId] = useState(null);

  const roomId = room?._id;

  const { data: detailData } = useQuery({
    queryKey: ['room-detail', roomId],
    queryFn: () => roomsApi.getRoomById(roomId),
    enabled: Boolean(open && roomId),
  });

  const { data: historyData, isLoading: loadingHistory } = useQuery({
    queryKey: ['room-history', roomId],
    queryFn: () => roomsApi.getRoomHistory(roomId),
    enabled: Boolean(open && roomId),
  });

  if (!room) return null;

  const liveRoom = detailData?.room || room;
  const currentStatus = room.status || liveRoom.status;
  const currentBooking = detailData?.currentBooking ?? room.currentBooking ?? null;
  const nextBooking = detailData?.nextBooking ?? room.nextBooking ?? null;

  const allowedTransitions = getAllowedClientTransitions(currentStatus, role, permissions);
  const activeBlocks = (liveRoom.outOfOrderBlocks || []).filter((b) => b.status !== 'Cancelled');
  const timeline = historyData?.timeline || [];

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['room-rack'] });
    queryClient.invalidateQueries({ queryKey: ['room-detail', roomId] });
    queryClient.invalidateQueries({ queryKey: ['room-history', roomId] });
    queryClient.invalidateQueries({ queryKey: ['rooms-list'] });
    onUpdated?.();
  };

  const handleTransition = async (toStatus) => {
    setTransitioningTo(toStatus);
    try {
      await roomsApi.changeRoomStatus(roomId, {
        status: toStatus,
        reason: reason.trim(),
      });
      toast.success(`Room ${liveRoom.roomNumber} moved to ${toStatus}`);
      setReason('');
      refreshAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to transition room status');
    } finally {
      setTransitioningTo(null);
    }
  };

  const handleCreateOoo = async (e) => {
    e.preventDefault();
    setOooConflicts([]);
    setSavingOoo(true);
    try {
      await roomsApi.createOooBlock(roomId, {
        startDate: oooStart,
        endDate: oooEnd,
        reason: oooReason.trim(),
      });
      toast.success(`Out-of-order block scheduled for Room ${liveRoom.roomNumber}`);
      setOooStart('');
      setOooEnd('');
      setOooReason('');
      refreshAll();
    } catch (err) {
      const conflicts = err?.response?.data?.errors;
      if (Array.isArray(conflicts) && conflicts.length > 0 && conflicts[0]?.reference) {
        setOooConflicts(conflicts);
      }
      toast.error(err?.response?.data?.message || 'Could not create out-of-order block');
    } finally {
      setSavingOoo(false);
    }
  };

  const handleCancelOoo = async (blockId) => {
    setCancellingId(blockId);
    try {
      await roomsApi.cancelOooBlock(roomId, blockId);
      toast.success('Out-of-order block cancelled and inventory restored');
      refreshAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to cancel block');
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={`Room ${liveRoom.roomNumber}`}
      subtitle={`Floor ${liveRoom.floor}${liveRoom.wing ? ` • ${liveRoom.wing}` : ''} • ${liveRoom.roomType?.name || 'Suite'}`}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-line bg-white p-4">
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-wider text-muted">
              Operational Status
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill status={currentStatus} />
              {liveRoom.roomType?.bedConfig && (
                <Badge variant="neutral">{liveRoom.roomType.bedConfig}</Badge>
              )}
              {liveRoom.isAccessible && <Badge variant="info">Accessible</Badge>}
              {liveRoom.isSmoking && <Badge variant="warning">Smoking</Badge>}
            </div>
          </div>
          {liveRoom.connectingRooms?.length > 0 && (
            <div className="text-right text-xs text-slate">
              <span className="text-muted">Connects to: </span>
              <span className="font-semibold text-ink">
                {liveRoom.connectingRooms.map((c) => c.roomNumber || c).join(', ')}
              </span>
            </div>
          )}
        </div>

        <section className="space-y-3">
          <h3 className="font-serif text-lg font-medium text-ink">Permitted Status Actions</h3>

          {allowedTransitions.length === 0 ? (
            <p
              className="rounded-[var(--radius-control)] border border-line bg-ivory px-3.5 py-2.5 text-sm text-muted"
              data-testid="no-permitted-transitions"
            >
              No manual status transitions are available for your role ({role}) while the room is{' '}
              <span className="font-medium text-ink">{currentStatus}</span>.
            </p>
          ) : (
            <div className="space-y-3 rounded-[var(--radius-card)] border border-line bg-white p-4">
              <Input
                label="Transition Note (optional)"
                placeholder="e.g. Early arrival inspection complete"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              <div className="flex flex-wrap gap-2" data-testid="permitted-transitions-list">
                {allowedTransitions.map((targetStatus) => (
                  <Button
                    key={targetStatus}
                    size="sm"
                    variant={
                      targetStatus === 'Out of Order'
                        ? 'danger'
                        : targetStatus === 'Occupied' || targetStatus === 'Ready'
                          ? 'primary'
                          : 'secondary'
                    }
                    loading={transitioningTo === targetStatus}
                    disabled={Boolean(transitioningTo)}
                    data-testid={`transition-btn-${targetStatus}`}
                    onClick={() => handleTransition(targetStatus)}
                  >
                    {ROOM_TRANSITION_LABELS[targetStatus] || targetStatus}
                  </Button>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="space-y-3">
          <h3 className="font-serif text-lg font-medium text-ink">Guest Stay Schedule</h3>
          <div className="grid grid-cols-1 gap-3">
            <div className="rounded-[var(--radius-card)] border border-line bg-white p-3.5">
              <div className="flex items-center justify-between text-xs uppercase tracking-wider text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <UserCheck className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} /> Current Stay
                </span>
                {currentBooking && <StatusPill status={currentBooking.status} />}
              </div>
              {currentBooking ? (
                <div className="mt-2 space-y-1">
                  <p className="flex items-center gap-1.5 font-medium text-ink">
                    {currentBooking.guest
                      ? `${currentBooking.guest.firstName} ${currentBooking.guest.lastName}`
                      : 'Registered Guest'}
                    {currentBooking.guest?.isVip && (
                      <Crown className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                    )}
                  </p>
                  <p className="tabular-nums text-xs text-slate">
                    {currentBooking.reference} •{' '}
                    {formatDateInBranchTz(currentBooking.checkIn, timezone)} →{' '}
                    {formatDateInBranchTz(currentBooking.checkOut, timezone)}
                  </p>
                </div>
              ) : (
                <p className="mt-1.5 text-sm text-muted">
                  No guest currently checked into this room.
                </p>
              )}
            </div>

            <div className="rounded-[var(--radius-card)] border border-line bg-white p-3.5">
              <div className="flex items-center justify-between text-xs uppercase tracking-wider text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} /> Next Arrival
                </span>
                {nextBooking && <StatusPill status={nextBooking.status} />}
              </div>
              {nextBooking ? (
                <div className="mt-2 space-y-1">
                  <p className="flex items-center gap-1.5 font-medium text-ink">
                    {nextBooking.guest
                      ? `${nextBooking.guest.firstName} ${nextBooking.guest.lastName}`
                      : 'Upcoming Guest'}
                    {nextBooking.guest?.isVip && (
                      <Crown className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                    )}
                  </p>
                  <p className="tabular-nums text-xs text-slate">
                    {nextBooking.reference} • Arrives{' '}
                    {formatDateInBranchTz(nextBooking.checkIn, timezone)}
                  </p>
                </div>
              ) : (
                <p className="mt-1.5 text-sm text-muted">No upcoming arrival assigned.</p>
              )}
            </div>
          </div>
        </section>

        <section className="space-y-3">
          <h3 className="font-serif text-lg font-medium text-ink">Out-of-Order Blocks</h3>

          {activeBlocks.length > 0 && (
            <div className="space-y-2">
              {activeBlocks.map((block) => (
                <div
                  key={block._id}
                  className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border border-danger/30 bg-danger/5 px-3.5 py-2.5"
                >
                  <div>
                    <p className="tabular-nums text-xs font-semibold text-ink">
                      {formatDateInBranchTz(block.startDate, timezone)} →{' '}
                      {formatDateInBranchTz(block.endDate, timezone)}
                    </p>
                    <p className="text-xs text-slate">{block.reason}</p>
                  </div>
                  <Can permission="rooms.write">
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={cancellingId === block._id}
                      onClick={() => handleCancelOoo(block._id)}
                    >
                      Cancel
                    </Button>
                  </Can>
                </div>
              ))}
            </div>
          )}

          <Can permission="rooms.write">
            <form
              onSubmit={handleCreateOoo}
              className="space-y-3 rounded-[var(--radius-card)] border border-line bg-white p-4"
            >
              <p className="text-xs font-medium uppercase tracking-wider text-muted">
                Schedule Inventory Hold / Refurbishment Block
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  label="Start Date"
                  type="date"
                  required
                  value={oooStart}
                  onChange={(e) => setOooStart(e.target.value)}
                />
                <Input
                  label="End Date"
                  type="date"
                  required
                  value={oooEnd}
                  onChange={(e) => setOooEnd(e.target.value)}
                />
              </div>
              <Input
                label="Reason"
                required
                placeholder="e.g. Marble bathroom resealing"
                value={oooReason}
                onChange={(e) => setOooReason(e.target.value)}
              />

              {oooConflicts.length > 0 && (
                <div className="rounded-[var(--radius-control)] border border-danger/40 bg-danger/10 p-3 text-xs text-danger">
                  <p className="font-semibold">Conflicts with confirmed reservation(s):</p>
                  <ul className="mt-1 list-inside list-disc">
                    {oooConflicts.map((c) => (
                      <li key={c._id || c.reference}>
                        {c.reference} ({c.status})
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex justify-end">
                <Button type="submit" size="sm" variant="secondary" loading={savingOoo}>
                  <Ban className="h-3.5 w-3.5" strokeWidth={1.5} /> Place Block
                </Button>
              </div>
            </form>
          </Can>
        </section>

        <section className="space-y-3">
          <h3 className="font-serif text-lg font-medium text-ink">Room Activity Timeline</h3>
          {loadingHistory ? (
            <div className="space-y-2">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : timeline.length === 0 ? (
            <p className="text-sm text-muted">No historical transitions recorded yet.</p>
          ) : (
            <ol className="space-y-2.5">
              {timeline.slice(0, 12).map((item, idx) => (
                <li
                  key={`${item.type}-${item.timestamp}-${idx}`}
                  className="flex items-start gap-3 rounded-[var(--radius-control)] border border-line bg-white px-3.5 py-2.5 text-xs"
                >
                  <span className="mt-0.5 text-gold">
                    {item.type === 'maintenance' ? (
                      <Wrench className="h-3.5 w-3.5" strokeWidth={1.5} />
                    ) : item.type === 'stay' ? (
                      <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
                    ) : (
                      <Clock className="h-3.5 w-3.5" strokeWidth={1.5} />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-ink">{item.summary}</p>
                    {item.reason && <p className="text-slate">{item.reason}</p>}
                    <p className="mt-0.5 tabular-nums text-muted">
                      {formatDateInBranchTz(item.timestamp, timezone, {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </Drawer>
  );
}
