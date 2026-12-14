import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { addDays, format } from 'date-fns';
import { BedDouble, CheckCircle2, Search, Users } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  Input,
  Skeleton,
  StatusPill,
} from '../../../shared/components/index.js';
import { formatMoney } from '../../../shared/utils/format.js';
import { roomsApi } from '../api/roomsApi.js';

export function AvailabilityCheckerPanel({ branchId, currency = 'USD' }) {
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const twoNightsStr = format(addDays(new Date(), 2), 'yyyy-MM-dd');

  const [checkIn, setCheckIn] = useState(todayStr);
  const [checkOut, setCheckOut] = useState(twoNightsStr);
  const [adults, setAdults] = useState('2');
  const [children, setChildren] = useState('0');
  const [submittedParams, setSubmittedParams] = useState({
    checkIn: todayStr,
    checkOut: twoNightsStr,
    adults: 2,
    children: 0,
  });
  const [inspectingTypeId, setInspectingTypeId] = useState(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['availability-search', branchId, submittedParams],
    queryFn: () =>
      roomsApi.searchAvailability({
        branchId,
        ...submittedParams,
      }),
    enabled: Boolean(branchId && submittedParams.checkIn && submittedParams.checkOut),
  });

  const { data: assignableData, isLoading: loadingAssignable } = useQuery({
    queryKey: [
      'assignable-rooms',
      branchId,
      inspectingTypeId,
      submittedParams.checkIn,
      submittedParams.checkOut,
    ],
    queryFn: () =>
      roomsApi.listAssignableRooms({
        branchId,
        roomTypeId: inspectingTypeId,
        checkIn: submittedParams.checkIn,
        checkOut: submittedParams.checkOut,
      }),
    enabled: Boolean(branchId && inspectingTypeId),
  });

  const handleSearch = (e) => {
    e.preventDefault();
    setInspectingTypeId(null);
    setSubmittedParams({
      checkIn,
      checkOut,
      adults: Number(adults) || 1,
      children: Number(children) || 0,
    });
  };

  if (!branchId) {
    return (
      <EmptyState
        title="Select a property branch"
        description="Choose a branch in the top bar switcher to check live room-type availability."
      />
    );
  }

  const results = data?.roomTypes || [];
  const nights = data?.nights || 1;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="Availability & Assignment Checker"
          subtitle="Check sellable room-type counts from nightly allocations and inspect Ready / Available rooms."
        />
        <CardBody>
          <form
            onSubmit={handleSearch}
            className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-5"
          >
            <Input
              label="Check-In Date"
              type="date"
              required
              value={checkIn}
              onChange={(e) => setCheckIn(e.target.value)}
            />
            <Input
              label="Check-Out Date"
              type="date"
              required
              value={checkOut}
              onChange={(e) => setCheckOut(e.target.value)}
            />
            <Input
              label="Adults"
              type="number"
              min="1"
              max="12"
              value={adults}
              onChange={(e) => setAdults(e.target.value)}
            />
            <Input
              label="Children"
              type="number"
              min="0"
              max="12"
              value={children}
              onChange={(e) => setChildren(e.target.value)}
            />
            <Button type="submit" data-testid="check-availability-btn">
              <Search className="h-4 w-4" strokeWidth={1.5} /> Check Dates
            </Button>
          </form>
        </CardBody>
      </Card>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-44 w-full" />
        </div>
      ) : isError ? (
        <ErrorState
          title="Availability search failed"
          message="Ensure check-out is at least one night after check-in."
          onRetry={refetch}
        />
      ) : results.length === 0 ? (
        <EmptyState
          title="No matching room categories"
          description="No active room categories meet the requested guest capacity for this branch."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {results.map(({ roomType, availableCount, totalRooms }) => {
            const isInspecting = inspectingTypeId === roomType._id;
            const soldOut = availableCount <= 0;

            return (
              <Card key={roomType._id} data-testid={`avail-card-${roomType.code}`}>
                <CardBody className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-serif text-2xl font-medium text-ink">
                          {roomType.name}
                        </h3>
                        <Badge variant="neutral">{roomType.code}</Badge>
                      </div>
                      <p className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate">
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                          Up to {roomType.maxOccupancy} guests ({roomType.maxAdults}A /{' '}
                          {roomType.maxChildren}C)
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <BedDouble className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                          {roomType.bedConfig}
                        </span>
                      </p>
                    </div>

                    <Badge
                      variant={soldOut ? 'danger' : availableCount <= 2 ? 'warning' : 'success'}
                    >
                      {soldOut ? 'Sold Out' : `${availableCount} of ${totalRooms} available`}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
                    <div>
                      <span className="tabular-nums font-serif text-xl font-semibold text-ink">
                        {formatMoney(roomType.baseRateMinor * nights, currency)}
                      </span>
                      <span className="ml-2 text-xs text-muted">
                        ({nights} night{nights === 1 ? '' : 's'} @{' '}
                        {formatMoney(roomType.baseRateMinor, currency)})
                      </span>
                    </div>

                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setInspectingTypeId(isInspecting ? null : roomType._id)}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-success" strokeWidth={1.5} />
                      {isInspecting ? 'Hide Assignable Rooms' : 'View Assignable Rooms'}
                    </Button>
                  </div>

                  {isInspecting && (
                    <div className="rounded-[var(--radius-control)] border border-line bg-ivory p-3">
                      <p className="text-xs font-medium uppercase tracking-wider text-muted">
                        Ready or Available Rooms Free for Range
                      </p>
                      {loadingAssignable ? (
                        <Skeleton className="mt-2 h-8 w-full" />
                      ) : (assignableData?.items || []).length === 0 ? (
                        <p className="mt-1.5 text-xs text-slate">
                          No rooms are currently in Ready or Available status for immediate
                          assignment.
                        </p>
                      ) : (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {assignableData.items.map((r) => (
                            <span
                              key={r._id}
                              className="inline-flex items-center gap-1.5 rounded-[var(--radius-control)] border border-line bg-white px-2.5 py-1 text-xs font-semibold text-ink"
                            >
                              <span className="tabular-nums">{r.roomNumber}</span>
                              <StatusPill status={r.status} />
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
