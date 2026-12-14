import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellOff,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Play,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  Checkbox,
  EmptyState,
  Input,
  Modal,
  Select,
  StatusPill,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { housekeepingApi } from '../api/housekeepingApi.js';

function formatElapsed(startedAt, nowMs) {
  if (!startedAt) return '00:00';
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(startedAt).getTime()) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

function priorityBadgeVariant(tag, priority) {
  if (tag === 'VIPArrival' || priority === 'Urgent') return 'danger';
  if (tag === 'EarlyCheckIn' || tag === 'MakeUpRoom' || priority === 'High') return 'gold';
  if (tag === 'Checkout') return 'navy';
  return 'neutral';
}

function priorityTagLabel(tag) {
  switch (tag) {
    case 'VIPArrival':
      return 'VIP Arrival';
    case 'EarlyCheckIn':
      return 'Early Check-In';
    case 'MakeUpRoom':
      return 'Make Up Room';
    case 'Checkout':
      return 'Checkout Room';
    default:
      return 'Standard';
  }
}

export function HousekeeperMobileView({ tasks = [], onRefresh, isLoading = false }) {
  const [filter, setFilter] = useState('active');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busyTaskId, setBusyTaskId] = useState(null);
  const [issueTask, setIssueTask] = useState(null);
  const [issueForm, setIssueForm] = useState({
    title: '',
    description: '',
    category: 'General',
    severity: 'Moderate',
    roomOutOfOrder: false,
    files: [],
  });
  const [submittingIssue, setSubmittingIssue] = useState(false);

  const hasRunningTask = tasks.some((t) => t.status === 'In Progress');

  useEffect(() => {
    if (!hasRunningTask) return undefined;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hasRunningTask]);

  const filteredTasks = useMemo(() => {
    if (filter === 'active') {
      return tasks.filter((t) =>
        ['Pending', 'Assigned', 'In Progress', 'Rejected'].includes(t.status)
      );
    }
    if (filter === 'completed') {
      return tasks.filter((t) => ['Completed', 'Inspected'].includes(t.status));
    }
    return tasks;
  }, [filter, tasks]);

  const handleStart = async (task) => {
    setBusyTaskId(task._id);
    try {
      await housekeepingApi.startTask(task._id);
      toast.success(`Started Room ${task.room?.roomNumber || ''} — Cleaning`);
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to start task');
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleToggleChecklist = async (task, index, nextChecked) => {
    try {
      await housekeepingApi.updateProgress(task._id, {
        checklist: [{ index, checked: nextChecked }],
      });
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to save checklist item');
    }
  };

  const handleFinish = async (task) => {
    setBusyTaskId(task._id);
    try {
      await housekeepingApi.finishTask(task._id);
      toast.success(`Room ${task.room?.roomNumber || ''} finished and queued for inspection`);
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Complete required checklist items first');
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleSkipDnd = async (task) => {
    setBusyTaskId(task._id);
    try {
      await housekeepingApi.skipDnd(task._id, {
        reason: 'Do Not Disturb sign active on room door',
      });
      toast.info(`Room ${task.room?.roomNumber || ''} skipped (Do Not Disturb)`);
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to skip room');
    } finally {
      setBusyTaskId(null);
    }
  };

  const handlePhotoUpload = async (task, fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    setBusyTaskId(task._id);
    try {
      await housekeepingApi.uploadPhotos(task._id, files);
      toast.success(`${files.length} photo(s) uploaded`);
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Photo upload failed');
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleSubmitIssue = async (e) => {
    e.preventDefault();
    if (!issueTask) return;
    setSubmittingIssue(true);
    try {
      const res = await housekeepingApi.reportIssue(issueTask._id, issueForm);
      toast.success(`Ticket ${res.ticket?.ticketNumber || ''} drafted`);
      setIssueTask(null);
      setIssueForm({
        title: '',
        description: '',
        category: 'General',
        severity: 'Moderate',
        roomOutOfOrder: false,
        files: [],
      });
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to submit issue');
    } finally {
      setSubmittingIssue(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4" data-testid="housekeeper-mobile-view">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-card)] border border-line bg-white p-3">
        <div className="flex flex-wrap gap-2">
          {[
            {
              id: 'active',
              label: `Active (${tasks.filter((t) => ['Pending', 'Assigned', 'In Progress', 'Rejected'].includes(t.status)).length})`,
            },
            {
              id: 'completed',
              label: `Completed (${tasks.filter((t) => ['Completed', 'Inspected'].includes(t.status)).length})`,
            },
            { id: 'all', label: `All (${tasks.length})` },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              data-testid={`hk-filter-${opt.id}`}
              className={`min-h-[44px] rounded-[var(--radius-input)] border px-3.5 py-2 text-sm font-medium transition-colors ${
                filter === opt.id
                  ? 'border-ink bg-ink text-ivory'
                  : 'border-line bg-ivory text-ink hover:bg-sand'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          <div className="h-40 animate-pulse rounded-[var(--radius-card)] border border-line bg-sand/60" />
          <div className="h-40 animate-pulse rounded-[var(--radius-card)] border border-line bg-sand/60" />
        </div>
      ) : filteredTasks.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title="No housekeeping tasks in this queue"
          description="Assigned priority rooms appear here immediately."
        />
      ) : (
        <div className="space-y-4">
          {filteredTasks.map((task) => {
            const roomNum = task.room?.roomNumber || 'Room';
            const roomType = task.room?.roomType?.name || '';
            const roomStatus = task.room?.status || 'Dirty';
            const isDnd = Boolean(task.room?.doNotDisturb || task.dndSkipped);
            const checkedCount = (task.checklist || []).filter((c) => c.checked).length;
            const totalChecklist = (task.checklist || []).length;
            const canStart = ['Pending', 'Assigned', 'Rejected', 'Rework'].includes(task.status);
            const isInProgress = task.status === 'In Progress';
            const isBusy = busyTaskId === task._id;

            return (
              <Card
                key={task._id}
                data-testid={`hk-task-card-${roomNum}`}
                className="overflow-hidden border-line bg-white"
              >
                <CardBody className="space-y-4 p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-serif text-2xl font-semibold text-ink">
                          Room {roomNum}
                        </span>
                        <StatusPill status={roomStatus} />
                        <StatusPill status={task.status} />
                      </div>
                      <p className="mt-1 text-sm text-slate">
                        Floor {task.floor ?? task.room?.floor ?? '-'}{' '}
                        {roomType ? `• ${roomType}` : ''} • {task.taskType}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant={priorityBadgeVariant(task.priorityTag, task.priority)}>
                        {priorityTagLabel(task.priorityTag)}
                      </Badge>
                    </div>
                  </div>

                  {task.rejectionCount > 0 && (
                    <div
                      className="rounded-[var(--radius-input)] border border-danger/35 bg-danger/10 p-3 text-sm text-danger"
                      data-testid={`hk-rejection-banner-${roomNum}`}
                    >
                      <p className="font-semibold flex items-center gap-1.5">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        Sent back ({task.rejectionCount}x)
                      </p>
                      {task.inspectionNotes && (
                        <p className="mt-1 text-ink">{task.inspectionNotes}</p>
                      )}
                    </div>
                  )}

                  {isDnd && (
                    <div className="flex items-center gap-2 rounded-[var(--radius-input)] border border-warning/40 bg-warning/10 p-3 text-sm text-ink">
                      <BellOff className="h-4 w-4 text-warning shrink-0" />
                      <span>
                        {task.dndSkipped
                          ? `Skipped (DND): ${task.dndSkippedReason}`
                          : 'Do Not Disturb active on room'}
                      </span>
                    </div>
                  )}

                  {isInProgress && (
                    <div className="flex items-center justify-between rounded-[var(--radius-input)] border border-gold/40 bg-ivory px-3.5 py-2.5">
                      <span className="flex items-center gap-2 text-sm font-medium text-ink">
                        <Clock className="h-4 w-4 text-gold" />
                        Cleaning Timer
                      </span>
                      <span
                        className="tabular-nums font-mono text-base font-semibold text-ink"
                        data-testid={`hk-timer-${roomNum}`}
                      >
                        {formatElapsed(task.startedAt, nowMs)}
                      </span>
                    </div>
                  )}

                  {task.actualMinutes > 0 && ['Completed', 'Inspected'].includes(task.status) && (
                    <p className="text-sm text-slate">
                      Completed in <strong className="text-ink">{task.actualMinutes} min</strong>
                    </p>
                  )}

                  {totalChecklist > 0 && (
                    <div className="space-y-2 rounded-[var(--radius-input)] border border-line bg-ivory/60 p-3">
                      <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted">
                        <span>
                          Checklist ({checkedCount}/{totalChecklist})
                        </span>
                        <span>Tap items to confirm</span>
                      </div>
                      <div className="space-y-1.5">
                        {task.checklist.map((item, idx) => (
                          <button
                            key={`${item.label}-${idx}`}
                            type="button"
                            disabled={!isInProgress}
                            onClick={() => handleToggleChecklist(task, idx, !item.checked)}
                            data-testid={`hk-check-${roomNum}-${idx}`}
                            className={`flex min-h-[44px] w-full items-center gap-3 rounded-[var(--radius-input)] border px-3 py-2 text-left text-sm transition-colors ${
                              item.checked
                                ? 'border-success/40 bg-success/10 text-ink'
                                : 'border-line bg-white text-ink'
                            } ${!isInProgress ? 'opacity-70 cursor-not-allowed' : 'hover:border-gold'}`}
                          >
                            <span
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                                item.checked
                                  ? 'border-success bg-success text-ivory'
                                  : 'border-slate/40 bg-white'
                              }`}
                            >
                              {item.checked && <Check className="h-3.5 w-3.5" />}
                            </span>
                            <span
                              className={
                                item.checked ? 'line-through text-slate' : 'font-medium text-ink'
                              }
                            >
                              {item.label}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {task.photos?.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {task.photos.map((p, i) => (
                        <img
                          key={`${p.url}-${i}`}
                          src={p.url}
                          alt={`Room ${roomNum} evidence ${i + 1}`}
                          className="h-14 w-14 rounded border border-line object-cover"
                        />
                      ))}
                    </div>
                  )}

                  {task.maintenanceTickets?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {task.maintenanceTickets.map((mt) => (
                        <Badge key={mt._id} variant="warning">
                          <Wrench className="h-3 w-3" />
                          {mt.ticketNumber}: {mt.title}
                        </Badge>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {canStart && (
                      <Button
                        type="button"
                        onClick={() => handleStart(task)}
                        loading={isBusy}
                        data-testid={`hk-start-${roomNum}`}
                        className="min-h-[48px] w-full justify-center text-base"
                      >
                        <Play className="h-4 w-4" />
                        Start Cleaning
                      </Button>
                    )}

                    {isInProgress && (
                      <Button
                        type="button"
                        onClick={() => handleFinish(task)}
                        loading={isBusy}
                        data-testid={`hk-finish-${roomNum}`}
                        className="min-h-[48px] w-full justify-center text-base"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Finish Task
                      </Button>
                    )}

                    {['Pending', 'Assigned', 'In Progress', 'Rejected'].includes(task.status) && (
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={isBusy}
                        onClick={() => handleSkipDnd(task)}
                        data-testid={`hk-dnd-skip-${roomNum}`}
                        className="min-h-[48px] w-full justify-center"
                      >
                        <BellOff className="h-4 w-4" />
                        Skip (DND)
                      </Button>
                    )}

                    <label className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-input)] border border-line bg-ivory px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-sand">
                      <Camera className="h-4 w-4 text-gold" />
                      <span>Add Photo</span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        multiple
                        className="sr-only"
                        onChange={(e) => handlePhotoUpload(task, e.target.files)}
                      />
                    </label>

                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setIssueTask(task)}
                      data-testid={`hk-report-issue-${roomNum}`}
                      className="min-h-[48px] w-full justify-center border border-line"
                    >
                      <Wrench className="h-4 w-4 text-warning" />
                      Report Issue
                    </Button>
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(issueTask)}
        onClose={() => setIssueTask(null)}
        title={`Report Maintenance Issue — Room ${issueTask?.room?.roomNumber || ''}`}
      >
        <form onSubmit={handleSubmitIssue} className="space-y-4">
          <Input
            label="Issue Title"
            required
            placeholder="e.g. Shower drain slow or bedside lamp flickering"
            value={issueForm.title}
            onChange={(e) => setIssueForm((f) => ({ ...f, title: e.target.value }))}
            data-testid="hk-issue-title"
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Category"
              value={issueForm.category}
              onChange={(e) => setIssueForm((f) => ({ ...f, category: e.target.value }))}
              options={[
                'General',
                'Plumbing',
                'Electrical',
                'HVAC',
                'Carpentry',
                'IT',
                'Safety',
              ].map((c) => ({
                value: c,
                label: c,
              }))}
            />
            <Select
              label="Severity"
              value={issueForm.severity}
              onChange={(e) => setIssueForm((f) => ({ ...f, severity: e.target.value }))}
              options={['Minor', 'Moderate', 'Major', 'Critical'].map((s) => ({
                value: s,
                label: s,
              }))}
            />
          </div>
          <Textarea
            label="Description"
            required
            rows={3}
            placeholder="Describe the defect clearly for engineering"
            value={issueForm.description}
            onChange={(e) => setIssueForm((f) => ({ ...f, description: e.target.value }))}
            data-testid="hk-issue-description"
          />
          <div>
            <label className="mb-1 block text-xs font-medium text-ink">
              Attach Photo (optional)
            </label>
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={(e) =>
                setIssueForm((f) => ({ ...f, files: Array.from(e.target.files || []) }))
              }
              className="block w-full text-sm text-slate"
            />
          </div>
          <Checkbox
            label="Mark room Maintenance immediately (uninhabitable until repaired)"
            checked={issueForm.roomOutOfOrder}
            onChange={(e) =>
              setIssueForm((f) => ({ ...f, roomOutOfOrder: Boolean(e.target.checked) }))
            }
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setIssueTask(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={submittingIssue} data-testid="hk-issue-submit">
              Create Ticket Draft
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
