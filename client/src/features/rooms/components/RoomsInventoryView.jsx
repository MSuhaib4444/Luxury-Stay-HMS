import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Accessibility, Archive, Cigarette, Copy, Layers, Link2, Pencil, Plus } from 'lucide-react';
import {
  Badge,
  Button,
  Can,
  ConfirmDialog,
  DataTable,
  ErrorState,
  Input,
  Modal,
  Select,
  StatusPill,
  toast,
} from '../../../shared/components/index.js';
import { roomsApi } from '../api/roomsApi.js';
import { ROOM_STATUSES } from '../utils/roomTransitions.js';
import { BulkCreateRoomsModal } from './BulkCreateRoomsModal.jsx';
import { RoomFormDrawer } from './RoomFormDrawer.jsx';

export function RoomsInventoryView({ branchId, roomTypes = [] }) {
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [floorFilter, setFloorFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [featureFilter, setFeatureFilter] = useState('');
  const [sortBy, setSortBy] = useState('floor');
  const [sortDir, setSortDir] = useState('asc');

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState(null);
  const [bulkOpen, setBulkOpen] = useState(false);

  const [cloningRoom, setCloningRoom] = useState(null);
  const [cloneNumber, setCloneNumber] = useState('');
  const [cloningBusy, setCloningBusy] = useState(false);

  const [archivingRoom, setArchivingRoom] = useState(null);
  const [archivingBusy, setArchivingBusy] = useState(false);

  const sortParam = sortDir === 'desc' ? `-${sortBy}` : sortBy;

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: [
      'rooms-list',
      branchId || 'all',
      page,
      search,
      floorFilter,
      typeFilter,
      statusFilter,
      featureFilter,
      sortParam,
    ],
    queryFn: () =>
      roomsApi.listRooms({
        page,
        limit: 20,
        branchId: branchId || undefined,
        search: search || undefined,
        floor: floorFilter !== '' ? floorFilter : undefined,
        roomType: typeFilter || undefined,
        status: statusFilter || undefined,
        feature: featureFilter || undefined,
        sort: sortParam,
      }),
  });

  const rooms = data?.items || [];

  const refreshInventory = () => {
    queryClient.invalidateQueries({ queryKey: ['rooms-list'] });
    queryClient.invalidateQueries({ queryKey: ['room-rack'] });
    queryClient.invalidateQueries({ queryKey: ['room-types'] });
  };

  const handleCloneSubmit = async (e) => {
    e.preventDefault();
    if (!cloningRoom || !cloneNumber.trim()) return;
    setCloningBusy(true);
    try {
      await roomsApi.cloneRoom(cloningRoom._id, { roomNumber: cloneNumber.trim() });
      toast.success(`Cloned Room ${cloningRoom.roomNumber} as ${cloneNumber.trim()}`);
      setCloningRoom(null);
      setCloneNumber('');
      refreshInventory();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to clone room');
    } finally {
      setCloningBusy(false);
    }
  };

  const handleArchiveConfirm = async () => {
    if (!archivingRoom) return;
    setArchivingBusy(true);
    try {
      await roomsApi.archiveRoom(archivingRoom._id);
      toast.success(`Room ${archivingRoom.roomNumber} archived`);
      setArchivingRoom(null);
      refreshInventory();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to archive room');
    } finally {
      setArchivingBusy(false);
    }
  };

  if (isError) {
    return (
      <ErrorState
        title="Could not load room inventory"
        message="Please retry fetching physical rooms."
        onRetry={refetch}
      />
    );
  }

  const columns = [
    {
      key: 'roomNumber',
      header: 'Room',
      sortable: true,
      render: (row) => (
        <span className="tabular-nums font-serif text-lg font-semibold text-ink">
          {row.roomNumber}
        </span>
      ),
    },
    {
      key: 'roomType',
      header: 'Category',
      render: (row) => (
        <div>
          <p className="font-medium text-ink">{row.roomType?.name || '—'}</p>
          {row.roomType?.code && <p className="text-xs text-muted">{row.roomType.code}</p>}
        </div>
      ),
    },
    {
      key: 'floor',
      header: 'Floor & Wing',
      sortable: true,
      render: (row) => (
        <span className="tabular-nums text-sm text-slate">
          Floor {row.floor}
          {row.wing ? ` • ${row.wing}` : ''}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      render: (row) => <StatusPill status={row.status} />,
    },
    {
      key: 'features',
      header: 'Attributes & Features',
      render: (row) => (
        <div className="flex flex-wrap items-center gap-1.5">
          {row.isAccessible && (
            <Badge variant="info">
              <Accessibility className="h-3 w-3" strokeWidth={1.5} /> Accessible
            </Badge>
          )}
          {row.isSmoking && (
            <Badge variant="warning">
              <Cigarette className="h-3 w-3" strokeWidth={1.5} /> Smoking
            </Badge>
          )}
          {row.connectingRooms?.length > 0 && (
            <Badge variant="gold">
              <Link2 className="h-3 w-3" strokeWidth={1.5} />{' '}
              {row.connectingRooms.map((c) => c.roomNumber).join(', ')}
            </Badge>
          )}
          {(row.features || []).slice(0, 3).map((feat) => (
            <Badge key={feat} variant="neutral">
              {feat}
            </Badge>
          ))}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate">
          Manage physical room numbers, connecting doors, floor wings, and bulk room creation.
        </p>

        <Can permission="rooms.write">
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant="secondary"
              onClick={() => setBulkOpen(true)}
              data-testid="open-bulk-wizard-btn"
            >
              <Layers className="h-4 w-4" strokeWidth={1.5} /> Bulk Create
            </Button>
            <Button
              onClick={() => {
                setEditingRoom(null);
                setDrawerOpen(true);
              }}
              data-testid="open-create-room-btn"
            >
              <Plus className="h-4 w-4" strokeWidth={1.5} /> Add Room
            </Button>
          </div>
        </Can>
      </div>

      <DataTable
        columns={columns}
        data={rooms}
        keyField="_id"
        loading={isLoading}
        emptyTitle="No rooms match your filters"
        emptyDescription="Adjust filters or use Add Room / Bulk Create to populate floor inventory."
        sortBy={sortBy}
        sortDir={sortDir}
        onSortChange={(key, dir) => {
          setSortBy(key);
          setSortDir(dir);
        }}
        page={data?.page || 1}
        totalPages={data?.totalPages || 1}
        total={data?.total || 0}
        onPageChange={setPage}
        searchSlot={
          <Input
            aria-label="Search rooms"
            placeholder="Room #, wing, note..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-44 sm:w-56"
          />
        }
        filtersSlot={
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-label="Filter by floor"
              type="number"
              placeholder="Floor"
              value={floorFilter}
              onChange={(e) => {
                setFloorFilter(e.target.value);
                setPage(1);
              }}
              className="w-24"
            />
            <Select
              aria-label="Filter by room category"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              options={[
                { value: '', label: 'All Categories' },
                ...roomTypes.map((rt) => ({ value: String(rt._id), label: rt.name })),
              ]}
              className="w-44"
            />
            <Select
              aria-label="Filter by room status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              options={[
                { value: '', label: 'All Statuses' },
                ...ROOM_STATUSES.map((s) => ({ value: s, label: s })),
              ]}
              className="w-40"
            />
            <Input
              aria-label="Filter by feature"
              placeholder="Feature (e.g. Balcony)"
              value={featureFilter}
              onChange={(e) => {
                setFeatureFilter(e.target.value);
                setPage(1);
              }}
              className="w-40"
            />
          </div>
        }
        renderRowActions={(row) => (
          <Can permission="rooms.write">
            <div className="flex items-center justify-end gap-1">
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Edit Room ${row.roomNumber}`}
                onClick={() => {
                  setEditingRoom(row);
                  setDrawerOpen(true);
                }}
              >
                <Pencil className="h-4 w-4" strokeWidth={1.5} />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Clone Room ${row.roomNumber}`}
                onClick={() => {
                  setCloningRoom(row);
                  setCloneNumber(`${row.roomNumber}B`);
                }}
              >
                <Copy className="h-4 w-4" strokeWidth={1.5} />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Archive Room ${row.roomNumber}`}
                onClick={() => setArchivingRoom(row)}
              >
                <Archive className="h-4 w-4 text-warning" strokeWidth={1.5} />
              </Button>
            </div>
          </Can>
        )}
      />

      <RoomFormDrawer
        open={drawerOpen}
        onClose={() => {
          setDrawerOpen(false);
          setEditingRoom(null);
        }}
        branchId={branchId}
        editingRoom={editingRoom}
        roomTypes={roomTypes}
        allRooms={rooms}
        onSaved={refreshInventory}
      />

      <BulkCreateRoomsModal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        branchId={branchId}
        roomTypes={roomTypes}
        onCreated={refreshInventory}
      />

      <Modal
        open={Boolean(cloningRoom)}
        onClose={() => setCloningRoom(null)}
        title={cloningRoom ? `Clone Room ${cloningRoom.roomNumber}` : 'Clone Room'}
        subtitle="Creates a new room copying category, floor, wing, and features."
        size="sm"
      >
        <form onSubmit={handleCloneSubmit} className="space-y-4">
          <Input
            label="New Room Number"
            required
            value={cloneNumber}
            onChange={(e) => setCloneNumber(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCloningRoom(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={cloningBusy}>
              Clone Room
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(archivingRoom)}
        onClose={() => setArchivingRoom(null)}
        onConfirm={handleArchiveConfirm}
        loading={archivingBusy}
        title={archivingRoom ? `Archive Room ${archivingRoom.roomNumber}?` : 'Archive room'}
        description="Archived rooms are removed from active inventory and connecting links while preserving past stay and maintenance history."
        confirmLabel="Archive Room"
      />
    </div>
  );
}
