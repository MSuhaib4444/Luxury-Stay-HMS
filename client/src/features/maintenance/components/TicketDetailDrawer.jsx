import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  MessageSquare,
  ShieldAlert,
  UserCheck,
  Wand2,
  Wrench,
} from 'lucide-react';
import {
  Badge,
  Button,
  Drawer,
  Input,
  Select,
  StatusPill,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { maintenanceApi } from '../api/maintenanceApi.js';
import { SlaCountdownChip } from './SlaCountdownChip.jsx';

const ALLOWED_TRANSITIONS = {
  New: ['Assigned', 'In Progress', 'Closed'],
  Open: ['Assigned', 'In Progress', 'Closed'],
  Assigned: ['In Progress', 'Waiting for Parts', 'Resolved', 'Closed'],
  'In Progress': ['Waiting for Parts', 'Resolved', 'Assigned'],
  'Waiting for Parts': ['In Progress', 'Assigned', 'Resolved'],
  'Waiting Parts': ['In Progress', 'Assigned', 'Resolved'],
  Resolved: ['Verified', 'Reopened', 'Closed'],
  Verified: ['Closed', 'Reopened'],
  Closed: ['Reopened'],
  Reopened: ['Assigned', 'In Progress', 'Closed'],
};

export function TicketDetailDrawer({
  ticket,
  open,
  onClose,
  canAssign = false,
  canVerify = false,
  canWrite = false,
  onRefresh,
}) {
  const effectiveCanAssign = canAssign || canVerify;
  const [techSuggestions, setTechSuggestions] = useState([]);
  const [selectedTech, setSelectedTech] = useState('');
  const [impactForm, setImpactForm] = useState({
    roomImpact: 'None',
    expectedReturnDate: '',
  });
  const [commentBody, setCommentBody] = useState('');
  const [workForm, setWorkForm] = useState({
    summary: '',
    minutesSpent: 30,
    partsText: '',
    costDollars: '0.00',
  });
  const [transitionReason, setTransitionReason] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!ticket) return;
    setSelectedTech(ticket.assignedTo?._id || '');
    setImpactForm({
      roomImpact: ticket.roomImpact || 'None',
      expectedReturnDate: ticket.expectedReturnDate
        ? new Date(ticket.expectedReturnDate).toISOString().slice(0, 10)
        : '',
    });

    if (effectiveCanAssign) {
      maintenanceApi
        .suggestTechnicians({
          branchId: ticket.branch,
          category: ticket.category,
        })
        .then((data) => setTechSuggestions(data?.items || []))
        .catch(() => setTechSuggestions([]));
    }
  }, [effectiveCanAssign, ticket]);

  if (!ticket) return null;

  const allowedNext = (ALLOWED_TRANSITIONS[ticket.status] || []).filter((nextStatus) => {
    if (['Verified', 'Closed'].includes(nextStatus) && !canVerify) return false;
    return canWrite;
  });

  const handleAssign = async (autoAssign = false) => {
    setBusy(true);
    try {
      await maintenanceApi.assignTicket(ticket._id, {
        assignedTo: autoAssign ? null : selectedTech || null,
        autoAssign,
      });
      toast.success(
        autoAssign ? 'Assigned recommended technician' : 'Technician assignment updated'
      );
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Assignment failed');
    } finally {
      setBusy(false);
    }
  };

  const handleTransition = async (toStatus) => {
    setBusy(true);
    try {
      await maintenanceApi.transitionTicket(ticket._id, {
        toStatus,
        reason: transitionReason,
      });
      toast.success(
        toStatus === 'Verified'
          ? `Ticket ${ticket.ticketNumber} verified — room returned to housekeeping`
          : `Ticket moved to ${toStatus}`
      );
      setTransitionReason('');
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Status transition failed');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyImpact = async () => {
    setBusy(true);
    try {
      const res = await maintenanceApi.applyRoomImpact(ticket._id, {
        roomImpact: impactForm.roomImpact,
        expectedReturnDate: impactForm.expectedReturnDate || null,
      });
      if (res.conflicts?.length) {
        toast.warning(
          `Room set to ${impactForm.roomImpact} with ${res.conflicts.length} booking conflict(s) flagged`
        );
      } else {
        toast.success(`Room impact set to ${impactForm.roomImpact}`);
      }
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to apply room impact');
    } finally {
      setBusy(false);
    }
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!commentBody.trim()) return;
    setBusy(true);
    try {
      await maintenanceApi.addComment(ticket._id, commentBody);
      setCommentBody('');
      toast.success('Comment posted');
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Comment failed');
    } finally {
      setBusy(false);
    }
  };

  const handleAddWorkLog = async (e) => {
    e.preventDefault();
    if (!workForm.summary.trim()) return;
    setBusy(true);
    try {
      const partsUsed = workForm.partsText
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean)
        .map((name) => ({ name, quantity: 1 }));
      const costMinor = Math.max(0, Math.round(Number(workForm.costDollars || 0) * 100));

      await maintenanceApi.addWorkLog(ticket._id, {
        summary: workForm.summary,
        minutesSpent: Number(workForm.minutesSpent || 15),
        partsUsed,
        costMinor,
      });
      setWorkForm({ summary: '', minutesSpent: 30, partsText: '', costDollars: '0.00' });
      toast.success('Work log added');
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to record work log');
    } finally {
      setBusy(false);
    }
  };

  const handlePhotoUpload = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    setBusy(true);
    try {
      await maintenanceApi.uploadPhotos(ticket._id, files);
      toast.success(`${files.length} photo(s) uploaded`);
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Upload failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={`${ticket.ticketNumber} — ${ticket.title}`}
      size="xl"
    >
      <div className="space-y-6" data-testid="ticket-detail-drawer">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-input)] border border-line bg-white p-3.5">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill status={ticket.status} />
              <SlaCountdownChip ticket={ticket} />
              <Badge variant="gold">{ticket.category}</Badge>
              <Badge variant={ticket.priority === 'Urgent' ? 'danger' : 'neutral'}>
                {ticket.priority}
              </Badge>
            </div>
            <p className="text-xs text-slate">
              {ticket.room?.roomNumber
                ? `Room ${ticket.room.roomNumber} (Status: ${ticket.room.status})`
                : ticket.location || 'Common Facility'}{' '}
              • Reported by{' '}
              {ticket.reportedBy
                ? `${ticket.reportedBy.firstName} ${ticket.reportedBy.lastName || ''}`
                : 'System'}
            </p>
          </div>
          <div className="text-right text-xs text-slate">
            <p>
              Total Time: <strong className="text-ink">{ticket.totalMinutesSpent || 0} min</strong>
            </p>
            <p>
              Total Cost:{' '}
              <strong className="text-ink">
                ${(Number(ticket.totalCostMinor || 0) / 100).toFixed(2)}
              </strong>
            </p>
          </div>
        </div>

        <p className="text-sm leading-relaxed text-ink">{ticket.description}</p>

        {ticket.conflictingBookingsSnapshot?.length > 0 && (
          <div
            className="rounded-[var(--radius-input)] border border-danger/35 bg-danger/10 p-3.5 text-sm"
            data-testid="maint-booking-conflicts"
          >
            <p className="flex items-center gap-1.5 font-semibold text-danger">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              Booking Conflicts Detected — Guest Relocation Advised
            </p>
            <ul className="mt-2 space-y-1.5 text-xs text-ink">
              {ticket.conflictingBookingsSnapshot.map((c, idx) => (
                <li key={idx}>
                  • <strong>{c.reference}</strong> ({c.guestName}) —{' '}
                  {c.suggestedRoomNumber
                    ? `Suggested relocation: Room ${c.suggestedRoomNumber}`
                    : 'Manual room check required'}
                </li>
              ))}
            </ul>
          </div>
        )}

        {(canWrite || canVerify || effectiveCanAssign) && (
          <div className="space-y-3 rounded-[var(--radius-card)] border border-line bg-white p-4">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">
              Workflow &amp; Assignment
            </h4>

            {effectiveCanAssign && (
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-[220px] flex-1">
                  <Select
                    label="Assign Technician (ranked by category & workload)"
                    placeholder="Unassigned"
                    value={selectedTech}
                    onChange={(e) => setSelectedTech(e.target.value)}
                    options={techSuggestions.map((t) => ({
                      value: t._id,
                      label: `${t.firstName} ${t.lastName}${t.isSpecialtyMatch ? ' ★ Specialty' : ''} (${t.openWorkload} open)${t.recommended ? ' [Recommended]' : ''}`,
                    }))}
                    data-testid="ticket-assign-select"
                  />
                </div>
                <Button
                  type="button"
                  size="sm"
                  loading={busy}
                  onClick={() => handleAssign(false)}
                  data-testid="ticket-assign-btn"
                >
                  <UserCheck className="h-3.5 w-3.5" /> Assign
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  loading={busy}
                  onClick={() => handleAssign(true)}
                  data-testid="ticket-auto-assign-btn"
                >
                  <Wand2 className="h-3.5 w-3.5" /> Auto-Suggest
                </Button>
              </div>
            )}

            {allowedNext.length > 0 && (
              <div className="space-y-2 border-t border-line pt-3">
                <Input
                  label="Transition / Verification Note (optional)"
                  placeholder="Add note for audit timeline..."
                  value={transitionReason}
                  onChange={(e) => setTransitionReason(e.target.value)}
                />
                <div className="flex flex-wrap gap-2">
                  {allowedNext.map((st) => (
                    <Button
                      key={st}
                      type="button"
                      size="sm"
                      variant={st === 'Verified' || st === 'Resolved' ? 'primary' : 'secondary'}
                      loading={busy}
                      onClick={() => handleTransition(st)}
                      data-testid={`ticket-transition-${st}`}
                    >
                      {st === 'Verified' && <CheckCircle2 className="h-3.5 w-3.5" />}
                      Move to {st}
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {canWrite && ticket.room && (
          <div className="space-y-3 rounded-[var(--radius-card)] border border-line bg-white p-4">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">
                Room Impact &amp; Out-of-Order Block
              </h4>
              <Badge variant={ticket.roomImpact === 'Out of Order' ? 'danger' : 'neutral'}>
                Current: {ticket.roomImpact || 'None'}
              </Badge>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Select
                label="Room Impact"
                value={impactForm.roomImpact}
                onChange={(e) => setImpactForm((f) => ({ ...f, roomImpact: e.target.value }))}
                options={[
                  { value: 'None', label: 'None (Release to HK)' },
                  { value: 'Maintenance', label: 'Maintenance' },
                  { value: 'Out of Order', label: 'Out of Order' },
                ]}
                data-testid="drawer-room-impact-select"
              />
              <Input
                label="Expected Return Date"
                type="date"
                value={impactForm.expectedReturnDate}
                onChange={(e) =>
                  setImpactForm((f) => ({ ...f, expectedReturnDate: e.target.value }))
                }
                data-testid="drawer-return-date"
              />
              <div className="flex items-end">
                <Button
                  type="button"
                  size="sm"
                  loading={busy}
                  onClick={handleApplyImpact}
                  data-testid="drawer-apply-impact-btn"
                  className="w-full"
                >
                  Apply Impact
                </Button>
              </div>
            </div>
          </div>
        )}

        <div className="space-y-2 rounded-[var(--radius-card)] border border-line bg-white p-4">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">
              Attachments ({ticket.photos?.length || 0})
            </h4>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-input)] border border-line bg-ivory px-3 py-1.5 text-xs font-medium text-ink hover:bg-sand">
              <Camera className="h-3.5 w-3.5 text-gold" />
              Add Photos
              <input
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                onChange={(e) => handlePhotoUpload(e.target.files)}
              />
            </label>
          </div>
          {ticket.photos?.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {ticket.photos.map((p, i) => (
                <img
                  key={`${p.url}-${i}`}
                  src={p.url}
                  alt={`Ticket ${ticket.ticketNumber} photo ${i + 1}`}
                  className="h-20 w-20 rounded border border-line object-cover"
                />
              ))}
            </div>
          )}
        </div>

        {canWrite && (
          <div className="space-y-3 rounded-[var(--radius-card)] border border-line bg-white p-4">
            <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
              <Wrench className="h-3.5 w-3.5 text-gold" />
              Work Log, Parts &amp; Cost
            </h4>
            {ticket.workLog?.length > 0 && (
              <ul className="divide-y divide-line text-sm">
                {ticket.workLog.map((w, idx) => (
                  <li key={idx} className="py-2">
                    <div className="flex items-center justify-between font-medium text-ink">
                      <span>{w.summary}</span>
                      <span className="tabular-nums text-xs text-slate">
                        {w.minutesSpent}m • ${(Number(w.costMinor || 0) / 100).toFixed(2)}
                      </span>
                    </div>
                    {w.partsUsed?.length > 0 && (
                      <p className="text-xs text-slate">
                        Parts: {w.partsUsed.map((p) => `${p.name} (x${p.quantity})`).join(', ')}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}

            <form onSubmit={handleAddWorkLog} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Input
                label="Work Done"
                required
                placeholder="e.g. Replaced compressor capacitor"
                value={workForm.summary}
                onChange={(e) => setWorkForm((f) => ({ ...f, summary: e.target.value }))}
                data-testid="worklog-summary"
              />
              <Input
                label="Parts Used (comma separated)"
                placeholder="e.g. 45uF Capacitor, Copper Seal"
                value={workForm.partsText}
                onChange={(e) => setWorkForm((f) => ({ ...f, partsText: e.target.value }))}
              />
              <Input
                label="Minutes Spent"
                type="number"
                min="1"
                value={workForm.minutesSpent}
                onChange={(e) => setWorkForm((f) => ({ ...f, minutesSpent: e.target.value }))}
                data-testid="worklog-minutes"
              />
              <Input
                label="Parts / Labor Cost ($)"
                type="number"
                step="0.01"
                min="0"
                value={workForm.costDollars}
                onChange={(e) => setWorkForm((f) => ({ ...f, costDollars: e.target.value }))}
                data-testid="worklog-cost"
              />
              <div className="sm:col-span-2 flex justify-end">
                <Button type="submit" size="sm" loading={busy} data-testid="worklog-submit">
                  Record Work Log
                </Button>
              </div>
            </form>
          </div>
        )}

        <div className="space-y-3 rounded-[var(--radius-card)] border border-line bg-white p-4">
          <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
            <MessageSquare className="h-3.5 w-3.5 text-gold" />
            Comments ({ticket.comments?.length || 0})
          </h4>
          {ticket.comments?.length > 0 && (
            <ul className="space-y-2 text-sm">
              {ticket.comments.map((c, idx) => (
                <li key={idx} className="rounded border border-line bg-ivory p-2.5">
                  <p className="text-xs font-semibold text-ink">
                    {c.author ? `${c.author.firstName} ${c.author.lastName || ''}` : 'User'}{' '}
                    <span className="font-normal text-muted">
                      • {new Date(c.createdAt).toLocaleString()}
                    </span>
                  </p>
                  <p className="mt-1 text-ink">{c.body}</p>
                </li>
              ))}
            </ul>
          )}
          <form onSubmit={handleAddComment} className="space-y-2">
            <Textarea
              rows={2}
              placeholder="Add an update or comment..."
              value={commentBody}
              onChange={(e) => setCommentBody(e.target.value)}
              data-testid="ticket-comment-input"
            />
            <div className="flex justify-end">
              <Button type="submit" size="sm" loading={busy} data-testid="ticket-comment-submit">
                Post Comment
              </Button>
            </div>
          </form>
        </div>

        {ticket.statusHistory?.length > 0 && (
          <div className="space-y-2 rounded-[var(--radius-card)] border border-line bg-white p-4">
            <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
              <AlertTriangle className="h-3.5 w-3.5 text-gold" />
              Lifecycle Timeline
            </h4>
            <ul className="space-y-1.5 text-xs text-slate">
              {ticket.statusHistory.map((h, idx) => (
                <li key={idx}>
                  <strong className="text-ink">{h.toStatus}</strong>
                  {h.fromStatus ? ` (from ${h.fromStatus})` : ''} —{' '}
                  {h.changedBy
                    ? `${h.changedBy.firstName} ${h.changedBy.lastName || ''}`
                    : 'System'}
                  {h.reason ? ` • "${h.reason}"` : ''}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Drawer>
  );
}
