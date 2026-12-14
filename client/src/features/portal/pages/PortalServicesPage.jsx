import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlarmClock, Car, Star } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  Input,
  Select,
  Skeleton,
  StatusPill,
  Tabs,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { Reveal } from '../../../shared/motion/index.js';
import { formatDate, formatMoney } from '../../../shared/utils/format.js';
import { servicesApi } from '../../services/api/servicesApi.js';
import { ServiceMenuCart } from '../../services/components/ServiceMenuCart.jsx';
import { portalApi } from '../api/portalApi.js';

export function PortalServicesPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState('catalogue');
  const [selectedBookingId, setSelectedBookingId] = useState('');
  const [ratingMap, setRatingMap] = useState({});
  const [ratingSubmitting, setRatingSubmitting] = useState('');

  const [wakeAt, setWakeAt] = useState('');
  const [wakeRecurrence, setWakeRecurrence] = useState('Once');
  const [wakeNotes, setWakeNotes] = useState('');
  const [savingWake, setSavingWake] = useState(false);

  const [pickupTime, setPickupTime] = useState('');
  const [flightNumber, setFlightNumber] = useState('');
  const [vehicleType, setVehicleType] = useState('Mercedes S-Class Sedan');
  const [pickupLocation, setPickupLocation] = useState('');
  const [dropoffLocation, setDropoffLocation] = useState('');
  const [transportNotes, setTransportNotes] = useState('');
  const [savingTransport, setSavingTransport] = useState(false);

  const staysQuery = useQuery({
    queryKey: ['portal-stays', 'all'],
    queryFn: () => portalApi.listStays({ filter: 'all', limit: 30 }),
  });

  const activeStays = useMemo(
    () =>
      (staysQuery.data?.items || []).filter((b) =>
        ['Checked-in', 'Confirmed', 'Pending'].includes(b.status)
      ),
    [staysQuery.data]
  );

  useEffect(() => {
    if (!selectedBookingId && activeStays.length > 0) {
      const preferred = activeStays.find((b) => b.status === 'Checked-in') || activeStays[0];
      setSelectedBookingId(preferred._id);
    }
  }, [activeStays, selectedBookingId]);

  const selectedStay =
    activeStays.find((b) => b._id === selectedBookingId) || activeStays[0] || null;
  const branchId = selectedStay?.branch?._id || selectedStay?.branch;
  const assignedRoomId =
    selectedStay?.lines?.[0]?.assignedRooms?.[0]?._id ||
    selectedStay?.lines?.[0]?.assignedRooms?.[0] ||
    null;
  const isInHouse = selectedStay?.status === 'Checked-in';

  const catalogQuery = useQuery({
    queryKey: ['portal-service-catalog', branchId],
    queryFn: () => servicesApi.listCatalog({ branchId, activeOnly: 'true' }),
    enabled: Boolean(branchId),
  });

  const ordersQuery = useQuery({
    queryKey: ['portal-service-requests', selectedStay?._id],
    queryFn: () => servicesApi.listRequests({ bookingId: selectedStay._id, limit: 50 }),
    enabled: Boolean(selectedStay?._id),
  });

  const wakeQuery = useQuery({
    queryKey: ['portal-wake-calls', selectedStay?._id],
    queryFn: () => servicesApi.listWakeUpCalls({ bookingId: selectedStay._id }),
    enabled: Boolean(selectedStay?._id),
  });

  const handleScheduleWakeUp = async (e) => {
    e.preventDefault();
    if (!wakeAt) {
      toast.error('Please pick a wake-up date and time');
      return;
    }
    setSavingWake(true);
    try {
      await servicesApi.scheduleWakeUpCall({
        bookingId: selectedStay._id,
        roomId: assignedRoomId || undefined,
        scheduledAt: new Date(wakeAt).toISOString(),
        recurrence: wakeRecurrence,
        notes: wakeNotes,
      });
      toast.success('Wake-up call scheduled with Front Desk');
      setWakeAt('');
      setWakeNotes('');
      wakeQuery.refetch();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to schedule wake-up call');
    } finally {
      setSavingWake(false);
    }
  };

  const handleRequestTransport = async (e) => {
    e.preventDefault();
    if (!pickupLocation.trim() && !dropoffLocation.trim()) {
      toast.error('Enter pickup or destination details');
      return;
    }
    setSavingTransport(true);
    try {
      await servicesApi.createRequest({
        bookingId: selectedStay._id,
        roomId: assignedRoomId || undefined,
        category: 'Transport',
        department: 'Concierge',
        summary: `Chauffeur Transfer (${vehicleType})`,
        notes: transportNotes,
        transportDetails: {
          pickupTime: pickupTime ? new Date(pickupTime).toISOString() : undefined,
          flightNumber,
          vehicleType,
          pickupLocation,
          dropoffLocation,
        },
      });
      toast.success('Concierge transfer request submitted');
      setPickupTime('');
      setFlightNumber('');
      setPickupLocation('');
      setDropoffLocation('');
      setTransportNotes('');
      ordersQuery.refetch();
      queryClient.invalidateQueries({ queryKey: ['portal-dashboard'] });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to submit transport request');
    } finally {
      setSavingTransport(false);
    }
  };

  const handleRateOrder = async (reqId) => {
    const entry = ratingMap[reqId];
    if (!entry?.rating) {
      toast.error('Select 1 to 5 stars first');
      return;
    }
    setRatingSubmitting(reqId);
    try {
      await servicesApi.rateRequest(reqId, {
        rating: entry.rating,
        comment: entry.comment || '',
      });
      toast.success('Thank you for rating your service');
      ordersQuery.refetch();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to save service rating');
    } finally {
      setRatingSubmitting('');
    }
  };

  if (staysQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (staysQuery.isError) {
    return (
      <ErrorState
        title="Unable to load service concierge"
        description="Could not load your active stay details."
        onRetry={staysQuery.refetch}
      />
    );
  }

  if (!selectedStay) {
    return (
      <EmptyState
        title="No active or upcoming stay"
        description="Book a stay or check in to order dining, spa treatments, transfers, and wake-up calls."
      />
    );
  }

  const catalog = catalogQuery.data?.items || [];
  const orders = ordersQuery.data?.items || [];
  const wakeCalls = wakeQuery.data?.items || [];

  const tabs = [
    {
      id: 'catalogue',
      label: 'Dining & Experiences',
      content: catalogQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <ServiceMenuCart
          catalog={catalog}
          bookingId={selectedStay._id}
          roomId={assignedRoomId}
          isInHouse={isInHouse}
          onOrderCreated={() => {
            ordersQuery.refetch();
            queryClient.invalidateQueries({ queryKey: ['portal-dashboard'] });
          }}
        />
      ),
    },
    {
      id: 'orders',
      label: `My Requests (${orders.length})`,
      content:
        orders.length === 0 ? (
          <EmptyState
            title="No service orders yet"
            description="Items ordered from Room Service, Spa, Laundry, or Concierge appear here with live status."
          />
        ) : (
          <div className="space-y-3" data-testid="portal-service-orders-list">
            {orders.map((ord) => {
              const currency = ord.currency || selectedStay.branch?.currency || 'USD';
              const canRate = ord.status === 'Delivered' && !ord.serviceRating?.rating;
              const draft = ratingMap[ord._id] || { rating: 5, comment: '' };
              return (
                <Card key={ord._id}>
                  <CardBody className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-gold">
                            {ord.requestNumber}
                          </span>
                          <Badge variant="outline">{ord.category}</Badge>
                          <StatusPill status={ord.status} />
                        </div>
                        <p className="mt-1 font-medium text-ink">
                          {ord.summary ||
                            ord.items?.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                        </p>
                        {ord.notes && <p className="text-xs text-slate">{ord.notes}</p>}
                      </div>
                      <div className="text-right">
                        <p className="font-serif text-lg font-semibold tabular-nums text-ink">
                          {formatMoney(ord.totalMinor || 0, currency)}
                        </p>
                        <p className="text-[11px] text-muted">{formatDate(ord.createdAt)}</p>
                      </div>
                    </div>

                    {ord.serviceRating?.rating && (
                      <div className="rounded bg-ivory px-3 py-2 text-xs text-slate">
                        Rated {ord.serviceRating.rating}/5 ★ —{' '}
                        {ord.serviceRating.comment || 'Thank you'}
                      </div>
                    )}

                    {canRate && (
                      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
                        <span className="text-xs font-medium text-ink">Rate this service:</span>
                        <div className="flex gap-1">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <button
                              key={s}
                              type="button"
                              onClick={() =>
                                setRatingMap((m) => ({
                                  ...m,
                                  [ord._id]: { ...draft, rating: s },
                                }))
                              }
                              className={`p-1 ${draft.rating >= s ? 'text-gold' : 'text-line'}`}
                            >
                              <Star className="h-4 w-4 fill-current" />
                            </button>
                          ))}
                        </div>
                        <Input
                          placeholder="Optional feedback..."
                          value={draft.comment}
                          onChange={(e) =>
                            setRatingMap((m) => ({
                              ...m,
                              [ord._id]: { ...draft, comment: e.target.value },
                            }))
                          }
                          className="max-w-xs"
                        />
                        <Button
                          size="sm"
                          loading={ratingSubmitting === ord._id}
                          onClick={() => handleRateOrder(ord._id)}
                        >
                          Submit Rating
                        </Button>
                      </div>
                    )}
                  </CardBody>
                </Card>
              );
            })}
          </div>
        ),
    },
    {
      id: 'wakeup',
      label: `Wake-Up Calls (${wakeCalls.length})`,
      content: (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader
              title="Schedule a Wake-Up Call"
              subtitle="Confirmed automatically by Reception"
            />
            <CardBody>
              {!isInHouse ? (
                <p className="text-sm text-slate">
                  Wake-up calls become available once you are checked into your room.
                </p>
              ) : (
                <form onSubmit={handleScheduleWakeUp} className="space-y-4">
                  <Input
                    label="Wake-Up Date & Time"
                    type="datetime-local"
                    required
                    value={wakeAt}
                    onChange={(e) => setWakeAt(e.target.value)}
                    data-testid="wakeup-datetime"
                  />
                  <Select
                    label="Recurrence"
                    value={wakeRecurrence}
                    onChange={(e) => setWakeRecurrence(e.target.value)}
                    options={[
                      { value: 'Once', label: 'Single Morning' },
                      { value: 'Daily', label: 'Every Morning' },
                      { value: 'Weekdays', label: 'Weekdays Only' },
                    ]}
                  />
                  <Input
                    label="Preferred Follow-Up"
                    placeholder="e.g. Ring twice, send espresso with morning paper"
                    value={wakeNotes}
                    onChange={(e) => setWakeNotes(e.target.value)}
                  />
                  <Button
                    type="submit"
                    leftIcon={<AlarmClock className="h-4 w-4" strokeWidth={1.5} />}
                    loading={savingWake}
                    data-testid="wakeup-submit"
                  >
                    Schedule Wake-Up Call
                  </Button>
                </form>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Scheduled Wake-Up Calls" />
            <CardBody>
              {wakeCalls.length === 0 ? (
                <p className="text-sm text-muted">No wake-up calls scheduled for this stay.</p>
              ) : (
                <div className="space-y-3">
                  {wakeCalls.map((wc) => (
                    <div
                      key={wc._id}
                      className="flex items-center justify-between rounded border border-line bg-ivory p-3"
                    >
                      <div>
                        <p className="font-medium text-ink">
                          {new Date(wc.scheduledAt).toLocaleString()}
                        </p>
                        <p className="text-xs text-slate">
                          {wc.recurrence} {wc.notes ? `· ${wc.notes}` : ''}
                        </p>
                      </div>
                      <StatusPill status={wc.status} />
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      ),
    },
    {
      id: 'transport',
      label: 'Chauffeur & Transfers',
      content: (
        <Card>
          <CardHeader
            title="Private Chauffeur & Airport Transfer"
            subtitle="Arrange seamless arrival or departure ground transport"
          />
          <CardBody>
            <form
              onSubmit={handleRequestTransport}
              className="grid grid-cols-1 gap-4 sm:grid-cols-2"
            >
              <Input
                label="Pickup Date & Time"
                type="datetime-local"
                value={pickupTime}
                onChange={(e) => setPickupTime(e.target.value)}
              />
              <Input
                label="Flight Number (Optional)"
                placeholder="e.g. BA117"
                value={flightNumber}
                onChange={(e) => setFlightNumber(e.target.value)}
              />
              <Select
                label="Vehicle Class"
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value)}
                options={[
                  { value: 'Mercedes S-Class Sedan', label: 'Mercedes S-Class Sedan' },
                  { value: 'Executive Luxury SUV', label: 'Executive Luxury SUV' },
                  { value: 'Chauffeur MPV', label: 'Private MPV (Up to 6 guests)' },
                ]}
              />
              <Input
                label="Pickup Location"
                placeholder="Terminal 5 Arrivals or Hotel Lobby"
                value={pickupLocation}
                onChange={(e) => setPickupLocation(e.target.value)}
              />
              <Input
                label="Drop-Off Destination"
                placeholder="Hotel Entrance or Downtown Financial District"
                value={dropoffLocation}
                onChange={(e) => setDropoffLocation(e.target.value)}
                className="sm:col-span-2"
              />
              <Textarea
                label="Notes for Your Chauffeur"
                rows={2}
                value={transportNotes}
                onChange={(e) => setTransportNotes(e.target.value)}
                className="sm:col-span-2"
              />
              <div className="sm:col-span-2">
                <Button
                  type="submit"
                  leftIcon={<Car className="h-4 w-4" strokeWidth={1.5} />}
                  loading={savingTransport}
                  data-testid="transport-submit"
                >
                  Request Chauffeur Transfer
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      ),
    },
  ];

  return (
    <div className="space-y-6" data-testid="portal-services-page">
      <Reveal className="flex flex-col justify-between gap-4 border-b border-line pb-5 sm:flex-row sm:items-end">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold">
            Curated Concierge
          </span>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">
            Services & In-Room Dining
          </h1>
          <p className="mt-1 text-sm text-slate">
            {isInHouse
              ? `Enjoy direct room ordering for Suite ${selectedStay.lines?.[0]?.assignedRooms?.[0]?.roomNumber || 'In-Residence'}.`
              : 'Browse dining & request airport transfers prior to arrival; chargeable orders unlock at check-in.'}
          </p>
        </div>

        {activeStays.length > 1 && (
          <Select
            label="Active Stay"
            value={selectedStay._id}
            onChange={(e) => setSelectedBookingId(e.target.value)}
            options={activeStays.map((s) => ({
              value: s._id,
              label: `${s.reference} · ${s.branch?.name || 'Hotel'}`,
            }))}
          />
        )}
      </Reveal>

      <Tabs tabs={tabs} activeId={activeTab} onChange={setActiveTab} />
    </div>
  );
}
