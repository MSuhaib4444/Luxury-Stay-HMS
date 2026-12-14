import { useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import {
  AlertTriangle,
  Award,
  Check,
  Globe,
  Mail,
  Send,
  ShieldAlert,
  Star,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  Badge,
  Button,
  Drawer,
  Input,
  Select,
  StatusPill,
  Switch,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { feedbackApi } from '../api/feedbackApi.js';

const CATEGORY_ORDER = [
  { key: 'cleanliness', label: 'Cleanliness' },
  { key: 'staff', label: 'Staff Care' },
  { key: 'comfort', label: 'Comfort' },
  { key: 'food', label: 'Dining & Food' },
  { key: 'value', label: 'Value' },
  { key: 'location', label: 'Location' },
];

export function FeedbackDetailDrawer({
  feedback,
  open,
  onClose,
  canRespond = false,
  staffUsers = [],
  onUpdated,
}) {
  const [replyBody, setReplyBody] = useState('');
  const [replyVisibility, setReplyVisibility] = useState('Public');
  const [rejectionReason, setRejectionReason] = useState('');
  const [showRejectBox, setShowRejectBox] = useState(false);

  const [complaintStatus, setComplaintStatus] = useState('Open');
  const [complaintPriority, setComplaintPriority] = useState('High');
  const [assignedTo, setAssignedTo] = useState('');
  const [actionPlan, setActionPlan] = useState('');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const lastFeedbackIdRef = useRef(null);

  useEffect(() => {
    if (!feedback || lastFeedbackIdRef.current === feedback._id) return;
    lastFeedbackIdRef.current = feedback._id;
    setReplyBody(feedback.managerResponse?.body || '');
    setReplyVisibility(feedback.managerResponse?.visibility || 'Public');
    setRejectionReason(feedback.rejectionReason || '');
    setShowRejectBox(false);

    const ct = feedback.complaintTask || {};
    setComplaintStatus(ct.status && ct.status !== 'None' ? ct.status : 'Open');
    setComplaintPriority(ct.priority || 'High');
    setAssignedTo(ct.assignedTo?._id || ct.assignedTo || '');
    setActionPlan(ct.actionPlan || '');
    setResolutionNotes(ct.resolutionNotes || '');
  }, [feedback]);

  useEffect(() => {
    if (!open) lastFeedbackIdRef.current = null;
  }, [open]);

  if (!feedback) return null;

  const guestName = feedback.guest
    ? `${feedback.guest.firstName} ${feedback.guest.lastName}`.trim()
    : 'Guest';
  const isApproved = feedback.moderationStatus === 'Approved';
  const hasConsent = Boolean(feedback.consentToPublish);

  const runModeration = async (payload, successMsg) => {
    setBusy(true);
    try {
      const updated = await feedbackApi.moderate(feedback._id, payload);
      toast.success(successMsg);
      onUpdated?.(updated);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to update moderation');
    } finally {
      setBusy(false);
    }
  };

  const handleReply = async (e) => {
    e.preventDefault();
    if (!replyBody.trim()) {
      toast.error('Please write a response before sending');
      return;
    }
    setBusy(true);
    try {
      const updated = await feedbackApi.reply(feedback._id, {
        body: replyBody.trim(),
        visibility: replyVisibility,
      });
      toast.success(`Reply sent (${replyVisibility}) and emailed to guest`);
      onUpdated?.(updated);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to send reply');
    } finally {
      setBusy(false);
    }
  };

  const handleComplaintSave = async (overrideStatus = null) => {
    setBusy(true);
    try {
      const updated = await feedbackApi.updateComplaint(feedback._id, {
        status: overrideStatus || complaintStatus,
        priority: complaintPriority,
        assignedTo: assignedTo || null,
        actionPlan,
        resolutionNotes,
      });
      toast.success('Complaint follow-up task updated');
      onUpdated?.(updated);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to update complaint task');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      size="lg"
      title={`${guestName} • ${feedback.overallRating}/5 Stars`}
      subtitle={`${feedback.branch?.name || 'Residence'} · ${feedback.booking?.reference || ''} · ${feedback.sourceType}`}
    >
      <div className="space-y-6" data-testid="feedback-detail-drawer">
        <div className="rounded-[var(--radius-card)] border border-line bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <Star
                  key={n}
                  className={`h-4 w-4 ${n <= feedback.overallRating ? 'fill-gold text-gold' : 'text-line'}`}
                  strokeWidth={1.5}
                />
              ))}
              {feedback.recommendScore != null && (
                <Badge variant="neutral" className="ml-2">
                  Recommend {feedback.recommendScore}/10
                </Badge>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusPill status={feedback.moderationStatus} />
              <StatusPill status={feedback.status} />
              {feedback.isFeatured && (
                <Badge variant="gold">
                  <Award className="h-3 w-3" /> Featured
                </Badge>
              )}
            </div>
          </div>

          <p className="font-serif text-lg leading-relaxed text-ink">
            &ldquo;{feedback.comment || 'No written comment left by guest.'}&rdquo;
          </p>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate">
            <span>
              Dept: <strong className="text-ink">{feedback.department || 'General'}</strong>
            </span>
            {feedback.room?.roomNumber && (
              <span>
                • Room <strong className="text-ink">{feedback.room.roomNumber}</strong>
              </span>
            )}
            {feedback.roomType?.name && <span>• {feedback.roomType.name}</span>}
            {Array.isArray(feedback.staffInvolved) && feedback.staffInvolved.length > 0 && (
              <span>
                • Staff:{' '}
                <strong className="text-ink">
                  {feedback.staffInvolved
                    .map((s) => `${s.firstName} ${s.lastName}`.trim())
                    .join(', ')}
                </strong>
              </span>
            )}
          </div>

          {feedback.categoryRatings && (
            <div className="grid grid-cols-3 gap-2 pt-2">
              {CATEGORY_ORDER.map((c) => {
                const val =
                  c.key === 'staff'
                    ? (feedback.categoryRatings.staff ?? feedback.categoryRatings.service)
                    : c.key === 'food'
                      ? (feedback.categoryRatings.food ?? feedback.categoryRatings.dining)
                      : feedback.categoryRatings[c.key];
                if (val == null) return null;
                return (
                  <div
                    key={c.key}
                    className="rounded border border-line bg-ivory/70 px-2.5 py-1.5 text-xs"
                  >
                    <span className="text-muted">{c.label}:</span>{' '}
                    <strong className="tabular-nums text-ink">{val}/5</strong>
                  </div>
                );
              })}
            </div>
          )}

          {(feedback.positiveThemes?.length > 0 || feedback.negativeThemes?.length > 0) && (
            <div className="flex flex-wrap gap-1.5 border-t border-line pt-3">
              {(feedback.positiveThemes || []).map((t) => (
                <Badge key={`pos-${t}`} variant="success">
                  + {t}
                </Badge>
              ))}
              {(feedback.negativeThemes || []).map((t) => (
                <Badge key={`neg-${t}`} variant="danger">
                  - {t}
                </Badge>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-[var(--radius-card)] border border-line bg-white p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Globe className="h-4 w-4 text-gold" strokeWidth={1.5} />
              Website Moderation &amp; Publishing
            </h3>
            <Badge variant={hasConsent ? 'success' : 'warning'}>
              {hasConsent ? 'Guest Consented to Publish' : 'Private Consent Only'}
            </Badge>
          </div>

          {canRespond ? (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={isApproved ? 'primary' : 'secondary'}
                  disabled={busy}
                  onClick={() =>
                    runModeration(
                      { moderationStatus: 'Approved', isPublished: hasConsent },
                      hasConsent
                        ? 'Review approved and published to public site'
                        : 'Review approved for internal showcase (no public consent)'
                    )
                  }
                  data-testid="drawer-approve-btn"
                >
                  <Check className="h-3.5 w-3.5" /> Approve{hasConsent ? ' & Publish' : ''}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setShowRejectBox((v) => !v)}
                  data-testid="drawer-reject-toggle-btn"
                >
                  <XCircle className="h-3.5 w-3.5 text-danger" /> Reject
                </Button>
              </div>

              {showRejectBox && (
                <div className="space-y-2 rounded border border-line bg-sand/30 p-3">
                  <Input
                    label="Rejection Reason"
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    placeholder="Off-topic, spam, or privacy violation..."
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    disabled={busy}
                    onClick={() =>
                      runModeration(
                        { moderationStatus: 'Rejected', rejectionReason },
                        'Review rejected and removed from public views'
                      )
                    }
                    data-testid="drawer-confirm-reject-btn"
                  >
                    Confirm Rejection
                  </Button>
                </div>
              )}

              <Switch
                label="Published on Website"
                description={
                  hasConsent
                    ? 'Visible in homepage testimonials and room-type reviews.'
                    : 'Blocked because guest did not consent to publish publicly.'
                }
                checked={Boolean(feedback.isPublished)}
                disabled={busy || !isApproved || !hasConsent}
                onChange={(val) =>
                  runModeration(
                    { isPublished: val },
                    val ? 'Published on public site' : 'Unpublished from public site'
                  )
                }
                data-testid="drawer-publish-switch"
              />

              <Switch
                label="Feature on Homepage Showcase"
                description="Prioritizes this reflection at the top of public carousels."
                checked={Boolean(feedback.isFeatured)}
                disabled={busy || !feedback.isPublished || !isApproved}
                onChange={(val) =>
                  runModeration(
                    { isFeatured: val },
                    val ? 'Review featured on showcase' : 'Removed from featured slot'
                  )
                }
                data-testid="drawer-feature-switch"
              />
            </div>
          ) : (
            <p className="text-xs text-muted">
              Only Branch Managers and Super Admins may moderate or publish guest reviews.
            </p>
          )}
        </div>

        <div className="rounded-[var(--radius-card)] border border-line bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Mail className="h-4 w-4 text-gold" strokeWidth={1.5} />
              Manager Response
            </h3>
            {feedback.responseMinutes != null && (
              <Badge variant="neutral">Responded in {feedback.responseMinutes}m</Badge>
            )}
          </div>

          {canRespond ? (
            <form onSubmit={handleReply} className="space-y-3">
              <Select
                label="Reply Visibility"
                value={replyVisibility}
                onChange={(e) => setReplyVisibility(e.target.value)}
                options={[
                  {
                    value: 'Public',
                    label: 'Public Reply (shown under published review & emailed)',
                  },
                  { value: 'Private', label: 'Private Follow-Up (emailed to guest only)' },
                ]}
                data-testid="drawer-reply-visibility"
              />
              <Textarea
                label="Message to Guest"
                rows={3}
                value={replyBody}
                onChange={(e) => setReplyBody(e.target.value)}
                placeholder="Thank you for staying with us..."
                data-testid="drawer-reply-textarea"
              />
              <div className="flex justify-end">
                <Button type="submit" size="sm" loading={busy} data-testid="drawer-send-reply-btn">
                  <Send className="h-3.5 w-3.5" /> Send Reply &amp; Email Guest
                </Button>
              </div>
            </form>
          ) : feedback.managerResponse?.body ? (
            <div className="rounded border border-line bg-ivory/70 p-3 text-sm text-ink">
              {feedback.managerResponse.body}
            </div>
          ) : (
            <p className="text-xs text-muted">No manager response recorded yet.</p>
          )}
        </div>

        {(feedback.complaintTask?.isComplaint || canRespond) && (
          <div className="rounded-[var(--radius-card)] border border-line bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
                <ShieldAlert className="h-4 w-4 text-danger" strokeWidth={1.5} />
                {feedback.complaintTask?.isComplaint
                  ? `Complaint Task ${feedback.complaintTask.taskNumber}`
                  : 'Escalate Follow-Up Task'}
              </h3>
              {feedback.complaintTask?.isComplaint && (
                <div className="flex items-center gap-1.5">
                  <StatusPill status={feedback.complaintTask.priority} />
                  <StatusPill status={feedback.complaintTask.status} />
                </div>
              )}
            </div>

            {feedback.complaintTask?.dueAt && (
              <p className="flex items-center gap-1.5 text-xs text-slate">
                <AlertTriangle className="h-3.5 w-3.5 text-warning" />
                SLA Target Due: {format(new Date(feedback.complaintTask.dueAt), 'MMM d, yyyy p')}
              </p>
            )}

            {canRespond && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Select
                    label="Task Status"
                    value={complaintStatus}
                    onChange={(e) => setComplaintStatus(e.target.value)}
                    options={[
                      { value: 'Open', label: 'Open' },
                      { value: 'InProgress', label: 'In Progress' },
                      { value: 'Resolved', label: 'Resolved' },
                    ]}
                    data-testid="drawer-complaint-status"
                  />
                  <Select
                    label="Priority"
                    value={complaintPriority}
                    onChange={(e) => setComplaintPriority(e.target.value)}
                    options={[
                      { value: 'Normal', label: 'Normal' },
                      { value: 'High', label: 'High' },
                      { value: 'Urgent', label: 'Urgent' },
                    ]}
                  />
                  <Select
                    label="Assigned Manager"
                    placeholder="Unassigned"
                    value={assignedTo}
                    onChange={(e) => setAssignedTo(e.target.value)}
                    options={staffUsers.map((u) => ({
                      value: u._id,
                      label: `${u.firstName} ${u.lastName}`.trim(),
                    }))}
                  />
                </div>
                <Input
                  label="Immediate Action Plan"
                  value={actionPlan}
                  onChange={(e) => setActionPlan(e.target.value)}
                  placeholder="Complimentary upgrade next visit, deep clean inspection..."
                />
                <Textarea
                  label="Resolution Notes"
                  rows={2}
                  value={resolutionNotes}
                  onChange={(e) => setResolutionNotes(e.target.value)}
                  placeholder="Called guest and resolved balance / confirmed corrective step..."
                  data-testid="drawer-complaint-resolution"
                />
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => handleComplaintSave()}
                    data-testid="drawer-save-complaint-btn"
                  >
                    <UserCheck className="h-3.5 w-3.5" /> Save Task
                  </Button>
                  {feedback.complaintTask?.status !== 'Resolved' && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy}
                      onClick={() => handleComplaintSave('Resolved')}
                      data-testid="drawer-resolve-complaint-btn"
                    >
                      <Check className="h-3.5 w-3.5" /> Mark Resolved
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Drawer>
  );
}
