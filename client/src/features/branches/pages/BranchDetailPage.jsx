import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Badge,
  Button,
  Can,
  Card,
  CardBody,
  CardHeader,
  ErrorState,
  Grid,
  PageHeader,
  Skeleton,
  StatusPill,
} from '../../../shared/components/index.js';
import { CURATED_MEDIA } from '../../../shared/constants/media.js';
import { branchesApi } from '../api/branchesApi.js';
import { BranchFormDrawer } from '../components/BranchFormDrawer.jsx';

export default function BranchDetailPage() {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const [editOpen, setEditOpen] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['branch-detail', id],
    queryFn: () => branchesApi.getById(id),
  });

  const branch = data?.branch;

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-14 w-1/2" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (isError || !branch) {
    return <ErrorState title="Unable to load branch details" onRetry={refetch} />;
  }

  const gallery = branch.gallery?.length ? branch.gallery : [CURATED_MEDIA.heroLobby];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`Property · ${branch.code}`}
        title={branch.name}
        subtitle={`${branch.address?.city}, ${branch.address?.country} · ${branch.starRating || 5}-Star Luxury Property`}
        breadcrumbs={[
          { label: 'Console', to: '/console/dashboard' },
          { label: 'Branches', to: '/console/branches' },
          { label: branch.name },
        ]}
        actions={
          <div className="flex items-center gap-2">
            <StatusPill
              status={branch.isActive ? 'Confirmed' : 'Cancelled'}
              label={branch.isActive ? 'Active' : 'Inactive'}
            />
            <Can permission="branches.manage">
              <Button size="sm" onClick={() => setEditOpen(true)}>
                Edit Branch
              </Button>
            </Can>
          </div>
        }
      />

      <Grid cols={3}>
        {gallery.map((img, idx) => (
          <div
            key={`${img.url}-${idx}`}
            className="overflow-hidden rounded-[var(--radius-card)] border border-line"
          >
            <img src={img.url} alt={img.alt || branch.name} className="h-48 w-full object-cover" />
          </div>
        ))}
      </Grid>

      <Grid cols={2}>
        <Card>
          <CardHeader title="Address & Contact" />
          <CardBody>
            <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
              <div className="sm:col-span-2">
                <dt className="text-xs uppercase tracking-wider text-muted">Street Address</dt>
                <dd className="mt-1 text-ink">
                  {branch.address?.line1}, {branch.address?.city}, {branch.address?.country}{' '}
                  {branch.address?.postalCode || ''}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wider text-muted">Email</dt>
                <dd className="mt-1 text-ink">{branch.email}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wider text-muted">Phone</dt>
                <dd className="mt-1 text-ink">{branch.phone}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wider text-muted">Coordinates</dt>
                <dd className="tabular-nums mt-1 text-ink">
                  {branch.coordinates?.lat != null && branch.coordinates?.lng != null
                    ? `${branch.coordinates.lat}, ${branch.coordinates.lng}`
                    : 'Not specified'}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wider text-muted">Slug</dt>
                <dd className="mt-1 text-ink">{branch.slug}</dd>
              </div>
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Operations & Facilities" />
          <CardBody className="space-y-4 text-sm">
            <dl className="grid grid-cols-2 gap-4">
              <div>
                <dt className="text-xs uppercase tracking-wider text-muted">Timezone</dt>
                <dd className="mt-1 text-ink">{branch.timezone}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wider text-muted">Currency</dt>
                <dd className="mt-1 text-ink">{branch.currency}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wider text-muted">Check-in</dt>
                <dd className="tabular-nums mt-1 text-ink">{branch.checkInTime}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wider text-muted">Check-out</dt>
                <dd className="tabular-nums mt-1 text-ink">{branch.checkOutTime}</dd>
              </div>
            </dl>

            <div>
              <p className="mb-2 text-xs uppercase tracking-wider text-muted">Facilities</p>
              <div className="flex flex-wrap gap-1.5">
                {(branch.facilities || []).length ? (
                  branch.facilities.map((fac) => (
                    <Badge key={fac} variant="gold">
                      {fac}
                    </Badge>
                  ))
                ) : (
                  <span className="text-muted">No facilities tagged</span>
                )}
              </div>
            </div>
          </CardBody>
        </Card>
      </Grid>

      <BranchFormDrawer
        open={editOpen}
        onClose={() => setEditOpen(false)}
        initialBranch={branch}
        onSaved={() => {
          queryClient.invalidateQueries({ queryKey: ['branch-detail', id] });
          queryClient.invalidateQueries({ queryKey: ['branches-list'] });
        }}
      />
    </div>
  );
}
