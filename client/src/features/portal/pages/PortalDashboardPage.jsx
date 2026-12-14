import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ConciergeBell,
  CreditCard,
  Gift,
  MapPin,
  Receipt,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  Skeleton,
} from '../../../shared/components/index.js';
import { Reveal, RevealItem, RevealStagger } from '../../../shared/motion/index.js';
import { formatDate, formatMoney } from '../../../shared/utils/format.js';
import { portalApi } from '../api/portalApi.js';
import { LoyaltyRingCard } from '../components/LoyaltyRingCard.jsx';
import { PreCheckInModal } from '../components/PreCheckInModal.jsx';

function formatBranchLocation(branch) {
  const city = branch?.address?.city || branch?.city || '';
  const country = branch?.address?.country || branch?.country || '';
  return [city, country].filter(Boolean).join(', ') || 'LuxuryStay Residence';
}

export function PortalDashboardPage() {
  const queryClient = useQueryClient();
  const [preCheckBooking, setPreCheckBooking] = useState(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['portal-dashboard'],
    queryFn: () => portalApi.getDashboard(),
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-52 w-full" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full" />
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <ErrorState
        title="Unable to open Guest Portal"
        description="Please retry retrieving your stays and loyalty profile."
        onRetry={refetch}
      />
    );
  }

  const {
    guest,
    nextStay,
    nextStayCountdown,
    loyalty,
    personalisedOffers = [],
    counters = {},
  } = data;
  const currency = nextStay?.priceSnapshot?.currency || nextStay?.branch?.currency || 'USD';

  return (
    <div className="space-y-8" data-testid="portal-dashboard-page">
      <Reveal className="flex flex-col justify-between gap-4 border-b border-line pb-6 sm:flex-row sm:items-end">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold">
            Private Member Concierge
          </span>
          <h1 className="mt-1 font-serif text-4xl font-semibold tracking-tight text-ink">
            Welcome back, {guest?.firstName || 'Guest'}
          </h1>
          <p className="mt-1 text-sm text-slate">
            Manage your upcoming sanctuary stays, pre-check-in formalities, room service, and member
            privileges.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link to="/portal/stays">
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<Calendar className="h-4 w-4" strokeWidth={1.5} />}
            >
              All Stays ({counters.activeStays || 0})
            </Button>
          </Link>
          <Link to="/portal/services">
            <Button size="sm" leftIcon={<ConciergeBell className="h-4 w-4" strokeWidth={1.5} />}>
              Request Service
            </Button>
          </Link>
        </div>
      </Reveal>

      {nextStay ? (
        <Reveal>
          <Card
            className="overflow-hidden border-gold/30 bg-white shadow-sm"
            data-testid="portal-next-stay-card"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12">
              <div className="flex flex-col justify-between bg-navy p-6 text-ivory lg:col-span-4">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-gold-light">
                    {nextStayCountdown?.isCheckedIn ? 'Currently In Residence' : 'Your Next Stay'}
                  </span>
                  <div className="mt-3 font-serif text-5xl font-semibold tabular-nums text-white">
                    {nextStayCountdown?.isCheckedIn ? (
                      'In-House'
                    ) : (
                      <>
                        {nextStayCountdown?.daysUntilCheckIn ?? 0}{' '}
                        <span className="text-xl font-normal text-gold-light">
                          {nextStayCountdown?.daysUntilCheckIn === 1 ? 'Day' : 'Days'}
                        </span>
                      </>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-ivory/80">
                    {nextStayCountdown?.isCheckedIn
                      ? `Departure ${formatDate(nextStay.checkOut)} by ${nextStay.branch?.checkOutTime || '12:00'}`
                      : `Check-in ${formatDate(nextStay.checkIn)} from ${nextStay.branch?.checkInTime || '14:00'}`}
                  </p>
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center rounded-full border border-gold/40 bg-gold/20 px-2.5 py-0.5 font-mono text-xs font-medium text-gold-light">
                    {nextStay.reference}
                  </span>
                  <span className="inline-flex items-center rounded-full border border-ivory/30 bg-white/10 px-2.5 py-0.5 text-xs font-medium text-ivory">
                    {nextStay.status}
                  </span>
                </div>
              </div>

              <div className="flex flex-col justify-between p-6 lg:col-span-8">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <h2 className="font-serif text-2xl font-semibold text-ink">
                      {nextStay.branch?.name || 'LuxuryStay Hotel'}
                    </h2>
                    <p className="flex items-center gap-1.5 text-xs text-slate">
                      <MapPin className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                      {formatBranchLocation(nextStay.branch)}
                    </p>
                    <p className="pt-2 text-sm font-medium text-ink">
                      {(nextStay.lines || [])
                        .map((l) => `${l.quantity}× ${l.roomType?.name || 'Suite'}`)
                        .join(', ')}
                    </p>
                    <p className="text-xs text-slate">
                      {nextStay.nights} night{nextStay.nights === 1 ? '' : 's'} ·{' '}
                      {formatMoney(nextStay.priceSnapshot?.grandTotalMinor || 0, currency)} total
                    </p>
                  </div>

                  {nextStay.status === 'Checked-in' ? (
                    <Badge variant="gold">Resident In-House</Badge>
                  ) : nextStay.preCheckIn?.status === 'Ready' ? (
                    <Badge variant="success">
                      <CheckCircle2 className="mr-1 h-3.5 w-3.5" strokeWidth={1.5} />
                      Pre-Checked-In ({nextStay.preCheckIn.estimatedArrivalTime})
                    </Badge>
                  ) : (
                    <Badge variant="outline">Arrival Check-In Pending</Badge>
                  )}
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-line pt-4">
                  {['Pending', 'Confirmed'].includes(nextStay.status) && (
                    <Button
                      size="sm"
                      leftIcon={<Sparkles className="h-4 w-4" strokeWidth={1.5} />}
                      onClick={() => setPreCheckBooking(nextStay)}
                      data-testid="dashboard-precheckin-btn"
                    >
                      {nextStay.preCheckIn?.status === 'Ready'
                        ? 'Review Pre-Check-In'
                        : 'Digital Pre-Check-In'}
                    </Button>
                  )}
                  <Link to="/portal/stays">
                    <Button size="sm" variant="secondary">
                      Modify Stay
                    </Button>
                  </Link>
                  <Link to="/portal/services">
                    <Button
                      size="sm"
                      variant="secondary"
                      leftIcon={<ConciergeBell className="h-4 w-4" strokeWidth={1.5} />}
                    >
                      In-Room Services
                    </Button>
                  </Link>
                  <Link to="/portal/issues">
                    <Button
                      size="sm"
                      variant="ghost"
                      leftIcon={<Wrench className="h-4 w-4" strokeWidth={1.5} />}
                    >
                      Report Issue
                    </Button>
                  </Link>
                </div>
              </div>
            </div>
          </Card>
        </Reveal>
      ) : (
        <Reveal>
          <EmptyState
            title="No upcoming reservations"
            description="Explore our signature destinations and book your next LuxuryStay escape with member rates."
            action={
              <Link to="/book">
                <Button rightIcon={<ArrowRight className="h-4 w-4" strokeWidth={1.5} />}>
                  Reserve a Stay
                </Button>
              </Link>
            }
          />
        </Reveal>
      )}

      <Reveal>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-gold">
              Loyalty Circle Status
            </p>
            <Link
              to="/portal/loyalty"
              className="text-xs font-medium text-ink underline-offset-4 hover:underline"
            >
              Explore rewards & redeem
            </Link>
          </div>
          <LoyaltyRingCard loyalty={loyalty} />
        </div>
      </Reveal>

      <RevealStagger className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <RevealItem>
          <Link to="/portal/billing" className="block h-full">
            <Card className="h-full transition-shadow hover:shadow-md">
              <CardBody className="flex items-start justify-between">
                <div>
                  <p className="text-xs text-muted">Folio Balance</p>
                  <p className="mt-1 font-serif text-2xl font-semibold tabular-nums text-ink">
                    {formatMoney(
                      counters.outstandingBalanceMinor || 0,
                      counters.outstandingCurrency || 'USD'
                    )}
                  </p>
                  <p className="mt-1 text-xs text-slate">
                    {counters.outstandingFolios
                      ? `${counters.outstandingFolios} open balance ready for card settlement`
                      : 'All folio statements settled'}
                  </p>
                </div>
                <div className="rounded-full bg-sand p-2.5 text-gold">
                  {counters.outstandingBalanceMinor > 0 ? (
                    <CreditCard className="h-5 w-5" strokeWidth={1.5} />
                  ) : (
                    <Receipt className="h-5 w-5" strokeWidth={1.5} />
                  )}
                </div>
              </CardBody>
            </Card>
          </Link>
        </RevealItem>

        <RevealItem>
          <Link to="/portal/services" className="block h-full">
            <Card className="h-full transition-shadow hover:shadow-md">
              <CardBody className="flex items-start justify-between">
                <div>
                  <p className="text-xs text-muted">Concierge Orders</p>
                  <p className="mt-1 font-serif text-2xl font-semibold tabular-nums text-ink">
                    {counters.openServiceRequests || 0} Active
                  </p>
                  <p className="mt-1 text-xs text-slate">
                    Browse dining, spa rituals, transfers & wake-up calls
                  </p>
                </div>
                <div className="rounded-full bg-sand p-2.5 text-gold">
                  <ConciergeBell className="h-5 w-5" strokeWidth={1.5} />
                </div>
              </CardBody>
            </Card>
          </Link>
        </RevealItem>

        <RevealItem>
          <Link to="/portal/issues" className="block h-full">
            <Card className="h-full transition-shadow hover:shadow-md">
              <CardBody className="flex items-start justify-between">
                <div>
                  <p className="text-xs text-muted">Room Assistance</p>
                  <p className="mt-1 font-serif text-2xl font-semibold tabular-nums text-ink">
                    {counters.openMaintenanceTickets || 0} Open
                  </p>
                  <p className="mt-1 text-xs text-slate">
                    Report any suite issue with live technician updates
                  </p>
                </div>
                <div className="rounded-full bg-sand p-2.5 text-gold">
                  <AlertTriangle className="h-5 w-5" strokeWidth={1.5} />
                </div>
              </CardBody>
            </Card>
          </Link>
        </RevealItem>
      </RevealStagger>

      <Reveal>
        <Card>
          <CardHeader
            title="Curated Member Privileges & Offers"
            subtitle={`Tailored to your ${loyalty?.currentTier?.name || 'Silver'} status`}
            action={
              <Link to="/book">
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={<Gift className="h-4 w-4" strokeWidth={1.5} />}
                >
                  Book With Offer
                </Button>
              </Link>
            }
          />
          <CardBody>
            {personalisedOffers.length === 0 ? (
              <div className="rounded-[var(--radius-control)] border border-line bg-ivory p-4 text-sm text-slate">
                Your {loyalty?.currentTier?.name || 'Silver'} privileges include{' '}
                {(loyalty?.currentTier?.perks || []).join(' · ')}.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {personalisedOffers.map((offer) => (
                  <div
                    key={offer._id}
                    className="flex flex-col justify-between rounded-[var(--radius-card)] border border-line bg-ivory p-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="gold">{offer.discountLabel}</Badge>
                        <span className="font-mono text-xs font-semibold tracking-wider text-ink">
                          {offer.code}
                        </span>
                      </div>
                      <p className="font-medium text-ink">{offer.description}</p>
                      <p className="text-xs text-muted">
                        Valid at {offer.branchName} · Min {offer.minNights} night
                        {offer.minNights === 1 ? '' : 's'}
                      </p>
                    </div>
                    <div className="mt-3 pt-2 text-xs text-slate">
                      Apply code <span className="font-semibold text-ink">{offer.code}</span> during
                      online reservation.
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </Reveal>

      <PreCheckInModal
        open={Boolean(preCheckBooking)}
        booking={preCheckBooking}
        defaultPreferences={guest?.preferences || {}}
        onClose={() => setPreCheckBooking(null)}
        onCompleted={() => {
          queryClient.invalidateQueries({ queryKey: ['portal-dashboard'] });
          queryClient.invalidateQueries({ queryKey: ['portal-stays'] });
        }}
      />
    </div>
  );
}
