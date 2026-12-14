import { formatDistanceToNowStrict } from 'date-fns';
import { AlertTriangle, CheckCircle2, Clock, ShieldAlert, Star } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  Skeleton,
  StatusPill,
} from '../../../shared/components/index.js';

export function ComplaintTrackerTab({
  complaints = [],
  statusFilter,
  onStatusFilterChange,
  onSelectComplaint,
  isLoading,
}) {
  return (
    <div className="space-y-4" data-testid="complaint-tracker-tab">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {[
            { value: '', label: 'All Complaints' },
            { value: 'Open', label: 'Open' },
            { value: 'InProgress', label: 'In Progress' },
            { value: 'Resolved', label: 'Resolved' },
          ].map((pill) => (
            <button
              key={pill.value || 'all'}
              type="button"
              onClick={() => onStatusFilterChange(pill.value)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                statusFilter === pill.value
                  ? 'bg-navy text-ivory'
                  : 'border border-line bg-white text-slate hover:border-gold'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2].map((n) => (
            <Skeleton key={n} className="h-28 w-full" />
          ))}
        </div>
      ) : complaints.length === 0 ? (
        <EmptyState
          icon={CheckCircle2}
          title="No complaint follow-up tasks in this queue"
          description="Ratings at or below the branch alert threshold automatically open a tracked follow-up task here."
        />
      ) : (
        <div className="space-y-3">
          {complaints.map((fb) => {
            const ct = fb.complaintTask || {};
            const isResolved = ct.status === 'Resolved';
            const isOverdue = !isResolved && ct.dueAt && new Date(ct.dueAt) < new Date();
            return (
              <Card
                key={fb._id}
                data-testid={`complaint-card-${ct.taskNumber || fb._id}`}
                className={isOverdue ? 'border-danger/60 bg-danger/5' : 'bg-white'}
              >
                <CardBody className="flex flex-wrap items-center justify-between gap-4 p-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-gold">
                        {ct.taskNumber || 'COMPLAINT'}
                      </span>
                      <StatusPill status={ct.priority} />
                      <StatusPill status={ct.status} />
                      {isOverdue && (
                        <Badge variant="danger">
                          <AlertTriangle className="h-3 w-3" /> SLA Overdue
                        </Badge>
                      )}
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-ink">
                        <Star className="h-3.5 w-3.5 fill-warning text-warning" />
                        {fb.overallRating}/5
                      </span>
                    </div>

                    <p className="font-medium text-ink">
                      {fb.guest?.firstName} {fb.guest?.lastName} • {fb.booking?.reference}
                      {fb.room?.roomNumber ? ` • Room ${fb.room.roomNumber}` : ''}
                      {' · '}
                      <span className="text-slate">{fb.department || 'General'}</span>
                    </p>
                    <p className="text-sm text-slate">
                      {fb.comment || 'Low rating triggered without comment.'}
                    </p>
                    {ct.dueAt && !isResolved && (
                      <p className="flex items-center gap-1 text-xs text-muted">
                        <Clock className="h-3.5 w-3.5" />
                        Due {formatDistanceToNowStrict(new Date(ct.dueAt), { addSuffix: true })}
                        {ct.assignedTo
                          ? ` • Assigned to ${ct.assignedTo.firstName} ${ct.assignedTo.lastName}`
                          : ''}
                      </p>
                    )}
                    {ct.resolutionNotes && (
                      <p className="text-xs text-success">Resolution: {ct.resolutionNotes}</p>
                    )}
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    variant={isResolved ? 'secondary' : 'primary'}
                    onClick={() => onSelectComplaint(fb)}
                    data-testid={`complaint-open-${ct.taskNumber || fb._id}`}
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    {isResolved ? 'View Resolution' : 'Manage & Resolve'}
                  </Button>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
