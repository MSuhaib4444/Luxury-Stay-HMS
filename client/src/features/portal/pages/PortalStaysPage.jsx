import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Calendar,
  CheckCircle2,
  CreditCard,
  Crown,
  FileDown,
  MapPin,
  Sparkles,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  ErrorState,
  Skeleton,
  StatusPill,
  toast,
} from '../../../shared/components/index.js';
import { Reveal } from '../../../shared/motion/index.js';
import { formatDate, formatMoney } from '../../../shared/utils/format.js';
import { portalApi, triggerBlobDownload } from '../api/portalApi.js';
import { PortalBookingDrawer } from '../components/PortalBookingDrawer.jsx';
import { PortalInvoicePayModal } from '../components/PortalInvoicePayModal.jsx';
import { PreCheckInModal } from '../components/PreCheckInModal.jsx';

const FILTERS = [
  { id: 'all', label: 'All Stays' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'current', label: 'In Residence' },
  { id: 'past', label: 'Past & Cancelled' },
];

export function PortalStaysPage() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState('all');
  const [drawerBookingId, setDrawerBookingId] = useState(null);
  const [preCheckBooking, setPreCheckBooking] = useState(null);
  const [payFolio, setPayFolio] = useState(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['portal-stays', filter],
    queryFn: () => portalApi.listStays({ filter, limit: 30 }),
  });

  const handleDownloadConfirmation = async (booking) => {
    try {
      const blob = await portalApi.downloadConfirmationPdf(booking._id);
      triggerBlobDownload(blob, `${booking.reference}-confirmation.pdf`);
    } catch {
      toast.error('Unable to download confirmation PDF');
    }
  };

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['portal-stays'] });
    queryClient.invalidateQueries({ queryKey: ['portal-dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['portal-billing'] });
  };

  const items = data?.items || [];

  return (
    <div className="space-y-6" data-testid="portal-stays-page">
      <Reveal className="flex flex-col justify-between gap-4 border-b border-line pb-5 sm:flex-row sm:items-end">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold">
            Reservations & Itineraries
          </span>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">My Stays</h1>
          <p className="mt-1 text-sm text-slate">
            Complete pre-check-in, update stay requests, review cancellation fees, or download
            documents.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 rounded-[var(--radius-control)] border border-line bg-white p-1">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              data-testid={`stays-filter-${f.id}`}
              className={`rounded px-3 py-1.5 text-xs font-medium transition ${
                filter === f.id
                  ? 'bg-navy text-ivory'
                  : 'text-slate hover:bg-sand/50 hover:text-ink'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </Reveal>

      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full" />
        </div>
      ) : isError ? (
        <ErrorState
          title="Unable to load your stays"
          description="Please retry retrieving your reservation list."
          onRetry={refetch}
        />
      ) : items.length === 0 ? (
        <EmptyState
          title="No stays in this view"
          description="Try switching to All Stays or book a new escape across our properties."
        />
      ) : (
        <div className="space-y-4" data-testid="portal-stays-list">
          {items.map((b) => {
            const currency = b.priceSnapshot?.currency || b.branch?.currency || 'USD';
            const canPreCheck = ['Pending', 'Confirmed'].includes(b.status);
            return (
              <Card
                key={b._id}
                className="overflow-hidden border-line bg-white transition-shadow hover:shadow-md"
                data-testid={`portal-stay-card-${b.reference}`}
              >
                <CardBody className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-ink">
                        {b.reference}
                      </span>
                      <StatusPill status={b.status} />
                      {b.preCheckIn?.status === 'Ready' && (
                        <Badge variant="success">
                          <CheckCircle2 className="mr-1 h-3 w-3" strokeWidth={1.5} />
                          Pre-Checked-In
                        </Badge>
                      )}
                      {b.upgradeRequest?.requested && (
                        <Badge variant="gold">
                          <Crown className="mr-1 h-3 w-3" strokeWidth={1.5} />
                          Upgrade {b.upgradeRequest.status}
                        </Badge>
                      )}
                    </div>

                    <div>
                      <h2 className="font-serif text-xl font-semibold text-ink">
                        {b.branch?.name || 'LuxuryStay Hotel'}
                      </h2>
                      <p className="flex items-center gap-1.5 text-xs text-slate">
                        <MapPin className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                        {[
                          b.branch?.address?.city || b.branch?.city,
                          b.branch?.address?.country || b.branch?.country,
                        ]
                          .filter(Boolean)
                          .join(', ') || 'LuxuryStay Residence'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate">
                      <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                        <Calendar className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                        {formatDate(b.checkIn)} — {formatDate(b.checkOut)} ({b.nights} nights)
                      </span>
                      <span>
                        {(b.lines || [])
                          .map((l) => `${l.quantity}× ${l.roomType?.name || 'Suite'}`)
                          .join(', ')}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col items-start gap-3 border-t border-line pt-4 lg:items-end lg:border-t-0 lg:pt-0">
                    <div className="lg:text-right">
                      <p className="text-xs text-muted">
                        {b.folio ? `Folio ${b.folio.folioNumber} Balance` : 'Total Stay'}
                      </p>
                      <p className="font-serif text-2xl font-semibold tabular-nums text-ink">
                        {b.folio
                          ? formatMoney(b.folio.balanceMinor, b.folio.currency || currency)
                          : formatMoney(b.priceSnapshot?.grandTotalMinor || 0, currency)}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {canPreCheck && (
                        <Button
                          size="sm"
                          leftIcon={<Sparkles className="h-4 w-4" strokeWidth={1.5} />}
                          onClick={() => setPreCheckBooking(b)}
                          data-testid={`precheckin-btn-${b.reference}`}
                        >
                          {b.preCheckIn?.status === 'Ready' ? 'Pre-Check-In Ready' : 'Pre-Check-In'}
                        </Button>
                      )}
                      {b.folio && b.folio.balanceMinor > 0 && (
                        <Button
                          size="sm"
                          variant="secondary"
                          leftIcon={<CreditCard className="h-4 w-4" strokeWidth={1.5} />}
                          onClick={() => setPayFolio({ ...b.folio, booking: b })}
                          data-testid={`pay-folio-btn-${b.reference}`}
                        >
                          Pay Folio
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="secondary"
                        leftIcon={<FileDown className="h-4 w-4" strokeWidth={1.5} />}
                        onClick={() => handleDownloadConfirmation(b)}
                      >
                        PDF
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setDrawerBookingId(b._id)}
                        data-testid={`manage-stay-btn-${b.reference}`}
                      >
                        Manage
                      </Button>
                    </div>
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      <PortalBookingDrawer
        open={Boolean(drawerBookingId)}
        bookingId={drawerBookingId}
        onClose={() => setDrawerBookingId(null)}
        onUpdated={refreshAll}
        onStartPreCheckIn={(b) => setPreCheckBooking(b)}
        onPayFolio={(f) => setPayFolio(f)}
      />

      <PreCheckInModal
        open={Boolean(preCheckBooking)}
        booking={preCheckBooking}
        onClose={() => setPreCheckBooking(null)}
        onCompleted={refreshAll}
      />

      <PortalInvoicePayModal
        open={Boolean(payFolio)}
        folio={payFolio}
        onClose={() => setPayFolio(null)}
        onPaid={refreshAll}
      />
    </div>
  );
}
