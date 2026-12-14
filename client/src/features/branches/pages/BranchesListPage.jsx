import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MapPin, Plus, Star } from 'lucide-react';
import {
  Badge,
  Button,
  Can,
  Card,
  CardBody,
  EmptyState,
  ErrorState,
  Grid,
  Input,
  PageHeader,
  Skeleton,
  StatusPill,
} from '../../../shared/components/index.js';
import { CURATED_MEDIA } from '../../../shared/constants/media.js';
import { branchesApi } from '../api/branchesApi.js';
import { BranchFormDrawer } from '../components/BranchFormDrawer.jsx';

export default function BranchesListPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['branches-list', search],
    queryFn: () => branchesApi.list({ search: search || undefined, limit: 50 }),
  });

  const branches = data?.items || [];

  const refreshBranches = () => {
    queryClient.invalidateQueries({ queryKey: ['branches-list'] });
    queryClient.invalidateQueries({ queryKey: ['accessible-branches'] });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Properties"
        title="Hotel Branches"
        subtitle="Manage LuxuryStay properties, addresses, facilities, and operating hours."
        breadcrumbs={[{ label: 'Console', to: '/console/dashboard' }, { label: 'Branches' }]}
        actions={
          <Can permission="branches.manage">
            <Button
              size="sm"
              leftIcon={<Plus className="h-4 w-4" strokeWidth={1.5} />}
              onClick={() => {
                setEditingBranch(null);
                setDrawerOpen(true);
              }}
              data-testid="add-branch-btn"
            >
              Add Branch
            </Button>
          </Can>
        }
      />

      <div className="max-w-xs">
        <Input
          aria-label="Search branches"
          placeholder="Search city, name, or code..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {isLoading ? (
        <Grid cols={3}>
          {Array.from({ length: 3 }).map((_, idx) => (
            <Skeleton key={idx} className="h-72 w-full" />
          ))}
        </Grid>
      ) : isError ? (
        <ErrorState title="Unable to load branches" onRetry={refetch} />
      ) : branches.length === 0 ? (
        <EmptyState
          title="No branches found"
          description="Add your first hotel property or refine your search."
        />
      ) : (
        <Grid cols={3}>
          {branches.map((branch) => {
            const cover = branch.gallery?.[0]?.url || CURATED_MEDIA.heroLobby.url;
            return (
              <Card key={branch._id} interactive className="overflow-hidden">
                <div className="relative h-44 overflow-hidden bg-navy">
                  <img
                    src={cover}
                    alt={branch.name}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute left-3 top-3">
                    <Badge variant="navy">{branch.code}</Badge>
                  </div>
                  <div className="absolute right-3 top-3">
                    <StatusPill
                      status={branch.isActive ? 'Confirmed' : 'Cancelled'}
                      label={branch.isActive ? 'Active' : 'Inactive'}
                    />
                  </div>
                </div>
                <CardBody className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="font-serif text-xl font-medium text-ink">{branch.name}</h2>
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-muted">
                        <MapPin className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                        {branch.address?.city}, {branch.address?.country}
                      </p>
                    </div>
                    <span className="tabular-nums flex items-center gap-1 text-xs font-medium text-ink">
                      <Star className="h-3.5 w-3.5 fill-gold text-gold" strokeWidth={1.5} />
                      {branch.starRating || 5}
                    </span>
                  </div>

                  <p className="tabular-nums text-xs text-slate">
                    {branch.currency} &middot; {branch.timezone} &middot; Check-in{' '}
                    {branch.checkInTime}
                  </p>

                  <div className="flex items-center justify-between border-t border-line pt-3">
                    <Link to={`/console/branches/${branch._id}`}>
                      <Button variant="ghost" size="sm">
                        View Details
                      </Button>
                    </Link>
                    <Can permission="branches.manage">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setEditingBranch(branch);
                          setDrawerOpen(true);
                        }}
                      >
                        Edit
                      </Button>
                    </Can>
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </Grid>
      )}

      <BranchFormDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        initialBranch={editingBranch}
        onSaved={refreshBranches}
      />
    </div>
  );
}
