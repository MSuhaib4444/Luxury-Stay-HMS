import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquareHeart, Send, Star } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  EmptyState,
  ErrorState,
  Select,
  Skeleton,
  StatusPill,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { Reveal } from '../../../shared/motion/index.js';
import { formatDate } from '../../../shared/utils/format.js';
import { feedbackApi } from '../../feedback/api/feedbackApi.js';
import { portalApi } from '../api/portalApi.js';

const DEPARTMENTS = [
  { value: 'FrontDesk', label: 'Front Desk & Arrival' },
  { value: 'Housekeeping', label: 'Housekeeping & Comfort' },
  { value: 'FoodBeverage', label: 'Dining & Room Service' },
  { value: 'Spa', label: 'Spa & Wellness' },
  { value: 'Maintenance', label: 'Suite Facilities' },
  { value: 'General', label: 'Overall Stay Experience' },
];

export function PortalFeedbackPage() {
  const queryClient = useQueryClient();
  const [bookingId, setBookingId] = useState('');
  const [rating, setRating] = useState(5);
  const [department, setDepartment] = useState('General');
  const [comment, setComment] = useState('');
  const [consentToPublish, setConsentToPublish] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['portal-feedback'],
    queryFn: () => portalApi.listFeedback(),
  });

  const eligible = useMemo(() => data?.eligibleBookings || [], [data]);
  const submitted = data?.submitted || [];

  useEffect(() => {
    if (!bookingId && eligible.length > 0) {
      setBookingId(eligible[0]._id);
    }
  }, [eligible, bookingId]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!bookingId) {
      toast.error('Select a stay to share feedback');
      return;
    }
    setSubmitting(true);
    try {
      await feedbackApi.submitInStay({
        bookingId,
        overallRating: rating,
        department,
        comment: comment.trim(),
        consentToPublish,
      });
      toast.success('Thank you — your review has been shared with our hospitality leadership');
      setComment('');
      refetch();
      queryClient.invalidateQueries({ queryKey: ['portal-stays'] });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to submit feedback');
    } finally {
      setSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <ErrorState
        title="Unable to load your reviews"
        description="Retry loading your feedback history."
        onRetry={refetch}
      />
    );
  }

  return (
    <div className="space-y-8" data-testid="portal-feedback-page">
      <Reveal className="border-b border-line pb-5">
        <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold">
          Guest Reflections
        </span>
        <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Feedback & Reviews</h1>
        <p className="mt-1 text-sm text-slate">
          Share impressions from your stay and review responses from our property general managers.
        </p>
      </Reveal>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <Card>
            <CardHeader
              title="Share Your Stay Impression"
              subtitle="Direct note to hotel leadership"
            />
            <CardBody>
              {eligible.length === 0 ? (
                <EmptyState
                  title="No active in-residence stay"
                  description="In-stay pulse feedback opens during residence; after departure, use the personal review link in your check-out email."
                />
              ) : (
                <form
                  onSubmit={handleSubmit}
                  className="space-y-4"
                  data-testid="portal-feedback-form"
                >
                  <Select
                    label="Select Stay"
                    value={bookingId}
                    onChange={(e) => setBookingId(e.target.value)}
                    options={eligible.map((b) => ({
                      value: b._id,
                      label: `${b.reference} · ${b.branch?.name || 'Hotel'} (${b.status})`,
                    }))}
                  />

                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-ink">Overall Rating</label>
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setRating(star)}
                          data-testid={`feedback-star-${star}`}
                          className={`rounded p-1 transition ${
                            rating >= star ? 'text-gold' : 'text-line'
                          }`}
                          aria-label={`${star} stars`}
                        >
                          <Star className="h-6 w-6 fill-current" />
                        </button>
                      ))}
                      <span className="ml-2 text-xs font-medium text-slate">{rating} / 5</span>
                    </div>
                  </div>

                  <Select
                    label="Focus Area"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    options={DEPARTMENTS}
                  />

                  <Textarea
                    label="Your Impressions"
                    rows={4}
                    placeholder="What stood out about your suite, dining, or concierge team?"
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    data-testid="feedback-comment-input"
                  />

                  <Checkbox
                    label="Allow publishing my first name & impressions on the LuxuryStay collection page"
                    checked={consentToPublish}
                    onChange={(e) => setConsentToPublish(e.target.checked)}
                  />

                  <Button
                    type="submit"
                    leftIcon={<Send className="h-4 w-4" strokeWidth={1.5} />}
                    loading={submitting}
                    data-testid="feedback-submit-btn"
                  >
                    Send Review
                  </Button>
                </form>
              )}
            </CardBody>
          </Card>
        </div>

        <div className="space-y-4 lg:col-span-7">
          <h2 className="font-serif text-xl font-semibold text-ink">
            My Reviews ({submitted.length})
          </h2>
          {submitted.length === 0 ? (
            <EmptyState
              title="No reviews submitted yet"
              description="Your shared stay impressions and manager responses will appear here."
            />
          ) : (
            <div className="space-y-4" data-testid="portal-feedback-list">
              {submitted.map((fb) => (
                <Card key={fb._id}>
                  <CardBody className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-ink">
                            {fb.booking?.reference || 'Stay Review'}
                          </span>
                          <Badge variant="gold">{fb.overallRating} ★</Badge>
                          <Badge variant="outline">{fb.department || 'General'}</Badge>
                          <StatusPill status={fb.moderationStatus || fb.status} />
                        </div>
                        <p className="mt-1 text-xs text-muted">
                          {fb.branch?.name} · {formatDate(fb.createdAt)}
                        </p>
                      </div>
                    </div>

                    {fb.comment && <p className="text-sm text-ink">{fb.comment}</p>}

                    {fb.managerResponse?.body && (
                      <div className="rounded-[var(--radius-control)] border border-gold/30 bg-ivory p-3.5 text-xs">
                        <p className="flex items-center gap-1.5 font-semibold text-gold">
                          <MessageSquareHeart className="h-3.5 w-3.5" strokeWidth={1.5} />
                          Management Response ({fb.managerResponse.visibility})
                        </p>
                        <p className="mt-1 text-slate">{fb.managerResponse.body}</p>
                      </div>
                    )}
                  </CardBody>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
