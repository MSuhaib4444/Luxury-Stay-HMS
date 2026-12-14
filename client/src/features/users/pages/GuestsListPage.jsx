import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { GitMerge, UserPlus } from 'lucide-react';
import {
  Badge,
  Button,
  Can,
  DataTable,
  ErrorState,
  Input,
  PageHeader,
  StatusPill,
} from '../../../shared/components/index.js';
import { usersApi } from '../api/usersApi.js';
import { GuestFormDrawer } from '../components/GuestFormDrawer.jsx';
import { MergeGuestsModal } from '../components/MergeGuestsModal.jsx';

const QUICK_FILTERS = [
  { id: '', label: 'All Guests' },
  { id: 'vip', label: 'VIP' },
  { id: 'corporate', label: 'Corporate' },
  { id: 'repeat', label: 'Repeat' },
  { id: 'flagged', label: 'Flagged (DNR)' },
];

export default function GuestsListPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [quickFilter, setQuickFilter] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['guests-list', page, search, quickFilter],
    queryFn: () =>
      usersApi.listGuests({
        page,
        limit: 15,
        search: search || undefined,
        filter: quickFilter || undefined,
      }),
  });

  const refreshList = () => {
    queryClient.invalidateQueries({ queryKey: ['guests-list'] });
    queryClient.invalidateQueries({ queryKey: ['users-summary'] });
  };

  return (
    <div>
      <PageHeader
        eyebrow="Guest Directory"
        title="Guest Profiles"
        subtitle="Search guest preferences, loyalty tiers, masked documents, and duplicate records."
        breadcrumbs={[{ label: 'Console', to: '/console/dashboard' }, { label: 'Guests' }]}
        actions={
          <>
            <Can permission="guests.merge">
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<GitMerge className="h-4 w-4" strokeWidth={1.5} />}
                onClick={() => setMergeOpen(true)}
              >
                Find Duplicates
              </Button>
            </Can>
            <Can permission="guests.write">
              <Button
                size="sm"
                leftIcon={<UserPlus className="h-4 w-4" strokeWidth={1.5} />}
                onClick={() => setDrawerOpen(true)}
                data-testid="add-guest-btn"
              >
                Quick-Create Walk-In
              </Button>
            </Can>
          </>
        }
      />

      {isError ? (
        <ErrorState title="Unable to load guest directory" onRetry={refetch} />
      ) : (
        <DataTable
          keyField="_id"
          loading={isLoading}
          data={data?.items || []}
          page={data?.page || 1}
          totalPages={data?.totalPages || 1}
          total={data?.total || 0}
          onPageChange={setPage}
          emptyTitle="No guests match your search"
          emptyDescription="Create a walk-in guest profile or clear active filters."
          searchSlot={
            <Input
              aria-label="Search guests"
              placeholder="Search name, email, phone, or ID last 4..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-72"
            />
          }
          filtersSlot={
            <div className="flex flex-wrap gap-1.5">
              {QUICK_FILTERS.map((f) => (
                <Button
                  key={f.id}
                  size="sm"
                  variant={quickFilter === f.id ? 'primary' : 'secondary'}
                  onClick={() => {
                    setQuickFilter(f.id);
                    setPage(1);
                  }}
                >
                  {f.label}
                </Button>
              ))}
            </div>
          }
          columns={[
            {
              key: 'name',
              label: 'Guest',
              render: (row) => (
                <Link to={`/console/guests/${row._id}`} className="block hover:underline">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-ink">
                      {row.firstName} {row.lastName}
                    </span>
                    {(row.isVip || row.vipTier !== 'None') && (
                      <Badge variant="gold">{row.vipTier !== 'None' ? row.vipTier : 'VIP'}</Badge>
                    )}
                    {row.doNotRent && <StatusPill status="Cancelled" label="Do Not Rent" />}
                  </div>
                  <p className="text-xs text-muted">{row.email || 'Walk-in / No email'}</p>
                </Link>
              ),
            },
            {
              key: 'phone',
              label: 'Phone',
              render: (row) => row.phone || '—',
            },
            {
              key: 'idDocument',
              label: 'Identity Doc',
              numeric: true,
              render: (row) => row.idDocument?.maskedNumber || '—',
            },
            {
              key: 'tags',
              label: 'Tags',
              render: (row) =>
                row.tags?.length ? (
                  <div className="flex flex-wrap gap-1">
                    {row.tags.slice(0, 3).map((tag) => (
                      <Badge key={tag} variant="neutral">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  '—'
                ),
            },
          ]}
          renderRowActions={(row) => (
            <Link to={`/console/guests/${row._id}`}>
              <Button variant="ghost" size="sm">
                View Profile
              </Button>
            </Link>
          )}
        />
      )}

      <GuestFormDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onSaved={refreshList}
      />
      <MergeGuestsModal
        open={mergeOpen}
        onClose={() => setMergeOpen(false)}
        onMerged={refreshList}
      />
    </div>
  );
}
