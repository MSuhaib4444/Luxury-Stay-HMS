import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Eye, Users } from 'lucide-react';
import {
  Badge,
  Button,
  DataTable,
  ErrorState,
  Input,
  Select,
  StatusPill,
} from '../../../shared/components/index.js';
import { formatMoney } from '../../../shared/utils/format.js';
import { reservationsApi } from '../api/reservationsApi.js';
import { BOOKING_STATUSES, formatIsoRange } from '../utils/bookingStyles.js';

export function AllReservationsListView({ branchId, onSelectBooking }) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: [
      'reservations-list',
      branchId || 'default',
      page,
      search,
      statusFilter,
      sourceFilter,
    ],
    queryFn: () =>
      reservationsApi.listBookings({
        branchId: branchId || undefined,
        page,
        limit: 15,
        search: search.trim() || undefined,
        status: statusFilter || undefined,
        source: sourceFilter || undefined,
      }),
  });

  if (isError) {
    return (
      <ErrorState
        title="Could not load reservations"
        message="Please retry fetching the reservations list."
        onRetry={refetch}
      />
    );
  }

  const columns = [
    {
      key: 'reference',
      label: 'Reference',
      render: (row) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="tabular-nums font-semibold text-ink">{row.reference}</span>
          {row.isGroup && (
            <Badge variant="navy" className="px-1.5 py-0 text-[10px]">
              <Users className="h-3 w-3" strokeWidth={1.5} />
              {row.groupCode || 'Group'}
            </Badge>
          )}
        </div>
      ),
    },
    {
      key: 'guest',
      label: 'Guest',
      render: (row) => (
        <div>
          <p className="font-medium text-ink">
            {row.guest?.firstName || row.contact?.firstName}{' '}
            {row.guest?.lastName || row.contact?.lastName}
          </p>
          <p className="text-xs text-muted">{row.contact?.email || row.guest?.email || '—'}</p>
        </div>
      ),
    },
    {
      key: 'dates',
      label: 'Stay',
      render: (row) => (
        <div>
          <p className="tabular-nums text-xs font-medium text-ink">
            {formatIsoRange(row.checkIn, row.checkOut)}
          </p>
          <p className="text-xs text-muted">
            {row.nights} night{row.nights === 1 ? '' : 's'}
          </p>
        </div>
      ),
    },
    {
      key: 'rooms',
      label: 'Rooms',
      render: (row) => {
        const assigned = (row.lines || []).flatMap((l) => l.assignedRooms || []);
        return (
          <div className="text-xs">
            <p className="text-ink">
              {(row.lines || [])
                .map((l) => `${l.quantity}× ${l.roomType?.name || 'Suite'}`)
                .join(', ')}
            </p>
            <p className="text-muted">
              {assigned.length > 0
                ? `Room ${assigned.map((r) => r.roomNumber).join(', ')}`
                : 'Unassigned'}
            </p>
          </div>
        );
      },
    },
    {
      key: 'total',
      label: 'Total',
      align: 'right',
      render: (row) => (
        <span className="tabular-nums font-medium text-ink">
          {formatMoney(
            row.priceSnapshot?.grandTotalMinor || 0,
            row.priceSnapshot?.currency || 'USD'
          )}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => <StatusPill status={row.status} />,
    },
  ];

  return (
    <DataTable
      keyField="_id"
      columns={columns}
      data={data?.items || []}
      loading={isLoading}
      page={data?.page || 1}
      totalPages={data?.totalPages || 1}
      total={data?.total || 0}
      onPageChange={setPage}
      emptyTitle="No reservations found"
      emptyDescription="Adjust filters or create a new staff reservation."
      searchSlot={
        <Input
          aria-label="Search reservations"
          placeholder="Search reference, guest, group..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="w-60"
          inputClassName="py-1.5 text-sm"
        />
      }
      filtersSlot={
        <div className="flex flex-wrap gap-2">
          <Select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'All Statuses' },
              ...BOOKING_STATUSES.map((s) => ({ value: s, label: s })),
            ]}
            className="w-40"
          />
          <Select
            aria-label="Filter by source"
            value={sourceFilter}
            onChange={(e) => {
              setSourceFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'All Channels' },
              ...['Web', 'FrontDesk', 'Phone', 'Corporate', 'WalkIn'].map((s) => ({
                value: s,
                label: s,
              })),
            ]}
            className="w-36"
          />
        </div>
      }
      renderRowActions={(row) => (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={() => onSelectBooking?.(row._id)}
          data-testid={`list-view-${row.reference}`}
        >
          <Eye className="h-3.5 w-3.5" strokeWidth={1.5} />
          Open
        </Button>
      )}
    />
  );
}
