import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BellOff, Crown, RotateCcw, Sparkles, UserCheck, WifiOff, Wrench } from 'lucide-react';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Input,
  Select,
  Skeleton,
} from '../../../shared/components/index.js';
import { CountUp } from '../../../shared/motion/index.js';
import { cn } from '../../../shared/utils/cn.js';
import { roomsApi } from '../api/roomsApi.js';
import { useRoomRackSocket } from '../hooks/useRoomRackSocket.js';
import { ROOM_RACK_TILE_STYLES, ROOM_STATUSES } from '../utils/roomTransitions.js';
import { RoomRackDetailDrawer } from './RoomRackDetailDrawer.jsx';

export function LiveRoomRackView({ branchId, socketFactory = null }) {
  const [floorFilter, setFloorFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRoomId, setSelectedRoomId] = useState(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['room-rack', branchId || 'default'],
    queryFn: () => roomsApi.getRoomRack({ branchId: branchId || undefined }),
  });

  const activeBranchId = data?.branchId || branchId;
  const { connectionState, flashedRooms } = useRoomRackSocket({
    branchId: activeBranchId,
    socketFactory,
  });

  const rooms = useMemo(() => data?.rooms || [], [data?.rooms]);
  const floors = data?.floors || [];
  const roomTypes = data?.roomTypes || [];
  const summaryCounts = data?.summaryCounts || {};

  const filteredRooms = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    return rooms.filter((r) => {
      if (floorFilter !== '' && String(r.floor) !== String(floorFilter)) return false;
      if (typeFilter && String(r.roomType?._id || r.roomType) !== String(typeFilter)) return false;
      if (statusFilter && r.status !== statusFilter) return false;
      if (term) {
        const hay = [r.roomNumber, r.wing, r.roomType?.name, r.roomType?.code, r.occupantSurname]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [floorFilter, rooms, searchQuery, statusFilter, typeFilter]);

  const groupedByFloor = useMemo(() => {
    const map = new Map();
    for (const room of filteredRooms) {
      const f = room.floor ?? 0;
      if (!map.has(f)) map.set(f, []);
      map.get(f).push(room);
    }
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  }, [filteredRooms]);

  const selectedRoom = useMemo(
    () => rooms.find((r) => String(r._id) === String(selectedRoomId)) || null,
    [rooms, selectedRoomId]
  );

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
          {ROOM_STATUSES.map((s) => (
            <Skeleton key={s} className="h-20 w-full" />
          ))}
        </div>
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  if (isError) {
    return (
      <ErrorState
        title="Could not load Live Room Rack"
        message="Please retry connecting to the property room board."
        onRetry={refetch}
      />
    );
  }

  const hasFilters = Boolean(floorFilter !== '' || typeFilter || statusFilter || searchQuery);

  return (
    <div className="space-y-6">
      {connectionState === 'reconnecting' && (
        <div
          role="status"
          data-testid="rack-reconnecting-bar"
          className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border border-gold/50 bg-gold/10 px-4 py-2 text-xs font-medium text-ink"
        >
          <span className="inline-flex items-center gap-2">
            <WifiOff className="h-3.5 w-3.5 text-warning" strokeWidth={1.5} />
            Reconnecting to live room status feed… changes will sync automatically on recovery.
          </span>
          <Button size="sm" variant="ghost" onClick={() => refetch()}>
            Refresh now
          </Button>
        </div>
      )}

      <div
        aria-label="Room status summary and legend"
        className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-8"
      >
        {ROOM_STATUSES.map((status) => {
          const style = ROOM_RACK_TILE_STYLES[status] || ROOM_RACK_TILE_STYLES.Available;
          const active = statusFilter === status;
          const count = summaryCounts[status] ?? 0;

          return (
            <button
              key={status}
              type="button"
              data-testid={`status-summary-${status}`}
              onClick={() => setStatusFilter((prev) => (prev === status ? '' : status))}
              className={cn(
                'flex flex-col justify-between rounded-[var(--radius-card)] border bg-white p-3 text-left transition-all duration-[var(--duration-micro)]',
                active ? 'border-gold ring-2 ring-gold/30' : 'border-line hover:border-gold/60'
              )}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="truncate text-xs font-medium text-slate">{status}</span>
                <span
                  aria-hidden="true"
                  className={cn('h-2.5 w-2.5 shrink-0 rounded-full border', style.dot)}
                />
              </div>
              <div className="mt-2 font-serif text-2xl font-semibold text-ink">
                <CountUp value={count} />
              </div>
            </button>
          );
        })}
      </div>

      <div className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-line bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <Input
            aria-label="Search room rack"
            placeholder="Room # or guest surname..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full sm:w-52"
          />
          <Select
            aria-label="Filter rack by floor"
            value={floorFilter}
            onChange={(e) => setFloorFilter(e.target.value)}
            options={[
              { value: '', label: 'All Floors' },
              ...floors.map((f) => ({ value: String(f), label: `Floor ${f}` })),
            ]}
            className="w-36"
          />
          <Select
            aria-label="Filter rack by category"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            options={[
              { value: '', label: 'All Categories' },
              ...roomTypes.map((rt) => ({
                value: String(rt._id),
                label: `${rt.name} (${rt.code})`,
              })),
            ]}
            className="w-48"
          />
          <Select
            aria-label="Filter rack by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: '', label: 'All Statuses' },
              ...ROOM_STATUSES.map((s) => ({ value: s, label: s })),
            ]}
            className="w-40"
          />
          {hasFilters && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setFloorFilter('');
                setTypeFilter('');
                setStatusFilter('');
                setSearchQuery('');
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} /> Reset
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
          <span className="inline-flex items-center gap-1">
            <Crown className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} /> VIP Arrival
          </span>
          <span className="inline-flex items-center gap-1">
            <BellOff className="h-3.5 w-3.5 text-warning" strokeWidth={1.5} /> DND
          </span>
          <span className="inline-flex items-center gap-1">
            <Sparkles className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} /> Cleaning
          </span>
          <span className="inline-flex items-center gap-1">
            <Wrench className="h-3.5 w-3.5 text-danger" strokeWidth={1.5} /> Maintenance
          </span>
        </div>
      </div>

      {filteredRooms.length === 0 ? (
        <EmptyState
          title={
            rooms.length === 0 ? 'No rooms configured for this branch' : 'No rooms match filters'
          }
          description={
            rooms.length === 0
              ? 'Switch to Rooms Inventory or Room Categories to add rooms to this property.'
              : 'Clear one or more filters to view all floor tiles.'
          }
        />
      ) : (
        <div className="space-y-6">
          {groupedByFloor.map(([floorNum, floorRooms]) => (
            <section
              key={floorNum}
              aria-label={`Floor ${floorNum}`}
              className="rounded-[var(--radius-card)] border border-line bg-white p-4 sm:p-5 shadow-[var(--shadow-soft)]"
            >
              <div className="mb-4 flex items-center justify-between border-b border-line pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="eyebrow">Level</span>
                  <h3 className="font-serif text-xl font-semibold text-ink">Floor {floorNum}</h3>
                </div>
                <Badge variant="neutral">{floorRooms.length} room(s)</Badge>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
                {floorRooms.map((room) => {
                  const style =
                    ROOM_RACK_TILE_STYLES[room.status] || ROOM_RACK_TILE_STYLES.Available;
                  const isFlashing = Boolean(flashedRooms[String(room._id)]);
                  const flags = room.flags || {};

                  return (
                    <button
                      key={room._id}
                      type="button"
                      data-testid={`rack-tile-${room.roomNumber}`}
                      data-status={room.status}
                      data-flashing={isFlashing ? 'true' : 'false'}
                      onClick={() => setSelectedRoomId(room._id)}
                      className={cn(
                        'group relative flex min-h-[116px] flex-col justify-between rounded-[var(--radius-card)] border p-3.5 text-left transition-all duration-[var(--duration-ui)] hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-gold',
                        style.tile,
                        isFlashing && 'ring-2 ring-gold ring-offset-2 bg-gold/20'
                      )}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="tabular-nums font-serif text-2xl font-semibold leading-none">
                          {room.roomNumber}
                        </span>

                        <div className="flex items-center gap-1">
                          {flags.vipArrival && (
                            <span title="VIP Arrival" aria-label="VIP Arrival">
                              <Crown className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                            </span>
                          )}
                          {flags.dnd && (
                            <span title="Do Not Disturb" aria-label="Do Not Disturb">
                              <BellOff className="h-3.5 w-3.5 text-warning" strokeWidth={1.5} />
                            </span>
                          )}
                          {flags.cleaningInProgress && (
                            <span title="Cleaning in progress" aria-label="Cleaning in progress">
                              <Sparkles className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                            </span>
                          )}
                          {flags.maintenance && (
                            <span title="Maintenance active" aria-label="Maintenance active">
                              <Wrench
                                className={cn(
                                  'h-3.5 w-3.5',
                                  room.status === 'Occupied' ? 'text-gold-light' : 'text-danger'
                                )}
                                strokeWidth={1.5}
                              />
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-2">
                        <p className={cn('truncate text-xs font-medium', style.subtext)}>
                          {room.roomType?.code ? `${room.roomType.code} • ` : ''}
                          {room.roomType?.name || 'Suite'}
                        </p>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between gap-1 border-t border-current/10 pt-2 text-xs">
                        {room.status === 'Occupied' && room.occupantSurname ? (
                          <span className="inline-flex items-center gap-1 truncate font-medium text-gold-light">
                            <UserCheck className="h-3 w-3 shrink-0" strokeWidth={1.5} />
                            <span className="truncate">{room.occupantSurname}</span>
                          </span>
                        ) : (
                          <span className="truncate font-medium">{room.status}</span>
                        )}
                        {room.wing && (
                          <span className={cn('truncate text-[11px] opacity-75', style.subtext)}>
                            {room.wing}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      <RoomRackDetailDrawer
        room={selectedRoom}
        timezone={data?.branch?.timezone || 'UTC'}
        open={Boolean(selectedRoom)}
        onClose={() => setSelectedRoomId(null)}
        onUpdated={refetch}
      />
    </div>
  );
}
