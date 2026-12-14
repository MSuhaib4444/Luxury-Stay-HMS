import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import {
  Calendar,
  CheckCircle2,
  HeartHandshake,
  MapPin,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Container,
  Seo,
  Skeleton,
  Switch,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { feedbackApi } from '../api/feedbackApi.js';
import { StarRatingInput } from '../components/StarRatingInput.jsx';

const CATEGORY_FIELDS = [
  { key: 'cleanliness', label: 'Cleanliness & Housekeeping' },
  { key: 'staff', label: 'Staff & Concierge Care' },
  { key: 'comfort', label: 'Suite Comfort & Quiet' },
  { key: 'food', label: 'Dining & Breakfast' },
  { key: 'value', label: 'Overall Value' },
  { key: 'location', label: 'Location & Surroundings' },
];

function npsBadge(score) {
  if (score >= 9) return { label: 'Delighted Advocate', variant: 'success' };
  if (score >= 7) return { label: 'Satisfied Guest', variant: 'gold' };
  return { label: 'Needs Our Attention', variant: 'warning' };
}

export default function PublicTokenFeedbackPage() {
  const { token } = useParams();
  const [overallRating, setOverallRating] = useState(5);
  const [categories, setCategories] = useState({
    cleanliness: 5,
    staff: 5,
    comfort: 5,
    food: 5,
    value: 5,
    location: 5,
  });
  const [recommendScore, setRecommendScore] = useState(9);
  const [comment, setComment] = useState('');
  const [consentToPublish, setConsentToPublish] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submittedRecord, setSubmittedRecord] = useState(null);

  const verifyQuery = useQuery({
    queryKey: ['public-feedback-token', token],
    queryFn: () => feedbackApi.verifyPublicToken(token),
    enabled: Boolean(token) && !submittedRecord,
    retry: false,
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!overallRating || overallRating < 1) {
      toast.error('Please choose an overall star rating');
      return;
    }
    setSubmitting(true);
    try {
      const res = await feedbackApi.submitPublicTokenFeedback(token, {
        overallRating,
        categoryRatings: categories,
        recommendScore: Number(recommendScore),
        comment,
        consentToPublish,
      });
      setSubmittedRecord(res);
      toast.success('Thank you for sharing your reflections');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to submit feedback');
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedRecord) {
    return (
      <section className="min-h-[75vh] bg-ivory py-16 md:py-24" data-testid="feedback-thank-you">
        <Seo title="Thank You for Your Reflections" />
        <Container className="max-w-2xl">
          <Card className="border-gold/35 bg-white p-8 text-center md:p-12">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-success/12 text-success">
              <CheckCircle2 className="h-7 w-7" strokeWidth={1.5} />
            </div>
            <p className="mt-6 text-xs font-semibold uppercase tracking-[0.16em] text-gold">
              LuxuryStay Hospitality
            </p>
            <h1 className="mt-2 font-serif text-4xl font-medium text-ink">
              Thank You for Your Reflections
            </h1>
            <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-slate">
              Your thoughts for stay{' '}
              <span className="font-semibold text-ink">
                {verifyQuery.data?.bookingReference || submittedRecord.booking?.reference}
              </span>{' '}
              have been shared with our hospitality leadership.
              {submittedRecord.complaintTask?.isComplaint
                ? ' Because aspects of your stay fell short of our promise, a senior manager has been assigned to follow up with you personally.'
                : ' We look forward to welcoming you back soon.'}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
              <Badge variant="gold">Rated {submittedRecord.overallRating}/5 Stars</Badge>
              {submittedRecord.recommendScore != null && (
                <Badge variant="neutral">Recommendation {submittedRecord.recommendScore}/10</Badge>
              )}
              <Badge variant={submittedRecord.consentToPublish ? 'success' : 'neutral'}>
                {submittedRecord.consentToPublish
                  ? 'Pending Editorial Approval'
                  : 'Private to Management'}
              </Badge>
            </div>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link to="/">
                <Button variant="primary">Return to Homepage</Button>
              </Link>
              <Link to="/branches">
                <Button variant="secondary">Explore Our Residences</Button>
              </Link>
            </div>
          </Card>
        </Container>
      </section>
    );
  }

  if (verifyQuery.isLoading) {
    return (
      <section className="min-h-[70vh] bg-ivory py-16">
        <Container className="max-w-2xl space-y-4">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-96 w-full" />
        </Container>
      </section>
    );
  }

  if (verifyQuery.isError) {
    const errorMsg =
      verifyQuery.error?.response?.data?.message ||
      'This invitation link is invalid, expired, or has already been submitted.';
    return (
      <section className="min-h-[75vh] bg-ivory py-16 md:py-24" data-testid="feedback-token-error">
        <Seo title="Feedback Invitation Unavailable" />
        <Container className="max-w-xl">
          <Card className="p-8 text-center md:p-12">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-warning/15 text-warning">
              <ShieldAlert className="h-6 w-6" strokeWidth={1.5} />
            </div>
            <h1 className="mt-5 font-serif text-3xl font-medium text-ink">
              Invitation Unavailable
            </h1>
            <p className="mt-2 text-sm text-slate">{errorMsg}</p>
            <div className="mt-6 flex justify-center gap-3">
              <Link to="/">
                <Button variant="primary">Return Home</Button>
              </Link>
              <Link to="/contact">
                <Button variant="secondary">Contact Concierge</Button>
              </Link>
            </div>
          </Card>
        </Container>
      </section>
    );
  }

  const stay = verifyQuery.data;
  const npsMeta = npsBadge(Number(recommendScore));

  return (
    <section className="min-h-screen bg-ivory py-12 md:py-20" data-testid="public-feedback-page">
      <Seo title={`Share Feedback — ${stay.branchName}`} />
      <Container className="max-w-3xl space-y-8">
        <div className="text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gold">
            Post-Stay Reflection • Confidential Invitation
          </p>
          <h1 className="mt-2 font-serif text-4xl font-medium tracking-tight text-ink md:text-5xl">
            How Was Your Stay, {stay.guestFirstName}?
          </h1>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-4 text-sm text-slate">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-4 w-4 text-gold" strokeWidth={1.5} />
              {stay.branchName}
            </span>
            {stay.roomTypeName && (
              <span>
                • {stay.roomTypeName}
                {stay.roomNumber ? ` (Room ${stay.roomNumber})` : ''}
              </span>
            )}
            {stay.checkIn && stay.checkOut && (
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-4 w-4 text-gold" strokeWidth={1.5} />
                {format(new Date(stay.checkIn), 'MMM d')} –{' '}
                {format(new Date(stay.checkOut), 'MMM d, yyyy')}
              </span>
            )}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <Card>
            <CardHeader title="Overall Impression" subtitle={`Stay ${stay.bookingReference}`} />
            <CardBody className="space-y-4">
              <StarRatingInput
                size="lg"
                label="Overall Stay"
                value={overallRating}
                onChange={setOverallRating}
                showHint
                testIdPrefix="overall-star"
              />
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="By Residence Pillar"
              subtitle="Rate each aspect of your visit from 1 to 5 stars"
            />
            <CardBody className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {CATEGORY_FIELDS.map((cat) => (
                <div
                  key={cat.key}
                  className="flex flex-col justify-between gap-2 rounded-[var(--radius-input)] border border-line bg-ivory/60 px-4 py-3"
                >
                  <span className="text-sm font-medium text-ink">{cat.label}</span>
                  <StarRatingInput
                    size="sm"
                    label={cat.label}
                    value={categories[cat.key]}
                    onChange={(val) => setCategories((prev) => ({ ...prev, [cat.key]: val }))}
                    testIdPrefix={`cat-${cat.key}-star`}
                  />
                </div>
              ))}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Likelihood to Recommend"
              subtitle="How likely are you to recommend LuxuryStay Hospitality to friends or colleagues?"
            />
            <CardBody className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="font-serif text-3xl font-semibold text-ink tabular-nums">
                  {recommendScore}{' '}
                  <span className="font-sans text-sm font-normal text-muted">/ 10</span>
                </span>
                <Badge variant={npsMeta.variant}>
                  <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
                  {npsMeta.label}
                </Badge>
              </div>
              <input
                type="range"
                min={0}
                max={10}
                step={1}
                value={recommendScore}
                onChange={(e) => setRecommendScore(Number(e.target.value))}
                aria-label="Likelihood to recommend slider (0 to 10)"
                data-testid="recommend-slider"
                className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-sand accent-gold"
              />
              <div className="grid grid-cols-11 gap-1 pt-1">
                {Array.from({ length: 11 }, (_, n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRecommendScore(n)}
                    className={`rounded py-1 text-xs font-medium tabular-nums transition ${
                      Number(recommendScore) === n
                        ? 'bg-navy text-ivory'
                        : 'border border-line bg-white text-slate hover:border-gold'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <div className="flex justify-between text-xs text-muted">
                <span>0 — Not at all likely</span>
                <span>10 — Definitely recommend</span>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Moments & Suggestions"
              subtitle="Share highlights, team members who stood out, or anything we can refine."
            />
            <CardBody className="space-y-5">
              <Textarea
                label="Your Reflections"
                rows={4}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Morning terrace service, suite comfort, spa calm, or areas for attention..."
                data-testid="feedback-comment-input"
              />

              <div className="flex items-start justify-between gap-4 rounded-[var(--radius-input)] border border-line bg-sand/35 p-4">
                <div className="space-y-1">
                  <p className="inline-flex items-center gap-1.5 text-sm font-medium text-ink">
                    <HeartHandshake className="h-4 w-4 text-gold" strokeWidth={1.5} />
                    Permission to Share Publicly
                  </p>
                  <p className="text-xs text-slate">
                    When enabled, our team may publish your review using your first name and initial
                    (e.g. Hamza Q.) on property pages.
                  </p>
                </div>
                <Switch
                  checked={consentToPublish}
                  onChange={setConsentToPublish}
                  label="Consent to publish publicly"
                  data-testid="feedback-consent-switch"
                />
              </div>

              <div className="flex justify-end pt-2">
                <Button
                  type="submit"
                  size="lg"
                  loading={submitting}
                  data-testid="feedback-submit-btn"
                >
                  Submit Stay Reflections
                </Button>
              </div>
            </CardBody>
          </Card>
        </form>
      </Container>
    </section>
  );
}
