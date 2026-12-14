import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Crown,
  GripVertical,
  Plus,
  RotateCcw,
  Users,
} from 'lucide-react';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Input,
  Select,
  Skeleton,
  StatusPill,
  toast,
} from '../../../shared/components/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { cn } from '../../../shared/utils/cn.js';
import { reservationsApi } from '../api/reservationsApi.js';
import {
  BOOKING_STATUSES,
  CALENDAR_BAR_STYLES,
  diffIsoDays,
  formatIsoRange,
  shiftIsoDay,
} from '../utils/bookingStyles.js';

const ZOOM_OPTIONS = [7, 14, 30];
const GROUP_ROW_HEIGHT = 36;
const FLOOR_ROW_HEIGHT = 28;
const ROOM_ROW_HEIGHT = 52;
const VIRTUAL_OVERSCAN_PX = 360;

export function ReservationCalendarView({ branchId, onSelectBooking, onStartNewBooking }) {
  const queryClient = useQueryClient();
  const { can, canAny } = usePermission();
  const canCreate = can('bookings.create');
  const canMove = canAny(['bookings.update', 'checkin.execute']);

  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [days, setDays] = useState(14);
  const [groupBy, setGroupBy] = useState('roomType'); // 'roomType' | 'floor'
  const [roomTypeFilter, setRoomTypeFilter] = useState('');
  const [floorFilter, setFloorFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const scrollContainerRef = useRef(null);
  const timelineHeaderRef = useRef(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(560);

  const [dragState, setDragState] = useState(null);
  const dragRef = useRef(null);
  const [cellSelect, setCellSelect] = useState(null);
  const cellSelectRef = useRef(null);

  const queryKey = useMemo(
    () => [
      'reservation-calendar',
      branchId || 'default',
      startDate,
      days,
      roomTypeFilter,
      floorFilter,
      statusFilter,
      searchQuery,
    ],
    [branchId, days, floorFilter, roomTypeFilter, searchQuery, startDate, statusFilter]
  );

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey,
    placeholderData: keepPreviousData,
    queryFn: () =>
      reservationsApi.getCalendar({
        branchId: branchId || undefined,
        startDate,
        days,
        roomTypeId: roomTypeFilter || undefined,
        floor: floorFilter !== '' ? Number(floorFilter) : undefined,
        status: statusFilter || undefined,
        search: searchQuery.trim() || undefined,
      }),
  });

  const dayColumns = useMemo(() => data?.dayColumns || [], [data?.dayColumns]);
  const rooms = useMemo(() => data?.rooms || [], [data?.rooms]);
  const bars = useMemo(() => data?.bars || [], [data?.bars]);
  const unassigned = useMemo(() => data?.unassigned || [], [data?.unassigned]);
  const roomTypes = useMemo(() => data?.roomTypes || [], [data?.roomTypes]);
  const floors = useMemo(() => data?.floors || [], [data?.floors]);
  const occupancyByDay = data?.occupancyByDay || {};
  const todayIso = data?.todayIso || new Date().toISOString().slice(0, 10);

  const barsByRoom = useMemo(() => {
    const map = new Map();
    for (const b of bars) {
      if (!map.has(b.roomId)) map.set(b.roomId, []);
      map.get(b.roomId).push(b);
    }
    return map;
  }, [bars]);

  const flatRows = useMemo(() => {
    const rows = [];
    if (groupBy === 'floor') {
      const byFloor = new Map();
      for (const r of rooms) {
        if (!byFloor.has(r.floor)) byFloor.set(r.floor, []);
        byFloor.get(r.floor).push(r);
      }
      for (const [floorNum, floorRooms] of [...byFloor.entries()].sort((a, b) => a[0] - b[0])) {
        rows.push({
          kind: 'group',
          key: `floor-${floorNum}`,
          title: `Floor ${floorNum}`,
          subtitle: `${floorRooms.length} room${floorRooms.length === 1 ? '' : 's'}`,
          height: GROUP_ROW_HEIGHT,
        });
        for (const r of floorRooms) {
          rows.push({ kind: 'room', key: r._id, room: r, height: ROOM_ROW_HEIGHT });
        }
      }
      return rows;
    }

    const byType = new Map();
    for (const r of rooms) {
      const rtId = r.roomType?._id || 'unassigned';
      if (!byType.has(rtId)) {
        byType.set(rtId, { roomType: r.roomType, rooms: [] });
      }
      byType.get(rtId).rooms.push(r);
    }

    for (const [rtId, bucket] of byType.entries()) {
      rows.push({
        kind: 'group',
        key: `rt-${rtId}`,
        title: bucket.roomType?.name || 'Room Category',
        code: bucket.roomType?.code || '',
        subtitle: `${bucket.rooms.length} room${bucket.rooms.length === 1 ? '' : 's'}`,
        height: GROUP_ROW_HEIGHT,
      });

      const byFloor = new Map();
      for (const r of bucket.rooms) {
        if (!byFloor.has(r.floor)) byFloor.set(r.floor, []);
        byFloor.get(r.floor).push(r);
      }
      const floorEntries = [...byFloor.entries()].sort((a, b) => a[0] - b[0]);
      for (const [floorNum, floorRooms] of floorEntries) {
        rows.push({
          kind: 'floor',
          key: `rt-${rtId}-fl-${floorNum}`,
          title: `Floor ${floorNum}`,
          height: FLOOR_ROW_HEIGHT,
        });
        for (const r of floorRooms) {
          rows.push({ kind: 'room', key: r._id, room: r, height: ROOM_ROW_HEIGHT });
        }
      }
    }
    return rows;
  }, [groupBy, rooms]);

  const { visibleRows, topSpacer, bottomSpacer } = useMemo(() => {
    let offset = 0;
    const positions = flatRows.map((row) => {
      const top = offset;
      offset += row.height;
      return { row, top, bottom: offset };
    });
    const total = offset;
    const minVisible = Math.max(0, scrollTop - VIRTUAL_OVERSCAN_PX);
    const maxVisible = scrollTop + Math.max(viewportHeight, 560) + VIRTUAL_OVERSCAN_PX;

    const visible = positions.filter((p) => p.bottom >= minVisible && p.top <= maxVisible);
    if (visible.length === 0) {
      return { visibleRows: [], topSpacer: 0, bottomSpacer: total };
    }
    const firstTop = visible[0].top;
    const lastBottom = visible[visible.length - 1].bottom;
    return {
      visibleRows: visible.map((v) => v.row),
      topSpacer: firstTop,
      bottomSpacer: Math.max(0, total - lastBottom),
    };
  }, [flatRows, scrollTop, viewportHeight]);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return undefined;
    const measure = () => {
      if (el.clientHeight > 0) setViewportHeight(el.clientHeight);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const commitCalendarMove = useCallback(
    async (bar, { targetRoomId, checkIn, checkOut }) => {
      await queryClient.cancelQueries({ queryKey: ['reservation-calendar'] });
      const previousSnapshots = queryClient.getQueriesData({
        queryKey: ['reservation-calendar'],
      });

      const nextNights = diffIsoDays(checkIn, checkOut);
      const targetRoomObj = rooms.find((r) => r._id === targetRoomId);

      queryClient.setQueriesData({ queryKey: ['reservation-calendar'] }, (oldData) => {
        if (!oldData?.bars) return oldData;
        return {
          ...oldData,
          bars: oldData.bars.map((item) => {
            if (item.id !== bar.id) return item;
            return {
              ...item,
              roomId: targetRoomId || item.roomId,
              roomTypeId: targetRoomObj?.roomType?._id || item.roomTypeId,
              roomTypeName: targetRoomObj?.roomType?.name || item.roomTypeName,
              checkIn,
              checkOut,
              nights: nextNights,
            };
          }),
        };
      });

      try {
        const validation = await reservationsApi.validateMove(bar.bookingId, {
          lineId: bar.lineId,
          fromRoomId: bar.roomId,
          targetRoomId,
          checkIn,
          checkOut,
        });

        if (!validation?.valid) {
          for (const [key, snapshot] of previousSnapshots) {
            queryClient.setQueryData(key, snapshot);
          }
          toast.error(validation?.reason || 'Move rejected due to a scheduling conflict.');
          return;
        }

        const result = await reservationsApi.moveBooking(bar.bookingId, {
          lineId: bar.lineId,
          fromRoomId: bar.roomId,
          targetRoomId,
          checkIn,
          checkOut,
        });

        const delta = result?.priceDifference?.deltaMinor || 0;
        const deltaNote =
          delta > 0
            ? ` (rate adjusted +${(delta / 100).toFixed(2)})`
            : delta < 0
              ? ` (rate adjusted -${(Math.abs(delta) / 100).toFixed(2)})`
              : '';
        toast.success(`Updated ${bar.reference}${deltaNote}`);

        queryClient.invalidateQueries({ queryKey: ['reservation-calendar'] });
        queryClient.invalidateQueries({ queryKey: ['reservation-day-lists'] });
        queryClient.invalidateQueries({ queryKey: ['reservations-list'] });
        queryClient.invalidateQueries({ queryKey: ['booking-detail', bar.bookingId] });
      } catch (err) {
        for (const [key, snapshot] of previousSnapshots) {
          queryClient.setQueryData(key, snapshot);
        }
        toast.error(
          err?.response?.data?.message ||
            err?.message ||
            'Could not save reservation change; reverted to previous slot.'
        );
      }
    },
    [queryClient, rooms]
  );

  const isDragging = Boolean(dragState);
  useEffect(() => {
    if (!isDragging) return undefined;

    const getColWidth = () => {
      const rect = timelineHeaderRef.current?.getBoundingClientRect();
      if (rect && rect.width > 0 && dayColumns.length > 0) {
        return rect.width / dayColumns.length;
      }
      return 80;
    };

    const resolveHoveredRoomId = (clientX, clientY, fallbackRoomId) => {
      if (typeof document.elementsFromPoint === 'function') {
        const els = document.elementsFromPoint(clientX, clientY);
        for (const el of els) {
          const rid = el?.getAttribute?.('data-calendar-room-id');
          if (rid) return rid;
        }
      }
      const rowNodes = document.querySelectorAll('[data-calendar-room-id]');
      for (const node of rowNodes) {
        const rect = node.getBoundingClientRect();
        if (rect.height > 0 && clientY >= rect.top && clientY <= rect.bottom) {
          return node.getAttribute('data-calendar-room-id');
        }
      }
      return fallbackRoomId;
    };

    const onMouseMove = (e) => {
      const current = dragRef.current;
      if (!current) return;
      const dx = e.clientX - current.startX;
      const dy = e.clientY - current.startY;
      const hasMoved = current.hasMoved || Math.abs(dx) >= 6 || Math.abs(dy) >= 6;
      const colWidth = getColWidth();
      const deltaDays = Math.round(dx / colWidth);

      let previewCheckIn = current.bar.checkIn;
      let previewCheckOut = current.bar.checkOut;
      let previewRoomId = current.bar.roomId;

      if (current.type === 'move') {
        previewCheckIn = shiftIsoDay(current.bar.checkIn, deltaDays);
        previewCheckOut = shiftIsoDay(current.bar.checkOut, deltaDays);
        previewRoomId = resolveHoveredRoomId(e.clientX, e.clientY, current.bar.roomId);
      } else if (current.type === 'resize-end') {
        const candidate = shiftIsoDay(current.bar.checkOut, deltaDays);
        previewCheckOut =
          diffIsoDays(current.bar.checkIn, candidate) >= 1
            ? candidate
            : shiftIsoDay(current.bar.checkIn, 1);
      } else if (current.type === 'resize-start') {
        const candidate = shiftIsoDay(current.bar.checkIn, deltaDays);
        previewCheckIn =
          diffIsoDays(candidate, current.bar.checkOut) >= 1
            ? candidate
            : shiftIsoDay(current.bar.checkOut, -1);
      }

      const next = {
        ...current,
        hasMoved,
        previewRoomId,
        previewCheckIn,
        previewCheckOut,
      };
      dragRef.current = next;
      setDragState(next);
    };

    const onMouseUp = () => {
      const current = dragRef.current;
      dragRef.current = null;
      setDragState(null);
      if (!current) return;

      if (!current.hasMoved) {
        onSelectBooking?.(current.bar.bookingId);
        return;
      }

      const changed =
        current.previewRoomId !== current.bar.roomId ||
        current.previewCheckIn !== current.bar.checkIn ||
        current.previewCheckOut !== current.bar.checkOut;

      if (changed) {
        commitCalendarMove(current.bar, {
          targetRoomId: current.previewRoomId,
          checkIn: current.previewCheckIn,
          checkOut: current.previewCheckOut,
        });
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [commitCalendarMove, dayColumns.length, isDragging, onSelectBooking]);

  const isSelectingCells = Boolean(cellSelect);
  useEffect(() => {
    if (!isSelectingCells) return undefined;

    const onMouseUp = () => {
      const sel = cellSelectRef.current;
      cellSelectRef.current = null;
      setCellSelect(null);
      if (!sel) return;

      const [a, b] = [sel.startIso, sel.endIso].sort();
      const checkIn = a;
      const checkOut = shiftIsoDay(b, 1);
      onStartNewBooking?.({
        roomId: sel.room._id,
        roomTypeId: sel.room.roomType?._id || '',
        checkIn,
        checkOut,
      });
    };

    window.addEventListener('mouseup', onMouseUp);
    return () => window.removeEventListener('mouseup', onMouseUp);
  }, [isSelectingCells, onStartNewBooking]);

  const startBarInteraction = (e, bar, type) => {
    e.stopPropagation();
    if (e.button !== 0) return;

    if (type !== 'move' && !canMove) return;
    if (!canMove || ['Checked-out', 'Cancelled', 'No-show'].includes(bar.status)) {
      if (type === 'move') {
        onSelectBooking?.(bar.bookingId);
      }
      return;
    }

    const initial = {
      type,
      bar,
      startX: e.clientX,
      startY: e.clientY,
      hasMoved: false,
      previewRoomId: bar.roomId,
      previewCheckIn: bar.checkIn,
      previewCheckOut: bar.checkOut,
    };
    dragRef.current = initial;
    setDragState(initial);
  };

  const startCellSelection = (e, room, dayIso) => {
    if (!canCreate || e.button !== 0) return;
    const initial = { room, startIso: dayIso, endIso: dayIso };
    cellSelectRef.current = initial;
    setCellSelect(initial);
  };

  const extendCellSelection = (room, dayIso) => {
    const current = cellSelectRef.current;
    if (!current || current.room._id !== room._id) return;
    if (current.endIso === dayIso) return;
    const next = { ...current, endIso: dayIso };
    cellSelectRef.current = next;
    setCellSelect(next);
  };

  const todayColIdx = dayColumns.findIndex((c) => c.isToday);
  const minColPx = days === 30 ? 48 : days === 14 ? 70 : 108;
  const timelineMinWidthPx = Math.max(days * minColPx, 520);
  const gridTemplateColumns = `repeat(${Math.max(1, dayColumns.length)}, minmax(${minColPx}px, 1fr))`;

  const hasFilters = Boolean(roomTypeFilter || floorFilter !== '' || statusFilter || searchQuery);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-[480px] w-full" />
      </div>
    );
  }

  if (isError) {
    return (
      <ErrorState
        title="Unable to load reservation calendar"
        message="Please retry fetching the property tape chart."
        onRetry={refetch}
      />
    );
  }

  const windowStart = dayColumns[0]?.iso || startDate;
  const windowEnd = dayColumns.length
    ? shiftIsoDay(dayColumns[dayColumns.length - 1].iso, 1)
    : shiftIsoDay(startDate, days);

  return (
    <div className="space-y-4" data-testid="reservation-calendar-view">
      <div className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-line bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              aria-label="Previous date window"
              onClick={() =>
                setStartDate((prev) => shiftIsoDay(prev, -Math.max(1, Math.floor(days / 2))))
              }
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={1.5} />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              data-testid="calendar-today-btn"
              onClick={() => setStartDate(todayIso)}
            >
              Today
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              aria-label="Next date window"
              onClick={() =>
                setStartDate((prev) => shiftIsoDay(prev, Math.max(1, Math.floor(days / 2))))
              }
            >
              <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
            </Button>
            <div className="flex items-center gap-1.5 rounded-[var(--radius-control)] border border-line bg-ivory/60 px-2.5 py-1.5 text-xs text-ink">
              <Calendar className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} aria-hidden="true" />
              <input
                type="date"
                aria-label="Calendar start date"
                value={startDate}
                onChange={(e) => {
                  if (e.target.value) setStartDate(e.target.value);
                }}
                className="bg-transparent text-xs font-medium text-ink focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Calendar zoom days"
              className="inline-flex rounded-[var(--radius-control)] border border-line bg-ivory p-0.5"
            >
              {ZOOM_OPTIONS.map((z) => (
                <button
                  key={z}
                  type="button"
                  data-testid={`zoom-${z}`}
                  onClick={() => setDays(z)}
                  className={cn(
                    'rounded-[var(--radius-control)] px-3 py-1 text-xs font-medium transition-colors',
                    days === z ? 'bg-navy text-ivory' : 'text-slate hover:bg-sand hover:text-ink'
                  )}
                >
                  {z}d
                </button>
              ))}
            </div>

            <Select
              aria-label="Group rows by"
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value)}
              options={[
                { value: 'roomType', label: 'Group: Room Type & Floor' },
                { value: 'floor', label: 'Group: Floor' },
              ]}
              className="w-48"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-line/70 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-label="Filter calendar by guest, reference, or room"
              placeholder="Search guest, ref, group, room..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-56"
              inputClassName="py-1.5 text-xs"
            />
            <Select
              aria-label="Filter by room type"
              value={roomTypeFilter}
              onChange={(e) => setRoomTypeFilter(e.target.value)}
              options={[
                { value: '', label: 'All Categories' },
                ...roomTypes.map((rt) => ({
                  value: String(rt._id),
                  label: `${rt.name} (${rt.code})`,
                })),
              ]}
              className="w-44"
            />
            <Select
              aria-label="Filter by floor"
              value={floorFilter}
              onChange={(e) => setFloorFilter(e.target.value)}
              options={[
                { value: '', label: 'All Floors' },
                ...floors.map((f) => ({ value: String(f), label: `Floor ${f}` })),
              ]}
              className="w-32"
            />
            <Select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              options={[
                { value: '', label: 'Active & Checked-out' },
                ...BOOKING_STATUSES.map((s) => ({ value: s, label: s })),
              ]}
              className="w-40"
            />
            {hasFilters && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setRoomTypeFilter('');
                  setFloorFilter('');
                  setStatusFilter('');
                  setSearchQuery('');
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
                Reset
              </Button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate">
            {['Pending', 'Confirmed', 'Checked-in', 'Checked-out'].map((st) => (
              <span key={st} className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className={cn('h-2.5 w-2.5 rounded-full', CALENDAR_BAR_STYLES[st]?.dot)}
                />
                {st}
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-2.5 w-4 rounded-sm border border-danger/60"
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(-45deg, color-mix(in srgb, var(--color-danger) 25%, transparent) 0 3px, transparent 3px 6px)',
                }}
              />
              Out of Order
            </span>
          </div>
        </div>
      </div>

      {unassigned.length > 0 && (
        <div
          data-testid="unassigned-reservations-tray"
          className="flex flex-col gap-2 rounded-[var(--radius-card)] border border-warning/40 bg-warning/10 p-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-ink">
              <AlertTriangle className="h-4 w-4 text-warning" strokeWidth={1.5} />
              {unassigned.length} reservation{unassigned.length === 1 ? '' : 's'} awaiting room
              assignment in this window
            </span>
            <span className="text-[11px] text-slate">Click a pill to assign a physical room</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {unassigned.slice(0, 8).map((u) => (
              <button
                key={u.bookingId}
                type="button"
                data-testid={`unassigned-pill-${u.reference}`}
                onClick={() => onSelectBooking?.(u.bookingId)}
                className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-3 py-1 text-xs text-ink shadow-xs transition-colors hover:border-gold"
              >
                <span className="tabular-nums font-semibold">{u.reference}</span>
                <span>{u.guestName}</span>
                <span className="text-muted">({u.linesSummary})</span>
                <StatusPill status={u.status} />
              </button>
            ))}
          </div>
        </div>
      )}

      {rooms.length === 0 ? (
        <EmptyState
          title="No rooms match the current filters"
          description="Try clearing the room category or floor filter, or add rooms in the Rooms workspace."
          action={
            canCreate && (
              <Button type="button" onClick={() => onStartNewBooking?.()}>
                <Plus className="h-4 w-4" strokeWidth={1.5} />
                New Reservation
              </Button>
            )
          }
        />
      ) : (
        <div className="rounded-[var(--radius-card)] border border-line bg-white shadow-[var(--shadow-soft)]">
          <div
            ref={scrollContainerRef}
            onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
            className="max-h-[600px] overflow-auto"
          >
            <div className="min-w-max">
              <div className="sticky top-0 z-20 flex border-b border-line bg-ivory">
                <div className="sticky left-0 z-30 flex w-40 shrink-0 items-center justify-between border-r border-line bg-ivory px-3 py-2.5 sm:w-52">
                  <span className="text-xs font-semibold uppercase tracking-wider text-ink">
                    Room
                  </span>
                  <span className="tabular-nums text-[11px] text-muted">{rooms.length} units</span>
                </div>
                <div
                  ref={timelineHeaderRef}
                  style={{ gridTemplateColumns, minWidth: `${timelineMinWidthPx}px` }}
                  className="grid flex-1"
                >
                  {dayColumns.map((col) => {
                    const occ = occupancyByDay[col.iso];
                    return (
                      <div
                        key={col.iso}
                        data-testid={col.isToday ? 'calendar-today-header' : undefined}
                        className={cn(
                          'flex flex-col items-center justify-center border-r border-line/70 px-1 py-2 text-center last:border-r-0',
                          col.isToday && 'bg-gold/15 ring-1 ring-inset ring-gold/50',
                          !col.isToday && col.isWeekend && 'bg-sand/55'
                        )}
                      >
                        <span className="text-[10px] font-medium uppercase tracking-wider text-muted">
                          {col.dowLabel}
                        </span>
                        <span
                          className={cn(
                            'tabular-nums text-xs font-semibold',
                            col.isToday
                              ? 'text-ink underline decoration-gold decoration-2'
                              : 'text-ink'
                          )}
                        >
                          {col.monthLabel} {col.dayNum}
                        </span>
                        <span className="tabular-nums text-[10px] text-muted">
                          {occ ? `${occ.occupancyPercent}%` : '—'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="relative">
                {todayColIdx >= 0 && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-10 flex"
                  >
                    <div className="w-40 shrink-0 sm:w-52" />
                    <div
                      style={{ minWidth: `${timelineMinWidthPx}px` }}
                      className="relative flex-1"
                    >
                      <div
                        data-testid="calendar-today-marker"
                        className="absolute bottom-0 top-0 border-l-2 border-gold/65"
                        style={{
                          left: `${(todayColIdx / dayColumns.length) * 100}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {topSpacer > 0 && <div style={{ height: `${topSpacer}px` }} aria-hidden="true" />}

                {visibleRows.map((row) => {
                  if (row.kind === 'group') {
                    return (
                      <div
                        key={row.key}
                        style={{ height: `${row.height}px` }}
                        className="flex items-center border-b border-line bg-sand/70"
                      >
                        <div className="sticky left-0 z-10 flex w-40 shrink-0 items-center justify-between gap-2 border-r border-line bg-sand/90 px-3 py-1.5 sm:w-52">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate font-serif text-sm font-semibold text-ink">
                              {row.title}
                            </span>
                            {row.code && (
                              <Badge variant="gold" className="px-1.5 py-0 text-[10px]">
                                {row.code}
                              </Badge>
                            )}
                          </div>
                          <span className="shrink-0 text-[11px] text-slate">{row.subtitle}</span>
                        </div>
                        <div style={{ minWidth: `${timelineMinWidthPx}px` }} className="flex-1" />
                      </div>
                    );
                  }

                  if (row.kind === 'floor') {
                    return (
                      <div
                        key={row.key}
                        style={{ height: `${row.height}px` }}
                        className="flex items-center border-b border-line/70 bg-ivory/80"
                      >
                        <div className="sticky left-0 z-10 flex w-40 shrink-0 items-center border-r border-line bg-ivory px-3 text-[11px] font-semibold uppercase tracking-wider text-muted sm:w-52">
                          {row.title}
                        </div>
                        <div style={{ minWidth: `${timelineMinWidthPx}px` }} className="flex-1" />
                      </div>
                    );
                  }

                  const room = row.room;
                  const baseBars = barsByRoom.get(room._id) || [];
                  const roomBars = baseBars.filter(
                    (b) =>
                      !(
                        dragState?.hasMoved &&
                        dragState.bar.id === b.id &&
                        dragState.previewRoomId !== room._id
                      )
                  );
                  if (dragState?.hasMoved && dragState.previewRoomId === room._id) {
                    const exists = roomBars.some((b) => b.id === dragState.bar.id);
                    if (!exists) roomBars.push(dragState.bar);
                  }

                  return (
                    <div
                      key={room._id}
                      data-calendar-room-id={room._id}
                      data-testid={`calendar-row-${room.roomNumber}`}
                      style={{ height: `${row.height}px` }}
                      className="flex border-b border-line/70 bg-white transition-colors hover:bg-ivory/40"
                    >
                      <div className="sticky left-0 z-10 flex w-40 shrink-0 items-center justify-between gap-2 border-r border-line bg-white px-3 sm:w-52">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="tabular-nums text-sm font-semibold text-ink">
                              {room.roomNumber}
                            </span>
                            <span className="text-[11px] text-muted">F{room.floor}</span>
                          </div>
                          <p className="truncate text-[11px] text-slate">
                            {room.roomType?.code || ''} · {room.status}
                          </p>
                        </div>
                      </div>

                      <div
                        style={{ gridTemplateColumns, minWidth: `${timelineMinWidthPx}px` }}
                        className="relative grid flex-1"
                      >
                        {dayColumns.map((col) => {
                          const sel =
                            cellSelect &&
                            cellSelect.room._id === room._id &&
                            col.iso >= [cellSelect.startIso, cellSelect.endIso].sort()[0] &&
                            col.iso <= [cellSelect.startIso, cellSelect.endIso].sort()[1];

                          return (
                            <div
                              key={col.iso}
                              data-testid={`cell-${room.roomNumber}-${col.iso}`}
                              onMouseDown={(e) => startCellSelection(e, room, col.iso)}
                              onMouseEnter={() => extendCellSelection(room, col.iso)}
                              className={cn(
                                'h-full border-r border-line/50 last:border-r-0',
                                col.isToday && 'bg-gold/5',
                                !col.isToday && col.isWeekend && 'bg-sand/25',
                                canCreate && 'cursor-crosshair hover:bg-gold/10',
                                sel && 'bg-gold/25 ring-1 ring-inset ring-gold'
                              )}
                            />
                          );
                        })}

                        {(room.outOfOrderBlocks || []).map((blk) => {
                          const visStart = Math.max(0, diffIsoDays(windowStart, blk.startDate));
                          const visEnd = Math.min(days, diffIsoDays(windowStart, blk.endDate));
                          if (visEnd <= visStart) return null;
                          const leftPct = (visStart / days) * 100;
                          const widthPct = ((visEnd - visStart) / days) * 100;
                          return (
                            <div
                              key={blk._id}
                              data-testid={`ooo-bar-${room.roomNumber}-${blk._id}`}
                              title={`Out of Order (${formatIsoRange(blk.startDate, blk.endDate)}): ${blk.reason}`}
                              style={{
                                left: `calc(${leftPct}% + 2px)`,
                                width: `calc(${widthPct}% - 4px)`,
                                backgroundImage:
                                  'repeating-linear-gradient(-45deg, color-mix(in srgb, var(--color-danger) 18%, transparent) 0 6px, transparent 6px 12px)',
                              }}
                              className="pointer-events-auto absolute bottom-1.5 top-1.5 z-10 flex items-center overflow-hidden rounded-[var(--radius-control)] border border-danger/60 bg-white/85 px-2 text-[11px] font-medium text-danger"
                            >
                              <span className="truncate">OOO · {blk.reason}</span>
                            </div>
                          );
                        })}

                        {roomBars.map((bar) => {
                          const isDraggingThis = dragState?.hasMoved && dragState.bar.id === bar.id;
                          const effCheckIn = isDraggingThis
                            ? dragState.previewCheckIn
                            : bar.checkIn;
                          const effCheckOut = isDraggingThis
                            ? dragState.previewCheckOut
                            : bar.checkOut;

                          const visStart = Math.max(0, diffIsoDays(windowStart, effCheckIn));
                          const visEnd = Math.min(days, diffIsoDays(windowStart, effCheckOut));
                          if (
                            visEnd <= visStart &&
                            !(effCheckIn < windowEnd && effCheckOut > windowStart)
                          ) {
                            return null;
                          }
                          const clampedStart = Math.max(0, Math.min(days - 1, visStart));
                          const clampedEnd = Math.max(clampedStart + 1, Math.min(days, visEnd));
                          const leftPct = (clampedStart / days) * 100;
                          const widthPct = ((clampedEnd - clampedStart) / days) * 100;
                          const style =
                            CALENDAR_BAR_STYLES[bar.status] || CALENDAR_BAR_STYLES.Confirmed;
                          const canDragThis =
                            canMove &&
                            !['Checked-out', 'Cancelled', 'No-show'].includes(bar.status);

                          return (
                            <div
                              key={bar.id}
                              role="button"
                              tabIndex={0}
                              data-testid={`booking-bar-${bar.reference}`}
                              aria-label={`Reservation ${bar.reference} for ${bar.guestName}, ${bar.status}, ${formatIsoRange(effCheckIn, effCheckOut)}. Press Enter to inspect and edit.`}
                              title={`${bar.reference} · ${bar.guestName} (${bar.status}) · ${formatIsoRange(effCheckIn, effCheckOut)}`}
                              onMouseDown={(e) => startBarInteraction(e, bar, 'move')}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  onSelectBooking?.(bar.bookingId);
                                }
                              }}
                              style={{
                                left: `calc(${leftPct}% + 2px)`,
                                width: `calc(${widthPct}% - 4px)`,
                              }}
                              className={cn(
                                'group absolute bottom-1.5 top-1.5 z-10 flex select-none items-center justify-between gap-1 overflow-hidden rounded-[var(--radius-control)] border px-2 text-xs font-medium shadow-xs transition-shadow',
                                style.bar,
                                canDragThis
                                  ? 'cursor-grab active:cursor-grabbing'
                                  : 'cursor-pointer',
                                isDraggingThis && 'z-20 ring-2 ring-gold opacity-90 shadow-md'
                              )}
                            >
                              {canDragThis && (
                                <span
                                  data-testid={`resize-start-${bar.reference}`}
                                  onMouseDown={(e) => startBarInteraction(e, bar, 'resize-start')}
                                  aria-hidden="true"
                                  className="absolute bottom-0 left-0 top-0 w-1.5 cursor-ew-resize bg-transparent hover:bg-gold/50"
                                />
                              )}

                              <div className="flex min-w-0 items-center gap-1 pl-0.5">
                                {canDragThis && (
                                  <GripVertical
                                    className="hidden h-3 w-3 shrink-0 opacity-45 group-hover:inline"
                                    strokeWidth={1.5}
                                    aria-hidden="true"
                                  />
                                )}
                                {bar.isVip && (
                                  <Crown
                                    className="h-3 w-3 shrink-0 text-gold"
                                    strokeWidth={1.75}
                                    aria-label="VIP"
                                  />
                                )}
                                {bar.isGroup && (
                                  <Users
                                    className="h-3 w-3 shrink-0 opacity-80"
                                    strokeWidth={1.5}
                                    aria-label="Group"
                                  />
                                )}
                                <span className="truncate font-semibold">{bar.guestName}</span>
                                <span className="hidden truncate text-[10px] opacity-80 sm:inline">
                                  {bar.reference}
                                </span>
                              </div>

                              {canDragThis && (
                                <span
                                  data-testid={`resize-end-${bar.reference}`}
                                  onMouseDown={(e) => startBarInteraction(e, bar, 'resize-end')}
                                  aria-hidden="true"
                                  className="absolute bottom-0 right-0 top-0 w-2 cursor-ew-resize bg-transparent hover:bg-gold/60"
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}

                {bottomSpacer > 0 && (
                  <div style={{ height: `${bottomSpacer}px` }} aria-hidden="true" />
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
