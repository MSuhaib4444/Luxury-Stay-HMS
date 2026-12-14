import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BedDouble,
  Calendar,
  CheckCircle2,
  Crown,
  Eye,
  LogIn,
  LogOut,
  RotateCcw,
  Users,
} from 'lucide-react';
import {
  Badge,
  Button,
  Can,
  Card,
  EmptyState,
  ErrorState,
  Input,
  Select,
  Skeleton,
  StatusPill,
  Switch,
  toast,
} from '../../../shared/components/index.js';
import { cn } from '../../../shared/utils/cn.js';
import { formatMoney } from '../../../shared/utils/format.js';
import { reservationsApi } from '../api/reservationsApi.js';
import { BOOKING_STATUSES, formatIsoRange } from '../utils/bookingStyles.js';

export function DayListsView({ branchId, roomTypes = [], onSelectBooking }) {
  const queryClient = useQueryClient();
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [activeList, setActiveList] = useState('arrivals'); // 'arrivals' | 'departures' | 'inhouse'
  const [search, setSearch] = useState('');
  const [roomTypeFilter, setRoomTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [vipOnly, setVipOnly] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: [
      'reservation-day-lists',
      branchId || 'default',
      date,
      search,
      roomTypeFilter,
      statusFilter,
      vipOnly,
    ],
    queryFn: () =>
      reservationsApi.getDayLists({
        branchId: branchId || undefined,
        date,
        search: search.trim() || undefined,
        roomTypeId: roomTypeFilter || undefined,
        status: statusFilter || undefined,
        vipOnly: vipOnly ? 'true' : undefined,
      }),
  });

  const handleQuickStatus = async (booking, nextStatus) => {
    setBusyId(booking._id);
    try {
      await reservationsApi.transitionStatus(booking._id, {
        status: nextStatus,
        reason: `Quick ${nextStatus} from day lists`,
      });
      toast.success(`${booking.reference} moved to ${nextStatus}`);
      queryClient.invalidateQueries({ queryKey: ['reservation-day-lists'] });
      queryClient.invalidateQueries({ queryKey: ['reservation-calendar'] });
      queryClient.invalidateQueries({ queryKey: ['reservations-list'] });
    } catch (err) {
      toast.error(err?.response?.data?.message || `Unable to update ${booking.reference}`);
    } finally {
      setBusyId(null);
    }
  };

  const counts = data?.counts || { arrivals: 0, departures: 0, inhouse: 0 };
  const activeRows =
    activeList === 'arrivals'
      ? data?.arrivals || []
      : activeList === 'departures'
        ? data?.departures || []
        : data?.inhouse || [];

  const currency = data?.branch?.currency || 'USD';

  return (
    <div className="space-y-4" data-testid="day-lists-view">
      <Card>
        <div className="flex flex-col gap-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Day list segments">
              {[
                { id: 'arrivals', label: 'Arrivals', count: counts.arrivals },
                { id: 'departures', label: 'Departures', count: counts.departures },
                { id: 'inhouse', label: 'In-House', count: counts.inhouse },
              ].map((tab) => {
                const selected = activeList === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    data-testid={`daylist-tab-${tab.id}`}
                    onClick={() => setActiveList(tab.id)}
                    className={cn(
                      'inline-flex items-center gap-2 rounded-[var(--radius-control)] border px-3.5 py-2 text-sm font-medium transition-colors',
                      selected
                        ? 'border-gold bg-navy text-ivory'
                        : 'border-line bg-ivory/70 text-ink hover:border-gold/60'
                    )}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={cn(
                        'tabular-nums rounded-full px-2 py-0.5 text-xs font-semibold',
                        selected ? 'bg-gold text-ink' : 'bg-sand text-ink'
                      )}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 rounded-[var(--radius-control)] border border-line bg-ivory/70 px-3 py-1.5 text-xs">
              <Calendar className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} aria-hidden="true" />
              <label htmlFor="day-list-date" className="font-medium text-slate">
                Date
              </label>
              <input
                id="day-list-date"
                type="date"
                value={date}
                onChange={(e) => {
                  if (e.target.value) setDate(e.target.value);
                }}
                className="bg-transparent font-medium text-ink focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-line/70 pt-3">
            <Input
              aria-label="Search day lists"
              placeholder="Search guest, ref, room #, group..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-64"
              inputClassName="py-1.5 text-sm"
            />
            <Select
              aria-label="Filter day list by room type"
              value={roomTypeFilter}
              onChange={(e) => setRoomTypeFilter(e.target.value)}
              options={[
                { value: '', label: 'All Room Types' },
                ...roomTypes.map((rt) => ({ value: String(rt._id), label: rt.name })),
              ]}
              className="w-44"
            />
            <Select
              aria-label="Filter day list by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              options={[
                { value: '', label: 'All Statuses' },
                ...BOOKING_STATUSES.map((s) => ({ value: s, label: s })),
              ]}
              className="w-40"
            />
            <Switch label="VIP only" checked={vipOnly} onChange={setVipOnly} />
            {(search || roomTypeFilter || statusFilter || vipOnly) && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setSearch('');
                  setRoomTypeFilter('');
                  setStatusFilter('');
                  setVipOnly(false);
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
                Reset
              </Button>
            )}
          </div>
        </div>
      </Card>

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : isError ? (
        <ErrorState
          title="Could not load day lists"
          message="Please retry loading arrivals, departures, and in-house guests."
          onRetry={refetch}
        />
      ) : activeRows.length === 0 ? (
        <EmptyState
          title={`No ${activeList === 'inhouse' ? 'in-house guests' : activeList} for ${date}`}
          description="Try selecting another date or clearing active filters."
        />
      ) : (
        <div className="space-y-3">
          {activeRows.map((b) => {
            const totalMinor = b.priceSnapshot?.grandTotalMinor || 0;
            const paidMinor = b.paidAmountMinor || 0;
            const balanceMinor = Math.max(0, totalMinor - paidMinor);
            const roomLabels = b.assignedRoomNumbers || [];
            const needsRoom = b.assignedCount < b.totalRooms;

            return (
              <Card
                key={b._id}
                data-testid={`daylist-row-${b.reference}`}
                className="transition-colors hover:border-gold-light"
              >
                <div className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="tabular-nums text-sm font-semibold text-ink">
                        {b.reference}
                      </span>
                      <StatusPill status={b.status} />
                      {b.isVip && (
                        <Badge variant="gold">
                          <Crown className="h-3 w-3" strokeWidth={1.5} />
                          VIP
                        </Badge>
                      )}
                      {b.isGroup && (
                        <Badge variant="navy">
                          <Users className="h-3 w-3" strokeWidth={1.5} />
                          {b.groupCode || 'Group'}
                        </Badge>
                      )}
                      {b.guest?.doNotRent && <Badge variant="danger">DNR Flagged</Badge>}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink">
                      <span className="font-serif text-lg font-medium">{b.guestName}</span>
                      <span className="text-xs text-slate">
                        {formatIsoRange(b.checkIn, b.checkOut)} · {b.nights} night
                        {b.nights === 1 ? '' : 's'}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs text-slate">
                        <BedDouble className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                        {(b.lines || [])
                          .map((l) => `${l.quantity}× ${l.roomType?.name || 'Suite'}`)
                          .join(', ')}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {roomLabels.length > 0 ? (
                        <Badge variant="neutral">Room {roomLabels.join(', ')}</Badge>
                      ) : null}
                      {needsRoom && (
                        <Badge variant="warning">
                          Unassigned ({b.totalRooms - b.assignedCount} remaining)
                        </Badge>
                      )}
                      <span className="tabular-nums text-slate">
                        Total {formatMoney(totalMinor, currency)} · Balance{' '}
                        <strong className="text-ink">{formatMoney(balanceMinor, currency)}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => onSelectBooking?.(b._id)}
                      data-testid={`daylist-view-${b.reference}`}
                    >
                      <Eye className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Inspect
                    </Button>

                    {b.status === 'Pending' && (
                      <Can permission="bookings.update">
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          loading={busyId === b._id}
                          onClick={() => handleQuickStatus(b, 'Confirmed')}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                          Confirm
                        </Button>
                      </Can>
                    )}

                    {b.status === 'Confirmed' && activeList === 'arrivals' && (
                      <Can permission="checkin.execute">
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          loading={busyId === b._id}
                          onClick={() => handleQuickStatus(b, 'Checked-in')}
                        >
                          <LogIn className="h-3.5 w-3.5" strokeWidth={1.5} />
                          Check In
                        </Button>
                      </Can>
                    )}

                    {b.status === 'Checked-in' && activeList === 'departures' && (
                      <Can permission="checkin.execute">
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          loading={busyId === b._id}
                          onClick={() => handleQuickStatus(b, 'Checked-out')}
                        >
                          <LogOut className="h-3.5 w-3.5" strokeWidth={1.5} />
                          Check Out
                        </Button>
                      </Can>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
