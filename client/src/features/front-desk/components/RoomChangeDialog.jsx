import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Button,
  Checkbox,
  Modal,
  Select,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { formatMoney } from '../../../shared/utils/format.js';
import { frontDeskApi } from '../api/frontDeskApi.js';

export function RoomChangeDialog({ open, booking, onClose, onCompleted }) {
  const { can } = usePermission();
  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  const branchId = booking?.branch?._id || booking?.branch || selectedBranchId;
  const currentRooms = useMemo(
    () => (booking?.lines || []).flatMap((l) => l.assignedRooms || []),
    [booking]
  );
  const [fromRoomId, setFromRoomId] = useState('');
  const [targetRoomId, setTargetRoomId] = useState('');
  const [complimentaryUpgrade, setComplimentaryUpgrade] = useState(false);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (open && booking) {
      setFromRoomId(currentRooms[0]?._id || currentRooms[0] || '');
      setTargetRoomId('');
      setComplimentaryUpgrade(false);
      setReason('');
      setErrorMsg('');
    }
  }, [open, booking, currentRooms]);

  const { data: roomsData } = useQuery({
    queryKey: ['front-desk-rooms', branchId],
    queryFn: () => frontDeskApi.listBranchRooms({ branchId }),
    enabled: Boolean(open && branchId),
  });

  const candidateRooms = (roomsData?.items || []).filter(
    (r) => ['Ready', 'Available'].includes(r.status) && String(r._id) !== String(fromRoomId)
  );

  const selectedTarget = candidateRooms.find((r) => String(r._id) === String(targetRoomId));
  const currentLine = (booking?.lines || []).find((l) =>
    (l.assignedRooms || []).some((r) => String(r._id || r) === String(fromRoomId))
  );
  const categoryDiffers =
    selectedTarget &&
    currentLine &&
    String(selectedTarget.roomType?._id || selectedTarget.roomType) !==
      String(currentLine.roomType?._id || currentLine.roomType);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (!targetRoomId) {
      setErrorMsg('Please select a Ready or Available destination room.');
      return;
    }
    if (!reason.trim() || reason.trim().length < 2) {
      setErrorMsg('Please provide a reason for the room transfer.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await frontDeskApi.roomChange(booking._id, {
        fromRoomId: fromRoomId || undefined,
        targetRoomId,
        complimentaryUpgrade,
        reason: reason.trim(),
      });
      toast.success(
        `Transferred room${res.priceDeltaMinor ? ` (folio adjustment ${formatMoney(res.priceDeltaMinor, booking.priceSnapshot?.currency || 'USD')})` : ''}. Housekeeping notified for both rooms.`
      );
      onCompleted?.(res);
      onClose?.();
    } catch (err) {
      setErrorMsg(err?.response?.data?.message || 'Unable to complete room change.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="In-House Room Change"
      subtitle={booking ? `Reservation ${booking.reference}` : undefined}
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

        {currentRooms.length > 1 && (
          <Select
            label="Current Room to Vacate"
            value={fromRoomId}
            onChange={(e) => setFromRoomId(e.target.value)}
            options={currentRooms.map((r) => ({
              value: String(r._id || r),
              label: `Room ${r.roomNumber || r}`,
            }))}
          />
        )}

        <Select
          label="Destination Room (Ready / Available only)"
          required
          value={targetRoomId}
          onChange={(e) => setTargetRoomId(e.target.value)}
          data-testid="room-change-target-select"
          placeholder={candidateRooms.length ? 'Choose a room' : 'No Ready/Available rooms'}
          options={candidateRooms.map((r) => ({
            value: String(r._id),
            label: `Room ${r.roomNumber} · Floor ${r.floor} (${r.roomType?.name || 'Suite'} — ${r.status})`,
          }))}
        />

        {categoryDiffers && (
          <div className="rounded-[var(--radius-control)] border border-gold/50 bg-sand/50 p-3 text-xs text-ink">
            Moving to <strong>{selectedTarget.roomType?.name}</strong> re-prices remaining nights
            automatically on the guest folio unless marked as a complimentary upgrade.
          </div>
        )}

        {categoryDiffers && can('billing.override') && (
          <Checkbox
            label="Complimentary upgrade (waive category rate difference)"
            checked={complimentaryUpgrade}
            onChange={(e) => setComplimentaryUpgrade(e.target.checked)}
          />
        )}

        <Textarea
          label="Reason & Folio Note"
          required
          placeholder="e.g. Guest requested higher floor overlooking lake"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          data-testid="room-change-reason"
        />

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting} data-testid="room-change-submit">
            Transfer Room
          </Button>
        </div>
      </form>
    </Modal>
  );
}
