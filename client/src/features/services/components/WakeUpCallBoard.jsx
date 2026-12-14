import { useState } from 'react';
import { AlarmClock, BellRing, Check, Plus, XCircle } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  Input,
  Modal,
  Select,
  StatusPill,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { servicesApi } from '../api/servicesApi.js';

export function WakeUpCallBoard({
  calls = [],
  rooms = [],
  branchId,
  canManage = false,
  onRefresh,
  compact = false,
}) {
  const [openAdd, setOpenAdd] = useState(false);
  const [form, setForm] = useState({
    roomId: '',
    scheduledAt: '',
    recurrence: 'Once',
    notes: '',
  });
  const [busy, setBusy] = useState(false);
  const occupiedRooms = rooms.filter((r) => r.status === 'Occupied');

  const handleSchedule = async (e) => {
    e.preventDefault();
    if (!form.roomId || !form.scheduledAt) {
      toast.error('Room and wake-up time are required');
      return;
    }
    setBusy(true);
    try {
      await servicesApi.scheduleWakeUpCall({
        roomId: form.roomId,
        scheduledAt: new Date(form.scheduledAt).toISOString(),
        recurrence: form.recurrence,
        notes: form.notes,
      });
      toast.success('Wake-up call scheduled');
      setOpenAdd(false);
      setForm({ roomId: '', scheduledAt: '', recurrence: 'Once', notes: '' });
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to schedule wake-up call');
    } finally {
      setBusy(false);
    }
  };

  const handleStatus = async (call, status) => {
    setBusy(true);
    try {
      await servicesApi.updateWakeUpStatus(call._id, { status });
      toast.success(`Wake-up call marked ${status}`);
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to update wake-up call');
    } finally {
      setBusy(false);
    }
  };

  const handleProcessDue = async () => {
    setBusy(true);
    try {
      const res = await servicesApi.processDueWakeUpCalls({ branchId });
      toast.info(`${res.surfacedCount} due wake-up call(s) surfaced`);
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Scan failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3" data-testid="wakeup-call-board">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <AlarmClock className="h-4 w-4 text-gold" />
          <span className="text-sm font-medium text-ink">
            Wake-Up Call Dispatch (
            {calls.filter((c) => ['Scheduled', 'Due'].includes(c.status)).length} active)
          </span>
        </div>
        {canManage && (
          <div className="flex items-center gap-1.5">
            {!compact && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                loading={busy}
                onClick={handleProcessDue}
                data-testid="wakeup-process-due-btn"
              >
                <BellRing className="h-3.5 w-3.5" /> Check Due
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              onClick={() => setOpenAdd(true)}
              data-testid="wakeup-add-btn"
            >
              <Plus className="h-3.5 w-3.5" /> Schedule Call
            </Button>
          </div>
        )}
      </div>

      {calls.length === 0 ? (
        <p className="rounded-[var(--radius-input)] border border-line bg-ivory/60 py-6 text-center text-xs text-muted">
          No wake-up calls scheduled.
        </p>
      ) : (
        <div className="space-y-2">
          {calls.map((call) => (
            <Card
              key={call._id}
              data-testid={`wakeup-row-${call.room?.roomNumber || call._id}`}
              className={
                call.status === 'Due' ? 'border-danger/50 bg-danger/5' : 'border-line bg-white'
              }
            >
              <CardBody className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-ink">
                      Room {call.room?.roomNumber || '-'}
                    </span>
                    <StatusPill status={call.status} />
                    {call.recurrence !== 'Once' && <Badge variant="gold">{call.recurrence}</Badge>}
                  </div>
                  <p className="text-xs text-slate">
                    {new Date(call.scheduledAt).toLocaleString()} •{' '}
                    {call.guest ? `${call.guest.firstName} ${call.guest.lastName}` : 'Guest'}
                    {call.notes ? ` • ${call.notes}` : ''}
                  </p>
                </div>

                {canManage && ['Scheduled', 'Due'].includes(call.status) && (
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy}
                      onClick={() => handleStatus(call, 'Completed')}
                      data-testid={`wakeup-done-${call.room?.roomNumber || call._id}`}
                    >
                      <Check className="h-3.5 w-3.5" /> Done
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => handleStatus(call, 'Missed')}
                    >
                      <XCircle className="h-3.5 w-3.5 text-danger" /> Missed
                    </Button>
                  </div>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      <Modal open={openAdd} onClose={() => setOpenAdd(false)} title="Schedule Guest Wake-Up Call">
        <form onSubmit={handleSchedule} className="space-y-4">
          <Select
            label="Occupied Room"
            required
            placeholder={
              occupiedRooms.length > 0 ? 'Select occupied room' : 'No occupied rooms in-house'
            }
            value={form.roomId}
            onChange={(e) => setForm((f) => ({ ...f, roomId: e.target.value }))}
            options={occupiedRooms.map((r) => ({
              value: r._id,
              label: `Room ${r.roomNumber} (${r.status})`,
            }))}
            data-testid="wakeup-room-select"
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Wake-Up Date & Time"
              type="datetime-local"
              required
              value={form.scheduledAt}
              onChange={(e) => setForm((f) => ({ ...f, scheduledAt: e.target.value }))}
              data-testid="wakeup-time-input"
            />
            <Select
              label="Recurrence"
              value={form.recurrence}
              onChange={(e) => setForm((f) => ({ ...f, recurrence: e.target.value }))}
              options={[
                { value: 'Once', label: 'Once' },
                { value: 'Daily', label: 'Daily during stay' },
                { value: 'Weekdays', label: 'Weekdays only' },
              ]}
            />
          </div>
          <Textarea
            label="Notes (coffee/newspaper prompt)"
            rows={2}
            value={form.notes}
            onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setOpenAdd(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={busy} data-testid="wakeup-submit-btn">
              Schedule Wake-Up Call
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
