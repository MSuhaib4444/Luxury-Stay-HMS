import { useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, RotateCcw } from 'lucide-react';
import {
  Badge,
  Button,
  Modal,
  StatusPill,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { housekeepingApi } from '../api/housekeepingApi.js';

export function InspectionModal({ task, open, onClose, onInspected }) {
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!task) return null;

  const roomNum = task.room?.roomNumber || '';
  const assignee = task.assignedTo
    ? `${task.assignedTo.firstName} ${task.assignedTo.lastName || ''}`.trim()
    : 'Unassigned';

  const handleDecision = async (decision) => {
    if (decision === 'Reject' && !comment.trim()) {
      toast.error('Please add an inspection comment before sending a task back');
      return;
    }
    setSubmitting(true);
    try {
      await housekeepingApi.inspectTask(task._id, { decision, comment });
      toast.success(
        decision === 'Pass'
          ? `Room ${roomNum} approved and marked Ready`
          : `Room ${roomNum} sent back for rework`
      );
      setComment('');
      await onInspected?.();
      onClose?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Inspection action failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Inspect Room ${roomNum} — ${task.taskType}`}
      size="lg"
    >
      <div className="space-y-4" data-testid="hk-inspection-modal">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-input)] border border-line bg-ivory p-3 text-sm">
          <div>
            <p className="font-medium text-ink">Cleaned by: {assignee}</p>
            <p className="text-xs text-slate">
              Duration: {task.actualMinutes ? `${task.actualMinutes} mins` : 'N/A'} • Rejections so
              far: {task.rejectionCount || 0}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <StatusPill status={task.status} />
            <Badge variant="gold">{task.priorityTag}</Badge>
          </div>
        </div>

        <div className="space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">
            Checklist Verification
          </h4>
          <ul className="divide-y divide-line rounded-[var(--radius-input)] border border-line bg-white">
            {(task.checklist || []).map((item, idx) => (
              <li
                key={`${item.label}-${idx}`}
                className="flex items-center justify-between px-3 py-2 text-sm"
              >
                <span className="text-ink">{item.label}</span>
                {item.checked ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-success">
                    <Check className="h-3.5 w-3.5" /> Done
                  </span>
                ) : (
                  <span className="text-xs font-medium text-warning">Unchecked</span>
                )}
              </li>
            ))}
          </ul>
        </div>

        {task.photos?.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">
              Photos ({task.photos.length})
            </h4>
            <div className="flex flex-wrap gap-2">
              {task.photos.map((p, i) => (
                <img
                  key={`${p.url}-${i}`}
                  src={p.url}
                  alt={`Room ${roomNum} inspection ${i + 1}`}
                  className="h-20 w-20 rounded border border-line object-cover"
                />
              ))}
            </div>
          </div>
        )}

        {task.rejectionHistory?.length > 0 && (
          <div className="rounded-[var(--radius-input)] border border-danger/30 bg-danger/10 p-3 text-xs text-ink">
            <p className="font-semibold text-danger flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5" />
              Prior Rejection History
            </p>
            <ul className="mt-1 space-y-1">
              {task.rejectionHistory.map((h, i) => (
                <li key={i}>• {h.comment}</li>
              ))}
            </ul>
          </div>
        )}

        <Textarea
          label="Inspector Comments (required if sending back)"
          rows={3}
          placeholder="Add quality notes or specific rework items required..."
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          data-testid="hk-inspect-comment"
        />

        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="danger"
            loading={submitting}
            onClick={() => handleDecision('Reject')}
            data-testid="hk-inspect-reject"
          >
            <RotateCcw className="h-4 w-4" />
            Send Back (Reject)
          </Button>
          <Button
            type="button"
            loading={submitting}
            onClick={() => handleDecision('Pass')}
            data-testid="hk-inspect-pass"
          >
            <CheckCircle2 className="h-4 w-4" />
            Pass & Mark Ready
          </Button>
        </div>
      </div>
    </Modal>
  );
}
