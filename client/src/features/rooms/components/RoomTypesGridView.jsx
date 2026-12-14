import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, BedDouble, Eye, Maximize2, Pencil, Plus, Trash2, Users } from 'lucide-react';
import {
  Badge,
  Button,
  Can,
  Card,
  CardBody,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  Skeleton,
  Switch,
  toast,
} from '../../../shared/components/index.js';
import { CURATED_MEDIA } from '../../../shared/constants/media.js';
import { formatMoney } from '../../../shared/utils/format.js';
import { roomsApi } from '../api/roomsApi.js';

export function RoomTypesGridView({ branchId, currency = 'USD' }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [removingType, setRemovingType] = useState(null);
  const [removingBusy, setRemovingBusy] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['room-types', branchId || 'all', search, includeArchived],
    queryFn: () =>
      roomsApi.listRoomTypes({
        branchId: branchId || undefined,
        search: search || undefined,
        includeArchived: includeArchived ? 'true' : undefined,
      }),
  });

  const roomTypes = data?.items || [];

  const handleConfirmRemove = async () => {
    if (!removingType) return;
    setRemovingBusy(true);
    try {
      const res = await roomsApi.deleteOrArchiveRoomType(removingType._id);
      toast.success(
        res.archived
          ? `"${removingType.name}" archived (${res.linkedRoomCount} room(s) linked)`
          : `"${removingType.name}" deleted`
      );
      setRemovingType(null);
      queryClient.invalidateQueries({ queryKey: ['room-types'] });
      queryClient.invalidateQueries({ queryKey: ['room-rack'] });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to remove room type');
    } finally {
      setRemovingBusy(false);
    }
  };

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
        {[1, 2, 3].map((n) => (
          <Skeleton key={n} className="h-96 w-full" />
        ))}
      </div>
    );
  }

  if (isError) {
    return (
      <ErrorState
        title="Could not load room types"
        message="Please retry fetching your room category catalogue."
        onRetry={refetch}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-card)] border border-line bg-white p-4">
        <div className="flex flex-1 flex-wrap items-center gap-4">
          <Input
            aria-label="Search room types"
            placeholder="Search suite name, code, view, or bed..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full sm:w-72"
          />
          <Switch label="Show archived" checked={includeArchived} onChange={setIncludeArchived} />
        </div>

        <Can permission="rooms.write">
          <Link to="/console/rooms/types/new">
            <Button data-testid="new-room-type-btn">
              <Plus className="h-4 w-4" strokeWidth={1.5} /> New Room Type
            </Button>
          </Link>
        </Can>
      </div>

      {roomTypes.length === 0 ? (
        <EmptyState
          title="No room categories defined"
          description="Create your signature rooms and suites to start managing inventory and rates."
          action={
            <Can permission="rooms.write">
              <Link to="/console/rooms/types/new">
                <Button>
                  <Plus className="h-4 w-4" strokeWidth={1.5} /> Create Room Type
                </Button>
              </Link>
            </Can>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
          {roomTypes.map((rt) => {
            const gallery = rt.gallery || rt.images || [];
            const cover =
              gallery.find((img) => img.isPrimary) || gallery[0] || CURATED_MEDIA.royalSuite;

            return (
              <Card
                key={rt._id}
                data-testid={`room-type-card-${rt.code}`}
                className="group flex flex-col overflow-hidden transition-transform duration-[var(--duration-ui)] hover:-translate-y-1"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-sand">
                  <img
                    src={cover.url}
                    alt={cover.alt || rt.name}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                  />
                  <div className="absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
                    <Badge variant="navy">{rt.code}</Badge>
                    {rt.view && (
                      <Badge variant="gold">
                        <Eye className="h-3 w-3" strokeWidth={1.5} /> {rt.view}
                      </Badge>
                    )}
                  </div>
                  <div className="absolute right-3 top-3">
                    <Badge variant={rt.isArchived ? 'danger' : rt.isActive ? 'success' : 'warning'}>
                      {rt.isArchived ? 'Archived' : rt.isActive ? 'Active' : 'Inactive'}
                    </Badge>
                  </div>
                </div>

                <CardBody className="flex flex-1 flex-col justify-between space-y-5">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-serif text-2xl font-medium text-ink">{rt.name}</h3>
                        <p className="mt-1 line-clamp-2 text-sm text-slate">
                          {rt.description || 'Refined accommodations crafted for restful stays.'}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="tabular-nums font-serif text-2xl font-semibold text-ink">
                          {formatMoney(rt.baseRateMinor, currency)}
                        </p>
                        <p className="text-xs uppercase tracking-wider text-muted">Base / night</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-y border-line py-2.5 text-xs text-slate">
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                        {rt.maxAdults} Adults • {rt.maxChildren} Child (Max {rt.maxOccupancy})
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <BedDouble className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                        {rt.bedConfig}
                      </span>
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <Maximize2 className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                        {rt.sizeSqm} m²
                      </span>
                    </div>

                    {rt.amenities?.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {rt.amenities.slice(0, 5).map((am) => (
                          <Badge key={am._id || am} variant="neutral">
                            {am.name || am}
                          </Badge>
                        ))}
                        {rt.amenities.length > 5 && (
                          <Badge variant="neutral">+{rt.amenities.length - 5}</Badge>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="tabular-nums text-xs font-medium text-muted">
                      {rt.roomCount ?? 0} physical room(s)
                    </span>
                    <Can permission="rooms.write">
                      <div className="flex items-center gap-2">
                        <Link to={`/console/rooms/types/${rt._id}/edit`}>
                          <Button size="sm" variant="secondary">
                            <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} /> Edit
                          </Button>
                        </Link>
                        {!rt.isArchived && (
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Remove ${rt.name}`}
                            onClick={() => setRemovingType(rt)}
                          >
                            {rt.roomCount > 0 ? (
                              <Archive className="h-4 w-4 text-warning" strokeWidth={1.5} />
                            ) : (
                              <Trash2 className="h-4 w-4 text-danger" strokeWidth={1.5} />
                            )}
                          </Button>
                        )}
                      </div>
                    </Can>
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(removingType)}
        onClose={() => setRemovingType(null)}
        onConfirm={handleConfirmRemove}
        loading={removingBusy}
        title={removingType?.roomCount > 0 ? 'Archive room category?' : 'Delete room category?'}
        description={
          removingType
            ? removingType.roomCount > 0
              ? `"${removingType.name}" has ${removingType.roomCount} physical room(s) assigned, so it will be archived safely rather than deleted.`
              : `Permanently delete "${removingType.name}"? No rooms currently use this category.`
            : ''
        }
        confirmLabel={removingType?.roomCount > 0 ? 'Archive Category' : 'Delete Category'}
      />
    </div>
  );
}
