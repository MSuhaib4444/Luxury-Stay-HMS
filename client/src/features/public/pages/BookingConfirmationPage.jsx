import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarPlus, CheckCircle2, Mail, Sparkles } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  ErrorState,
  Seo,
  Skeleton,
  StatusPill,
} from '../../../shared/components/index.js';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { formatDate, formatMoney } from '../../../shared/utils/format.js';
import { publicApi } from '../api/publicApi.js';
import { useBookingWizardStore } from '../hooks/useBookingWizardStore.js';

export default function BookingConfirmationPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const wizard = useBookingWizardStore();

  const cachedMatch =
    wizard.confirmedBooking && String(wizard.confirmedBooking._id) === String(id)
      ? wizard.confirmedBooking
      : null;

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['public-booking-confirmation', id],
    queryFn: () => publicApi.getBooking(id, wizard.publicAccessToken),
    enabled: Boolean(id && !cachedMatch),
  });

  const booking = cachedMatch || data?.booking;
  const accountInvitation = wizard.accountInvitation;

  if (isLoading && !booking) {
    return <Skeleton className="h-96 w-full" />;
  }

  if ((isError || !booking) && !cachedMatch) {
    return (
      <ErrorState
        title="Unable to display booking confirmation"
        description="Please check your confirmation link or sign in to view your stays."
        onRetry={refetch}
      />
    );
  }

  const currency = booking.priceSnapshot?.currency || 'USD';
  const icsUrl = publicApi.getCalendarDownloadUrl(booking._id, wizard.publicAccessToken);
  const portalTarget = user ? '/portal/stays' : '/login';

  return (
    <>
      <Seo
        title={`Reservation Confirmed — ${booking.reference}`}
        description={`Confirmation summary for stay ${booking.reference} at ${booking.branch?.name}.`}
        path={`/book/confirmation/${booking._id}`}
      />

      <div className="mx-auto max-w-3xl space-y-6">
        <Card className="border-success/35">
          <CardBody className="p-8 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-success/12 text-success">
              <CheckCircle2 className="h-7 w-7" strokeWidth={1.5} />
            </div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate">
              Reservation Confirmed
            </p>
            <h1 className="mt-2 font-serif text-4xl font-medium text-ink">
              We Look Forward to Welcoming You
            </h1>
            <p className="mt-2 text-sm text-slate">
              Your stay at <strong>{booking.branch?.name}</strong> is secured.
            </p>

            <div className="mt-6 inline-flex flex-wrap items-center justify-center gap-3 rounded-[var(--radius-card)] border border-line bg-ivory px-6 py-4">
              <span className="text-xs uppercase tracking-[0.14em] text-slate">
                Booking Reference
              </span>
              <span
                data-testid="confirmation-reference"
                className="tabular-nums font-serif text-3xl font-semibold text-ink"
              >
                {booking.reference}
              </span>
              <StatusPill status={booking.status} data-testid="confirmation-status" />
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Itinerary & Settlement Summary" />
          <CardBody className="space-y-4 text-sm">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <span className="block text-xs text-slate">Residence</span>
                <strong className="text-ink">{booking.branch?.name}</strong>
              </div>
              <div>
                <span className="block text-xs text-slate">Dates</span>
                <strong className="text-ink">
                  {formatDate(booking.checkIn, 'EEE, MMM d, yyyy')} —{' '}
                  {formatDate(booking.checkOut, 'EEE, MMM d, yyyy')} ({booking.nights} night
                  {booking.nights > 1 ? 's' : ''})
                </strong>
              </div>
              <div>
                <span className="block text-xs text-slate">Suites</span>
                <strong className="text-ink">
                  {booking.lines
                    ?.map((l) => `${l.quantity}× ${l.roomType?.name || 'Suite'}`)
                    .join(', ')}
                </strong>
              </div>
              <div>
                <span className="block text-xs text-slate">Payment / Guarantee</span>
                <strong className="text-ink">
                  {booking.paidAmountMinor > 0
                    ? `${formatMoney(booking.paidAmountMinor, currency)} Paid (${booking.paymentMethod})`
                    : `${booking.guaranteeType || 'PayAtHotel'} Guarantee`}
                </strong>
              </div>
            </div>

            {booking.extras?.length > 0 && (
              <div className="border-t border-line pt-3">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate">
                  Selected Extras
                </span>
                {booking.extras.map((ex) => (
                  <div key={ex.code} className="flex justify-between text-slate">
                    <span>
                      {ex.name} (×{ex.quantity})
                    </span>
                    <span className="tabular-nums text-ink">
                      {formatMoney(ex.totalMinor, currency)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-baseline justify-between border-t border-line pt-4">
              <span className="font-serif text-xl font-medium text-ink">Total Stay Value</span>
              <span className="tabular-nums font-serif text-2xl font-semibold text-ink">
                {formatMoney(booking.priceSnapshot?.grandTotalMinor || 0, currency)}
              </span>
            </div>

            <div className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-line bg-ivory p-4 text-xs text-slate">
              <Mail className="mt-0.5 h-4 w-4 shrink-0 text-gold" strokeWidth={1.5} />
              <span>
                A confirmation itinerary and calendar attachment (.ics) have been dispatched to{' '}
                <strong className="text-ink">{booking.contact?.email}</strong>.
              </span>
            </div>

            {accountInvitation?.invited && (
              <div
                data-testid="guest-invite-notice"
                className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-gold/40 bg-sand/50 p-4 text-xs text-ink"
              >
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-gold" strokeWidth={1.5} />
                <div>
                  <Badge variant="gold" className="mb-1">
                    Guest Portal Invitation Sent
                  </Badge>
                  <p className="text-slate">
                    We sent an invitation link to <strong>{booking.contact?.email}</strong> so you
                    can set a password and manage your stay in the Guest Portal.
                  </p>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
              <div className="flex flex-wrap gap-3">
                <a
                  href={icsUrl}
                  download={`${booking.reference}.ics`}
                  data-testid="add-to-calendar-link"
                >
                  <Button
                    variant="secondary"
                    leftIcon={<CalendarPlus className="h-4 w-4" strokeWidth={1.5} />}
                  >
                    Add to Calendar (.ics)
                  </Button>
                </a>
                <Link to={portalTarget} data-testid="confirmation-portal-link">
                  <Button>{user ? 'Open Guest Portal' : 'Sign In to Portal'}</Button>
                </Link>
              </div>
              <Button
                variant="ghost"
                onClick={() => {
                  wizard.resetWizard();
                  navigate('/');
                }}
              >
                Return Home
              </Button>
            </div>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
