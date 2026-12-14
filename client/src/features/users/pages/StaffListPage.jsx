import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Upload, UserPlus } from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  Can,
  ConfirmDialog,
  DataTable,
  ErrorState,
  Input,
  PageHeader,
  Select,
  StatusPill,
  toast,
} from '../../../shared/components/index.js';
import { usersApi } from '../api/usersApi.js';
import { StaffFormDrawer } from '../components/StaffFormDrawer.jsx';
import { StaffCsvImportModal } from '../components/StaffCsvImportModal.jsx';

export default function StaffListPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [toggleTarget, setToggleTarget] = useState(null);
  const [toggling, setToggling] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['staff-list', page, search, roleFilter, statusFilter],
    queryFn: () =>
      usersApi.listUsers({
        page,
        limit: 15,
        search: search || undefined,
        role: roleFilter || undefined,
        status: statusFilter || undefined,
      }),
  });

  const { data: rolesData } = useQuery({
    queryKey: ['roles-catalogue'],
    queryFn: () => usersApi.listRoles(),
  });

  const { data: branchesData } = useQuery({
    queryKey: ['accessible-branches'],
    queryFn: () => usersApi.getAccessibleBranches(),
  });

  const roles = rolesData?.roles || [];
  const branches = branchesData?.items || [];

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['staff-list'] });
    queryClient.invalidateQueries({ queryKey: ['users-summary'] });
  };

  const handleToggleStatus = async () => {
    if (!toggleTarget) return;
    setToggling(true);
    try {
      if (toggleTarget.status === 'Active') {
        await usersApi.deactivateUser(toggleTarget._id);
        toast.success(`${toggleTarget.firstName} deactivated and active sessions revoked.`);
      } else {
        await usersApi.reactivateUser(toggleTarget._id);
        toast.success(`${toggleTarget.firstName} reactivated.`);
      }
      setToggleTarget(null);
      refreshAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to update staff status');
    } finally {
      setToggling(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Team Directory"
        title="Staff Accounts"
        subtitle="Manage property team members, branch assignments, and access states."
        breadcrumbs={[{ label: 'Console', to: '/console/dashboard' }, { label: 'Staff' }]}
        actions={
          <Can permission="users.manage">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Upload className="h-4 w-4" strokeWidth={1.5} />}
              onClick={() => setImportOpen(true)}
            >
              Import CSV
            </Button>
            <Button
              size="sm"
              leftIcon={<UserPlus className="h-4 w-4" strokeWidth={1.5} />}
              onClick={() => {
                setEditingUser(null);
                setDrawerOpen(true);
              }}
              data-testid="add-staff-btn"
            >
              Add Staff Member
            </Button>
          </Can>
        }
      />

      {isError ? (
        <ErrorState title="Unable to load staff directory" onRetry={refetch} />
      ) : (
        <DataTable
          keyField="_id"
          loading={isLoading}
          data={data?.items || []}
          page={data?.page || 1}
          totalPages={data?.totalPages || 1}
          total={data?.total || 0}
          onPageChange={setPage}
          emptyTitle="No staff members match your filters"
          emptyDescription="Add a staff member or broaden your role and status filters."
          searchSlot={
            <Input
              aria-label="Search staff"
              placeholder="Search name, email, or title..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-64"
            />
          }
          filtersSlot={
            <div className="flex flex-wrap gap-2">
              <Select
                aria-label="Filter by role"
                value={roleFilter}
                onChange={(e) => {
                  setRoleFilter(e.target.value);
                  setPage(1);
                }}
                options={[
                  { value: '', label: 'All Roles' },
                  ...roles
                    .filter((r) => r.slug !== 'guest')
                    .map((r) => ({ value: r._id, label: r.name })),
                ]}
                className="w-44"
              />
              <Select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                options={[
                  { value: '', label: 'All Statuses' },
                  { value: 'Active', label: 'Active' },
                  { value: 'Inactive', label: 'Inactive' },
                  { value: 'Locked', label: 'Locked' },
                ]}
                className="w-44"
              />
            </div>
          }
          columns={[
            {
              key: 'name',
              label: 'Staff Member',
              render: (row) => (
                <Link
                  to={`/console/users/${row._id}`}
                  className="flex items-center gap-3 hover:underline"
                >
                  <Avatar src={row.avatarUrl} name={`${row.firstName} ${row.lastName}`} size="sm" />
                  <div>
                    <p className="font-medium text-ink">
                      {row.firstName} {row.lastName}
                    </p>
                    <p className="text-xs text-muted">{row.email}</p>
                  </div>
                </Link>
              ),
            },
            {
              key: 'role',
              label: 'Role',
              render: (row) => <Badge variant="gold">{row.role?.name || '—'}</Badge>,
            },
            {
              key: 'branches',
              label: 'Branches',
              render: (row) =>
                row.branches?.length
                  ? row.branches.map((b) => b.code || b.name).join(', ')
                  : 'All / Global',
            },
            {
              key: 'status',
              label: 'Status',
              render: (row) => (
                <StatusPill
                  status={
                    row.status === 'Active'
                      ? 'Confirmed'
                      : row.status === 'Inactive'
                        ? 'Cancelled'
                        : 'Pending'
                  }
                  label={row.status}
                />
              ),
            },
          ]}
          renderRowActions={(row) => (
            <div className="flex justify-end gap-2">
              <Link to={`/console/users/${row._id}`}>
                <Button variant="ghost" size="sm">
                  View
                </Button>
              </Link>
              <Can permission="users.manage">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setEditingUser(row);
                    setDrawerOpen(true);
                  }}
                >
                  Edit
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setToggleTarget(row)}>
                  {row.status === 'Active' ? 'Deactivate' : 'Reactivate'}
                </Button>
              </Can>
            </div>
          )}
        />
      )}

      <StaffFormDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        initialUser={editingUser}
        roles={roles}
        branches={branches}
        onSaved={refreshAll}
      />

      <StaffCsvImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={refreshAll}
      />

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        onClose={() => setToggleTarget(null)}
        onConfirm={handleToggleStatus}
        loading={toggling}
        variant={toggleTarget?.status === 'Active' ? 'danger' : 'primary'}
        title={
          toggleTarget?.status === 'Active'
            ? `Deactivate ${toggleTarget?.firstName}?`
            : `Reactivate ${toggleTarget?.firstName}?`
        }
        description={
          toggleTarget?.status === 'Active'
            ? 'This immediately revokes all active sessions and prevents sign-in.'
            : 'This restores console sign-in access for this team member.'
        }
        confirmLabel={toggleTarget?.status === 'Active' ? 'Deactivate' : 'Reactivate'}
      />
    </div>
  );
}
