import { useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Building2, CreditCard, ShieldCheck } from 'lucide-react';
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  DummyCardPayment,
  Skeleton,
  toast,
} from '../../../shared/components/index.js';
import { formatDate, formatMoney } from '../../../shared/utils/format.js';
import { publicApi } from '../api/publicApi.js';
import { useBookingWizardStore } from '../hooks/useBookingWizardStore.js';

export default function BookingStepReviewPage() {
  const navigate = useNavigate();
  const { activeBranch, holdExpired, setHoldExpired } = useOutletContext();
  const wizard = useBookingWizardStore();

  const [paymentChoice, setPaymentChoice] = useState('Card'); // 'Card' | 'PayAtHotel'
  const [termsError, setTermsError] = useState('');
  const [confirmError, setConfirmError] = useState('');
  const [confirmingPayAtHotel, setConfirmingPayAtHotel] = useState(false);

  useEffect(() => {
    if (!wizard.bookingId) {
      navigate('/book/details', { replace: true });
    }
  }, [wizard.bookingId, navigate]);

  const { data, isLoading } = useQuery({
    queryKey: ['public-booking-review', wizard.bookingId],
    queryFn: () => publicApi.getBooking(wizard.bookingId, wizard.publicAccessToken),
    enabled: Boolean(wizard.bookingId),
  });

  const booking = data?.booking;
  const currency = booking?.priceSnapshot?.currency || activeBranch?.currency || 'USD';
  const grandTotalMinor = booking?.priceSnapshot?.grandTotalMinor || 0;
  const depositMinor = booking?.priceSnapshot?.depositRequiredMinor || 0;
  const chargeAmountMinor = depositMinor > 0 ? depositMinor : grandTotalMinor;
  const paymentMode = depositMinor > 0 && depositMinor < grandTotalMinor ? 'deposit' : 'full';

  const handleConfirmPayAtHotel = async () => {
    setTermsError('');
    setConfirmError('');
    if (!wizard.consents.termsAccepted) {
      setTermsError('Please accept the booking terms and cancellation policy before confirming.');
      return;
    }

    setConfirmingPayAtHotel(true);
    try {
      const res = await publicApi.confirmPayAtHotel(
        wizard.bookingId,
        {
          termsAccepted: true,
          marketingEmail: Boolean(wizard.consents.marketingEmail),
          method: 'PayAtHotel',
        },
        wizard.publicAccessToken
      );

      wizard.setConfirmedOutcome({
        booking: res.booking,
        accountInvitation: res.accountInvitation,
      });
      toast.success('Reservation confirmed with Pay at Hotel guarantee.');
      navigate(`/book/confirmation/${res.booking._id}`, { replace: true });
    } catch (err) {
      const msg = err?.response?.data?.message || 'Unable to confirm reservation.';
      if (/expired/i.test(msg)) setHoldExpired(true);
      setConfirmError(msg);
    } finally {
      setConfirmingPayAtHotel(false);
    }
  };

  if (isLoading || !booking) {
    return <Skeleton className="h-96 w-full" />;
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="Review Reservation Details"
          subtitle={`Hold Reference ${booking.reference}`}
        />
        <CardBody className="space-y-4 text-sm">
          <div className="grid grid-cols-1 gap-4 rounded-[var(--radius-control)] border border-line bg-ivory p-4 sm:grid-cols-2">
            <div>
              <span className="block text-xs text-slate">Guest</span>
              <strong className="text-ink">
                {booking.contact?.firstName} {booking.contact?.lastName}
              </strong>
              <p className="text-xs text-slate">
                {booking.contact?.email} · {booking.contact?.phone}
              </p>
            </div>
            <div>
              <span className="block text-xs text-slate">Stay Window</span>
              <strong className="text-ink">
                {formatDate(booking.checkIn, 'MMM d, yyyy')} —{' '}
                {formatDate(booking.checkOut, 'MMM d, yyyy')}
              </strong>
              <p className="text-xs text-slate">
                {booking.nights} night(s) · {booking.adults} adult(s)
                {booking.children > 0 ? `, ${booking.children} child(ren)` : ''}
              </p>
            </div>
          </div>

          {booking.extras?.length > 0 && (
            <div>
              <h2 className="mb-2 font-serif text-lg font-medium text-ink">Selected Extras</h2>
              <ul className="space-y-1 text-slate">
                {booking.extras.map((ex) => (
                  <li key={ex.code} className="flex justify-between">
                    <span>
                      {ex.name} (×{ex.quantity})
                    </span>
                    <span className="tabular-nums font-medium text-ink">
                      {formatMoney(ex.totalMinor, currency)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {booking.specialRequests && (
            <div className="rounded-[var(--radius-control)] border border-line bg-white p-3 text-xs text-slate">
              <strong className="text-ink">Special Requests:</strong> {booking.specialRequests}
            </div>
          )}

          <div className="space-y-3 border-t border-line pt-4">
            <Checkbox
              label="I accept the reservation terms, property check-in rules, and cancellation policy"
              description={
                <span>
                  Review{' '}
                  <Link to="/terms" target="_blank" className="underline decoration-gold">
                    Terms &amp; Conditions
                  </Link>{' '}
                  and{' '}
                  <Link to="/privacy" target="_blank" className="underline decoration-gold">
                    Privacy Policy
                  </Link>
                  .
                </span>
              }
              checked={Boolean(wizard.consents.termsAccepted)}
              onChange={(e) => {
                wizard.setConsents({ termsAccepted: e.target.checked });
                if (e.target.checked) setTermsError('');
              }}
              error={termsError}
              data-testid="consent-terms-checkbox"
            />
            <Checkbox
              label="Send me seasonal openings and member privileges from LuxuryStay Journal"
              checked={Boolean(wizard.consents.marketingEmail)}
              onChange={(e) => wizard.setConsents({ marketingEmail: e.target.checked })}
              data-testid="consent-marketing-checkbox"
            />
          </div>
        </CardBody>
      </Card>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => setPaymentChoice('Card')}
          data-testid="method-card-btn"
          className={`flex items-start gap-3 rounded-[var(--radius-card)] border p-4 text-left transition-colors ${
            paymentChoice === 'Card'
              ? 'border-gold bg-sand/50'
              : 'border-line bg-white hover:border-gold/60'
          }`}
        >
          <CreditCard className="mt-0.5 h-5 w-5 shrink-0 text-gold" strokeWidth={1.5} />
          <div>
            <p className="font-serif text-lg font-medium text-ink">Pay Now by Card</p>
            <p className="text-xs text-slate">
              Simulated payment terminal ({formatMoney(chargeAmountMinor, currency)} due now)
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setPaymentChoice('PayAtHotel')}
          data-testid="method-pay-at-hotel-btn"
          className={`flex items-start gap-3 rounded-[var(--radius-card)] border p-4 text-left transition-colors ${
            paymentChoice === 'PayAtHotel'
              ? 'border-gold bg-sand/50'
              : 'border-line bg-white hover:border-gold/60'
          }`}
        >
          <Building2 className="mt-0.5 h-5 w-5 shrink-0 text-gold" strokeWidth={1.5} />
          <div>
            <p className="font-serif text-lg font-medium text-ink">Pay at Hotel Guarantee</p>
            <p className="text-xs text-slate">
              No card charged today; settle your folio upon arrival.
            </p>
          </div>
        </button>
      </div>

      {paymentChoice === 'Card' ? (
        <div className="space-y-3">
          {!wizard.consents.termsAccepted && (
            <p className="text-xs font-medium text-warning">
              Accept the reservation terms checkbox above to authorise payment.
            </p>
          )}
          <DummyCardPayment
            amountMinor={chargeAmountMinor}
            currency={currency}
            bookingId={booking._id}
            mode={paymentMode}
            defaultName={`${booking.contact?.firstName || ''} ${booking.contact?.lastName || ''}`.trim()}
            defaultEmail={booking.contact?.email || ''}
            holdExpiresAt={booking.holdExpiresAt || wizard.holdExpiresAt}
            disabled={holdExpired || !wizard.consents.termsAccepted}
            extraPayload={{
              termsAccepted: Boolean(wizard.consents.termsAccepted),
              marketingEmail: Boolean(wizard.consents.marketingEmail),
            }}
            onHoldExpired={() => setHoldExpired(true)}
            onCreateIntent={(payload) =>
              publicApi.createPaymentIntent(payload, wizard.publicAccessToken)
            }
            onConfirmIntent={(intentId, payload) =>
              publicApi.confirmPaymentIntent(intentId, payload, wizard.publicAccessToken)
            }
            onSuccess={(res) => {
              wizard.setConfirmedOutcome({
                booking: res.booking,
                accountInvitation: res.accountInvitation,
              });
              toast.success('Payment verified and reservation confirmed.');
              navigate(`/book/confirmation/${res.booking._id}`, { replace: true });
            }}
          />
        </div>
      ) : (
        <Card>
          <CardBody className="space-y-4">
            <div className="flex items-start gap-3 rounded-[var(--radius-control)] border border-line bg-ivory p-4 text-sm text-slate">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-success" strokeWidth={1.5} />
              <div>
                <p className="font-semibold text-ink">Pay at Hotel Guarantee</p>
                <p className="mt-1 text-xs">
                  Your suite is confirmed immediately with zero advance charge. Present your photo
                  ID and preferred settlement method at check-in.
                </p>
              </div>
            </div>

            {confirmError && (
              <p role="alert" className="text-sm font-medium text-danger">
                {confirmError}
              </p>
            )}

            <Button
              size="lg"
              loading={confirmingPayAtHotel}
              disabled={holdExpired}
              onClick={handleConfirmPayAtHotel}
              className="w-full"
              data-testid="confirm-pay-at-hotel-btn"
            >
              Confirm Reservation (Pay at Hotel)
            </Button>
          </CardBody>
        </Card>
      )}

      <div>
        <Button
          variant="ghost"
          leftIcon={<ArrowLeft className="h-4 w-4" strokeWidth={1.5} />}
          onClick={() => navigate('/book/details')}
        >
          Back to Guest Details
        </Button>
      </div>
    </div>
  );
}
