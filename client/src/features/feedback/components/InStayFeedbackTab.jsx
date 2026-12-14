import { useState } from 'react';
import { Copy, KeyRound, Send } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Select,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { feedbackApi } from '../api/feedbackApi.js';
import { StarRatingInput } from './StarRatingInput.jsx';

export function InStayFeedbackTab({ bookings = [], canIssueToken = false, onCreated }) {
  const checkedInBookings = bookings.filter((b) => b.status === 'Checked-in');
  const checkedOutBookings = bookings.filter((b) => b.status === 'Checked-out');

  const [inStayBookingId, setInStayBookingId] = useState('');
  const [inStayRating, setInStayRating] = useState(5);
  const [inStayDept, setInStayDept] = useState('FrontDesk');
  const [inStayComment, setInStayComment] = useState('');
  const [busyInStay, setBusyInStay] = useState(false);

  const [inviteBookingId, setInviteBookingId] = useState('');
  const [issuedResult, setIssuedResult] = useState(null);
  const [busyInvite, setBusyInvite] = useState(false);

  const handleSubmitInStay = async (e) => {
    e.preventDefault();
    if (!inStayBookingId) {
      toast.error('Please select a checked-in booking');
      return;
    }
    setBusyInStay(true);
    try {
      await feedbackApi.submitInStay({
        bookingId: inStayBookingId,
        overallRating: inStayRating,
        department: inStayDept,
        comment: inStayComment,
        consentToPublish: false,
      });
      toast.success('In-stay quick feedback recorded');
      setInStayComment('');
      onCreated?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to record in-stay feedback');
    } finally {
      setBusyInStay(false);
    }
  };

  const handleIssueToken = async (e) => {
    e.preventDefault();
    if (!inviteBookingId) {
      toast.error('Select a checked-out stay');
      return;
    }
    setBusyInvite(true);
    try {
      const res = await feedbackApi.issueToken({
        bookingId: inviteBookingId,
        expiresInDays: 14,
        sendEmail: true,
      });
      setIssuedResult(res);
      toast.success('Single-use post-stay invitation issued');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed issuing invitation link');
    } finally {
      setBusyInvite(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2" data-testid="in-stay-feedback-tab">
      <Card>
        <CardHeader
          title="In-Stay Pulse Capture"
          subtitle="Log mid-stay impressions from active Checked-in guests to resolve issues before check-out"
        />
        <CardBody>
          <form onSubmit={handleSubmitInStay} className="space-y-4">
            <Select
              label="In-House Reservation"
              required
              placeholder={
                checkedInBookings.length ? 'Select Checked-in stay' : 'No active Checked-in stays'
              }
              value={inStayBookingId}
              onChange={(e) => setInStayBookingId(e.target.value)}
              options={checkedInBookings.map((b) => ({
                value: b._id,
                label: `${b.reference} — ${b.guest?.firstName || ''} ${b.guest?.lastName || ''}`,
              }))}
              data-testid="instay-booking-select"
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <p className="text-sm font-medium text-ink">Pulse Rating</p>
                <StarRatingInput
                  value={inStayRating}
                  onChange={setInStayRating}
                  size="sm"
                  label="In-Stay Pulse"
                  testIdPrefix="instay-star"
                />
              </div>
              <Select
                label="Department Highlight"
                value={inStayDept}
                onChange={(e) => setInStayDept(e.target.value)}
                options={[
                  { value: 'FrontDesk', label: 'Front Desk' },
                  { value: 'Housekeeping', label: 'Housekeeping' },
                  { value: 'Kitchen', label: 'Dining / Room Service' },
                  { value: 'Spa', label: 'Spa & Wellness' },
                  { value: 'Transport', label: 'Transport & Chauffeur' },
                  { value: 'Maintenance', label: 'Maintenance' },
                ]}
              />
            </div>
            <Textarea
              label="Guest Note"
              rows={3}
              value={inStayComment}
              onChange={(e) => setInStayComment(e.target.value)}
              placeholder="Housekeeping freshened room promptly, or requested extra pillows..."
              data-testid="instay-comment-input"
            />
            <div className="flex justify-end">
              <Button type="submit" loading={busyInStay} data-testid="instay-submit-btn">
                <Send className="h-3.5 w-3.5" /> Record In-Stay Feedback
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Post-Stay Token Invitations"
          subtitle="Triggered automatically at checkout; managers can also issue a fresh single-use link"
        />
        <CardBody className="space-y-4">
          {!canIssueToken ? (
            <p className="text-sm text-muted">
              Only Branch Managers and Super Admins may generate single-use guest invitation tokens.
            </p>
          ) : (
            <form onSubmit={handleIssueToken} className="space-y-4">
              <Select
                label="Checked-Out Stay"
                required
                placeholder={
                  checkedOutBookings.length
                    ? 'Select checked-out booking'
                    : 'No checked-out stays found'
                }
                value={inviteBookingId}
                onChange={(e) => setInviteBookingId(e.target.value)}
                options={checkedOutBookings.map((b) => ({
                  value: b._id,
                  label: `${b.reference} — ${b.guest?.firstName || ''} ${b.guest?.lastName || ''}`,
                }))}
                data-testid="issue-token-booking-select"
              />
              <div className="flex justify-end">
                <Button
                  type="submit"
                  variant="secondary"
                  loading={busyInvite}
                  data-testid="issue-token-submit-btn"
                >
                  <KeyRound className="h-3.5 w-3.5" /> Issue Single-Use Link
                </Button>
              </div>
            </form>
          )}

          {issuedResult && (
            <div
              className="space-y-2 rounded-[var(--radius-input)] border border-gold/40 bg-ivory p-3.5 text-xs"
              data-testid="issued-token-preview"
            >
              <div className="flex items-center justify-between gap-2">
                <Badge variant="gold">Single-Use Invitation Ready</Badge>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    navigator.clipboard?.writeText(issuedResult.feedbackUrl);
                    toast.success('Feedback link copied');
                  }}
                >
                  <Copy className="h-3.5 w-3.5" /> Copy
                </Button>
              </div>
              <p className="break-all font-mono text-[11px] text-ink">{issuedResult.feedbackUrl}</p>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
