import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { Badge, Button, Can, PageHeader, Tabs } from '../../../shared/components/index.js';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { reservationsApi } from '../api/reservationsApi.js';
import { AllReservationsListView } from '../components/AllReservationsListView.jsx';
import { DayListsView } from '../components/DayListsView.jsx';
import { NewReservationWizardModal } from '../components/NewReservationWizardModal.jsx';
import { ReservationCalendarView } from '../components/ReservationCalendarView.jsx';
import { ReservationDetailDrawer } from '../components/ReservationDetailDrawer.jsx';
import { useReservationSocket } from '../hooks/useReservationSocket.js';

export default function ReservationsWorkspacePage({ socketFactory = null }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeView = searchParams.get('view') || 'calendar';

  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  const user = useAuthStore((s) => s.user);
  const fallbackBranchId =
    selectedBranchId || user?.branches?.[0]?._id || user?.branches?.[0] || null;

  const [selectedBookingId, setSelectedBookingId] = useState(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardPrefill, setWizardPrefill] = useState(null);

  const { data: calendarMeta } = useQuery({
    queryKey: ['reservation-calendar', fallbackBranchId || 'default', 'meta'],
    queryFn: () =>
      reservationsApi.getCalendar({
        branchId: fallbackBranchId || undefined,
        days: 7,
      }),
  });

  const resolvedBranchId = calendarMeta?.branchId || fallbackBranchId;
  const branchName = calendarMeta?.branch?.name || null;
  const currency = calendarMeta?.branch?.currency || 'USD';
  const roomTypes = calendarMeta?.roomTypes || [];

  useReservationSocket({ branchId: resolvedBranchId, socketFactory });

  const openNewWizard = (prefill = null) => {
    setWizardPrefill(prefill);
    setWizardOpen(true);
  };

  const tabs = [
    {
      id: 'calendar',
      label: 'Tape Chart Calendar',
      content: (
        <ReservationCalendarView
          branchId={resolvedBranchId}
          onSelectBooking={setSelectedBookingId}
          onStartNewBooking={openNewWizard}
        />
      ),
    },
    {
      id: 'day-lists',
      label: 'Arrivals, Departures & In-House',
      content: (
        <DayListsView
          branchId={resolvedBranchId}
          roomTypes={roomTypes}
          onSelectBooking={setSelectedBookingId}
        />
      ),
    },
    {
      id: 'all',
      label: 'All Reservations',
      content: (
        <AllReservationsListView
          branchId={resolvedBranchId}
          onSelectBooking={setSelectedBookingId}
        />
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Front Desk & Reservations"
        title="Reservations & Tape Chart"
        subtitle="Manage room assignments, date shifts, group stays, and daily arrivals and departures."
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            {branchName && (
              <Badge variant="gold">
                {branchName} {calendarMeta?.branch?.code ? `(${calendarMeta.branch.code})` : ''}
              </Badge>
            )}
            <Can permission="bookings.create">
              <Button
                type="button"
                onClick={() => openNewWizard(null)}
                data-testid="new-reservation-btn"
              >
                <Plus className="h-4 w-4" strokeWidth={1.5} />
                New Reservation
              </Button>
            </Can>
          </div>
        }
      />

      <Tabs
        tabs={tabs}
        activeId={activeView}
        onChange={(nextId) => setSearchParams({ view: nextId }, { replace: true })}
      />

      <ReservationDetailDrawer
        bookingId={selectedBookingId}
        open={Boolean(selectedBookingId)}
        onClose={() => setSelectedBookingId(null)}
      />

      <NewReservationWizardModal
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        branchId={resolvedBranchId}
        currency={currency}
        prefill={wizardPrefill}
        onCreated={(booking) => {
          if (booking?._id) setSelectedBookingId(booking._id);
        }}
      />
    </div>
  );
}
