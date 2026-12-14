import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, ArrowRight, UserCheck } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, Input } from '../../../shared/components/index.js';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { publicApi } from '../api/publicApi.js';
import { useBookingWizardStore } from '../hooks/useBookingWizardStore.js';

const guestDetailsSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(80),
  lastName: z.string().trim().min(1, 'Last name is required').max(80),
  email: z.string().trim().email('Please enter a valid email address'),
  phone: z.string().trim().min(5, 'Phone number is required').max(40),
});

export default function BookingStepDetailsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { holdExpired, setHoldExpired } = useOutletContext();
  const user = useAuthStore((s) => s.user);
  const wizard = useBookingWizardStore();
  const [serverError, setServerError] = useState('');

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(guestDetailsSchema),
    defaultValues: {
      firstName: wizard.contact.firstName || user?.firstName || '',
      lastName: wizard.contact.lastName || user?.lastName || '',
      email: wizard.contact.email || user?.email || '',
      phone: wizard.contact.phone || user?.phone || '',
    },
  });

  useEffect(() => {
    if (!user) return;
    if (!wizard.contact.firstName && user.firstName) setValue('firstName', user.firstName);
    if (!wizard.contact.lastName && user.lastName) setValue('lastName', user.lastName);
    if (!wizard.contact.email && user.email) setValue('email', user.email);
    if (!wizard.contact.phone && user.phone) setValue('phone', user.phone);
  }, [user, wizard.contact, setValue]);

  const onSubmit = async (values) => {
    setServerError('');
    wizard.setContact(values);

    try {
      const res = await publicApi.createOrUpdateBooking(
        {
          holdToken: wizard.holdToken || undefined,
          branchId: wizard.branchId,
          roomTypeId: wizard.roomTypeId,
          ratePlanId: wizard.ratePlanId || null,
          quantity: wizard.quantity || 1,
          checkIn: wizard.checkIn,
          checkOut: wizard.checkOut,
          adults: wizard.adults || 2,
          children: wizard.children || 0,
          promoCode: wizard.promoCode || null,
          extras: wizard.extras || [],
          specialRequests: wizard.specialRequests || '',
          contact: values,
          consents: wizard.consents,
        },
        wizard.publicAccessToken
      );

      wizard.setPreparedBooking({
        bookingId: res.booking._id,
        publicAccessToken: res.publicAccessToken || wizard.publicAccessToken,
        holdExpiresAt: res.booking.holdExpiresAt || wizard.holdExpiresAt,
        holdToken: res.holdToken || wizard.holdToken,
      });
      navigate('/book/review');
    } catch (err) {
      const msg = err?.response?.data?.message || 'Unable to prepare reservation.';
      if (/expired/i.test(msg)) setHoldExpired(true);
      setServerError(msg);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Guest Details"
        subtitle="We use your contact details solely for reservation confirmation and pre-arrival coordination."
      />
      <CardBody className="space-y-5">
        {user ? (
          <div className="flex items-center gap-2.5 rounded-[var(--radius-control)] border border-success/35 bg-success/10 px-4 py-3 text-sm text-ink">
            <UserCheck className="h-4 w-4 text-success" strokeWidth={1.5} />
            <span>
              Signed in as <strong>{user.email}</strong> — your guest profile details are prefilled
              below.
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-line bg-ivory px-4 py-3 text-xs text-slate">
            <span>
              Checking out as a guest — we will email a complimentary Guest Portal invitation once
              your stay is confirmed.
            </span>
            <Link
              to="/login"
              state={{ from: location }}
              className="font-semibold text-ink underline decoration-gold underline-offset-4"
            >
              Sign In Instead
            </Link>
          </div>
        )}

        {serverError && (
          <div
            role="alert"
            className="rounded-[var(--radius-control)] border border-danger/35 bg-danger/10 p-3.5 text-sm text-danger"
          >
            {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="First Name"
              required
              autoComplete="given-name"
              error={errors.firstName?.message}
              data-testid="guest-first-name"
              {...register('firstName')}
            />
            <Input
              label="Last Name"
              required
              autoComplete="family-name"
              error={errors.lastName?.message}
              data-testid="guest-last-name"
              {...register('lastName')}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Email Address"
              type="email"
              required
              autoComplete="email"
              error={errors.email?.message}
              data-testid="guest-email"
              {...register('email')}
            />
            <Input
              label="Mobile / Phone Number"
              type="tel"
              required
              autoComplete="tel"
              placeholder="+41 22 555 0199"
              error={errors.phone?.message}
              data-testid="guest-phone"
              {...register('phone')}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
            <Button
              type="button"
              variant="secondary"
              leftIcon={<ArrowLeft className="h-4 w-4" strokeWidth={1.5} />}
              onClick={() => navigate('/book/extras')}
            >
              Back to Extras
            </Button>
            <Button
              type="submit"
              size="lg"
              loading={isSubmitting}
              disabled={holdExpired}
              rightIcon={<ArrowRight className="h-4 w-4" strokeWidth={1.5} />}
              data-testid="step3-continue-btn"
            >
              Continue to Review &amp; Payment
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}
