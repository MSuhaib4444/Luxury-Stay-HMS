import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { AlertTriangle } from 'lucide-react';
import {
  Button,
  Container,
  EmptyState,
  Section,
  Seo,
  Stepper,
} from '../../../shared/components/index.js';
import { PageTransition } from '../../../shared/motion/index.js';
import { publicApi } from '../api/publicApi.js';
import { useBookingWizardStore } from '../hooks/useBookingWizardStore.js';
import { BookingSummarySidebar } from '../components/BookingSummarySidebar.jsx';

const BOOKING_STEPS = ['Room & Rate', 'Extras', 'Guest Details', 'Review & Pay'];

function resolveStepIndex(pathname) {
  if (pathname.includes('/book/extras')) return 1;
  if (pathname.includes('/book/details')) return 2;
  if (pathname.includes('/book/review')) return 3;
  if (pathname.includes('/book/confirmation')) return 4;
  return 0;
}

export default function BookingWizardLayout() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const stepIdx = resolveStepIndex(pathname);
  const isConfirmation = pathname.includes('/book/confirmation');

  const wizard = useBookingWizardStore();
  const [holdExpired, setHoldExpired] = useState(false);

  const { data: branchesData } = useQuery({
    queryKey: ['public-branches'],
    queryFn: publicApi.listBranches,
  });
  const branches = branchesData?.items || [];
  const activeBranch = branches.find((b) => String(b._id) === String(wizard.branchId)) || null;

  const { data: branchDetail } = useQuery({
    queryKey: ['public-branch-detail', wizard.branchId],
    queryFn: () => publicApi.getBranchDetail(wizard.branchId),
    enabled: Boolean(wizard.branchId),
  });

  const roomTypes = branchDetail?.roomTypes || [];
  const ratePlans = branchDetail?.ratePlans || [];
  const activeRoomType = roomTypes.find((r) => String(r._id) === String(wizard.roomTypeId)) || null;
  const activeRatePlan = ratePlans.find((r) => String(r._id) === String(wizard.ratePlanId)) || null;

  useEffect(() => {
    if (isConfirmation || !wizard.holdToken) {
      setHoldExpired(false);
      return;
    }
    if (wizard.holdExpiresAt && new Date(wizard.holdExpiresAt).getTime() <= Date.now()) {
      setHoldExpired(true);
      return;
    }
    let active = true;
    publicApi
      .getHold(wizard.holdToken)
      .then((res) => {
        if (active && res?.hold?.expired) {
          setHoldExpired(true);
        } else if (active) {
          setHoldExpired(false);
        }
      })
      .catch(() => {
        if (active) setHoldExpired(true);
      });
    return () => {
      active = false;
    };
  }, [wizard.holdToken, wizard.holdExpiresAt, isConfirmation]);

  const { data: quote, isFetching: loadingQuote } = useQuery({
    queryKey: [
      'wizard-quote',
      wizard.branchId,
      wizard.roomTypeId,
      wizard.ratePlanId,
      wizard.checkIn,
      wizard.checkOut,
      wizard.adults,
      wizard.children,
      wizard.quantity,
      wizard.promoCode,
      wizard.extras,
    ],
    queryFn: () =>
      publicApi.quote({
        branchId: wizard.branchId,
        roomTypeId: wizard.roomTypeId,
        ratePlanId: wizard.ratePlanId || null,
        checkIn: wizard.checkIn,
        checkOut: wizard.checkOut,
        adults: wizard.adults || 2,
        children: wizard.children || 0,
        quantity: wizard.quantity || 1,
        promoCode: wizard.promoCode || null,
        extras: wizard.extras || [],
      }),
    enabled: Boolean(
      !isConfirmation && wizard.branchId && wizard.roomTypeId && wizard.checkIn && wizard.checkOut
    ),
    retry: false,
  });

  if (isConfirmation) {
    return (
      <Section variant="ivory" className="py-10 md:py-16">
        <Container className="px-0">
          <Outlet context={{ activeBranch, branches }} />
        </Container>
      </Section>
    );
  }

  if (!wizard.branchId || !wizard.roomTypeId || !wizard.checkIn || !wizard.checkOut) {
    return (
      <>
        <Seo title="Start Reservation" path={pathname} />
        <Section variant="ivory" className="py-16">
          <EmptyState
            title="Choose your dates and suite first"
            description="Search live availability across our residences to begin your reservation."
            actionLabel="Check Availability"
            onAction={() => navigate('/availability')}
          />
        </Section>
      </>
    );
  }

  const fallbackNights =
    wizard.checkIn && wizard.checkOut
      ? Math.max(
          1,
          differenceInCalendarDays(parseISO(wizard.checkOut), parseISO(wizard.checkIn)) || 1
        )
      : 1;

  return (
    <>
      <Seo title="Complete Your Reservation" path={pathname} />

      <Section variant="ivory" className="py-10 md:py-14">
        <div className="mb-8 border-b border-line pb-6">
          <div className="mb-2 flex items-center gap-2.5">
            <span className="h-px w-6 bg-gold" aria-hidden="true" />
            <span className="text-xs font-semibold uppercase tracking-[0.16em] text-ink">
              Online Reservation
            </span>
          </div>
          <h1 className="mb-6 font-serif text-3xl font-medium text-ink md:text-4xl">
            {BOOKING_STEPS[stepIdx]}
          </h1>
          <Stepper steps={BOOKING_STEPS} currentStep={stepIdx} showProgressBar />
        </div>

        {holdExpired && (
          <div
            role="alert"
            data-testid="hold-expired-banner"
            className="mb-6 flex flex-col items-start justify-between gap-4 rounded-[var(--radius-card)] border border-danger/40 bg-danger/10 p-5 sm:flex-row sm:items-center"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger" strokeWidth={1.5} />
              <div>
                <p className="font-semibold text-ink">Your suite hold has expired</p>
                <p className="mt-0.5 text-sm text-slate">
                  For fairness to all guests, temporary holds release after the countdown window.
                  Restart your search to lock current availability.
                </p>
              </div>
            </div>
            <Link
              to={`/availability?branchId=${wizard.branchId}&checkIn=${wizard.checkIn}&checkOut=${wizard.checkOut}&adults=${wizard.adults}&children=${wizard.children}`}
              onClick={() => wizard.clearHold()}
            >
              <Button size="sm" variant="danger">
                Restart Search
              </Button>
            </Link>
          </div>
        )}

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <PageTransition key={pathname}>
              <Outlet
                context={{
                  activeBranch: branchDetail?.branch || activeBranch,
                  activeRoomType,
                  activeRatePlan,
                  roomTypes,
                  ratePlans,
                  quote,
                  holdExpired,
                  setHoldExpired,
                }}
              />
            </PageTransition>
          </div>

          <div className="lg:col-span-4">
            <BookingSummarySidebar
              branch={branchDetail?.branch || activeBranch}
              roomType={activeRoomType}
              ratePlan={activeRatePlan}
              checkIn={wizard.checkIn}
              checkOut={wizard.checkOut}
              nights={quote?.nights || fallbackNights}
              adults={wizard.adults}
              childrenCount={wizard.children}
              quantity={wizard.quantity}
              quote={quote}
              loadingQuote={loadingQuote}
              holdExpiresAt={wizard.holdExpiresAt}
              onHoldExpire={() => setHoldExpired(true)}
            />
          </div>
        </div>
      </Section>
    </>
  );
}
