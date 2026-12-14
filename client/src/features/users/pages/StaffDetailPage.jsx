import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Avatar,
  Badge,
  Button,
  Can,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
  StatusPill,
  Tabs,
  toast,
} from '../../../shared/components/index.js';
import { formatDate } from '../../../shared/utils/format.js';
import { usersApi } from '../api/usersApi.js';
import { StaffFormDrawer } from '../components/StaffFormDrawer.jsx';

export default function StaffDetailPage() {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState('profile');
  const [editOpen, setEditOpen] = useState(false);
  const [confirmMode, setConfirmMode] = useState(null); // 'deactivate' | 'reactivate' | 'reset'
  const [submitting, setSubmitting] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['staff-detail', id],
    queryFn: () => usersApi.getUser(id),
  });

  const { data: activityData, isLoading: activityLoading } = useQuery({
    queryKey: ['staff-activity', id],
    queryFn: () => usersApi.getUserActivity(id),
    enabled: activeTab === 'activity',
  });

  const { data: rolesData } = useQuery({
    queryKey: ['roles-catalogue'],
    queryFn: () => usersApi.listRoles(),
  });

  const { data: branchesData } = useQuery({
    queryKey: ['accessible-branches'],
    queryFn: () => usersApi.getAccessibleBranches(),
  });

  const user = data?.user;

  const refreshDetail = () => {
    queryClient.invalidateQueries({ queryKey: ['staff-detail', id] });
    queryClient.invalidateQueries({ queryKey: ['staff-activity', id] });
    queryClient.invalidateQueries({ queryKey: ['staff-list'] });
  };

  const handleUnlock = async () => {
    try {
      await usersApi.unlockUser(id);
      toast.success('Account unlocked');
      refreshDetail();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to unlock account');
    }
  };

  const handleConfirmedAction = async () => {
    setSubmitting(true);
    try {
      if (confirmMode === 'deactivate') {
        await usersApi.deactivateUser(id);
        toast.success('Account deactivated and active sessions revoked');
      } else if (confirmMode === 'reactivate') {
        await usersApi.reactivateUser(id);
        toast.success('Account reactivated');
      } else if (confirmMode === 'reset') {
        await usersApi.resetUserPassword(id);
        toast.success('Temporary password generated and emailed');
      }
      setConfirmMode(null);
      refreshDetail();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Action failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-14 w-1/2" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (isError || !user) {
    return <ErrorState title="Unable to load staff member" onRetry={refetch} />;
  }

  const fullName = `${user.firstName} ${user.lastName}`;
  const isLocked =
    user.status === 'Locked' || (user.lockUntil && new Date(user.lockUntil) > new Date());

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Staff Member"
        title={fullName}
        subtitle={`${user.jobTitle ? `${user.jobTitle} · ` : ''}${user.email}`}
        breadcrumbs={[
          { label: 'Console', to: '/console/dashboard' },
          { label: 'Staff', to: '/console/users' },
          { label: fullName },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill
              status={user.status === 'Active' ? 'Confirmed' : 'Cancelled'}
              label={user.status}
            />
            <Can permission="users.manage">
              <Button variant="secondary" size="sm" onClick={() => setEditOpen(true)}>
                Edit Profile
              </Button>
              {isLocked && (
                <Button variant="secondary" size="sm" onClick={handleUnlock}>
                  Unlock Account
                </Button>
              )}
              <Button variant="secondary" size="sm" onClick={() => setConfirmMode('reset')}>
                Reset Password
              </Button>
              {user.status === 'Active' ? (
                <Button variant="danger" size="sm" onClick={() => setConfirmMode('deactivate')}>
                  Deactivate
                </Button>
              ) : (
                <Button size="sm" onClick={() => setConfirmMode('reactivate')}>
                  Reactivate
                </Button>
              )}
            </Can>
          </div>
        }
      />

      <Tabs
        activeId={activeTab}
        onChange={setActiveTab}
        tabs={[
          {
            id: 'profile',
            label: 'Profile',
            content: (
              <Card>
                <CardBody className="flex flex-col gap-6 sm:flex-row sm:items-start">
                  <Avatar src={user.avatarUrl} name={fullName} size="lg" />
                  <dl className="grid flex-1 grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-xs uppercase tracking-wider text-muted">Full Name</dt>
                      <dd className="mt-1 font-medium text-ink">{fullName}</dd>
                    </div>
                    <div>
                      <dt className="text-xs uppercase tracking-wider text-muted">Email</dt>
                      <dd className="mt-1 text-ink">{user.email}</dd>
                    </div>
                    <div>
                      <dt className="text-xs uppercase tracking-wider text-muted">Phone</dt>
                      <dd className="mt-1 text-ink">{user.phone || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-xs uppercase tracking-wider text-muted">Job Title</dt>
                      <dd className="mt-1 text-ink">{user.jobTitle || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-xs uppercase tracking-wider text-muted">Joined</dt>
                      <dd className="mt-1 tabular-nums text-ink">{formatDate(user.createdAt)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs uppercase tracking-wider text-muted">2FA Enabled</dt>
                      <dd className="mt-1 text-ink">{user.twoFactor?.enabled ? 'Yes' : 'No'}</dd>
                    </div>
                  </dl>
                </CardBody>
              </Card>
            ),
          },
          {
            id: 'access',
            label: 'Access & Permissions',
            content: (
              <Card>
                <CardHeader
                  title={user.role?.name || 'Role'}
                  subtitle={
                    user.branches?.length
                      ? `Assigned branches: ${user.branches.map((b) => `${b.name} (${b.code})`).join(', ')}`
                      : 'Global / All Branches'
                  }
                />
                <CardBody>
                  <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">
                    Granted Permissions ({user.role?.permissions?.length || 0})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {(user.role?.permissions || []).map((perm) => (
                      <Badge key={perm} variant="neutral">
                        {perm}
                      </Badge>
                    ))}
                  </div>
                </CardBody>
              </Card>
            ),
          },
          {
            id: 'activity',
            label: 'Activity',
            content: activityLoading ? (
              <Skeleton className="h-48 w-full" />
            ) : (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader title="Sign-In History" />
                  <CardBody>
                    {!activityData?.loginHistory?.length ? (
                      <EmptyState
                        title="No sign-ins recorded"
                        description="Sign-in attempts for this account will appear here."
                      />
                    ) : (
                      <ul className="divide-y divide-line text-sm">
                        {activityData.loginHistory.map((entry, idx) => (
                          <li key={idx} className="flex items-center justify-between gap-4 py-2.5">
                            <div>
                              <StatusPill
                                status={entry.success ? 'Confirmed' : 'Cancelled'}
                                label={entry.success ? 'Success' : 'Failed'}
                              />
                              <p className="mt-1 text-xs text-muted">{entry.ip || 'Unknown IP'}</p>
                            </div>
                            <span className="tabular-nums text-xs text-muted">
                              {formatDate(entry.at, 'MMM d, yyyy HH:mm')}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </CardBody>
                </Card>

                <Card>
                  <CardHeader title="Audited Actions" />
                  <CardBody>
                    {!activityData?.actions?.length ? (
                      <EmptyState
                        title="No audited actions yet"
                        description="Actions performed by or on this account will appear here."
                      />
                    ) : (
                      <ul className="divide-y divide-line text-sm">
                        {activityData.actions.map((act) => (
                          <li
                            key={act._id}
                            className="flex items-center justify-between gap-4 py-2.5"
                          >
                            <div>
                              <p className="font-medium text-ink">{act.action}</p>
                              <p className="text-xs text-muted">{act.entityType}</p>
                            </div>
                            <span className="tabular-nums text-xs text-muted">
                              {formatDate(act.createdAt, 'MMM d, HH:mm')}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </CardBody>
                </Card>
              </div>
            ),
          },
        ]}
      />

      <StaffFormDrawer
        open={editOpen}
        onClose={() => setEditOpen(false)}
        initialUser={user}
        roles={rolesData?.roles || []}
        branches={branchesData?.items || []}
        onSaved={refreshDetail}
      />

      <ConfirmDialog
        open={Boolean(confirmMode)}
        onClose={() => setConfirmMode(null)}
        onConfirm={handleConfirmedAction}
        loading={submitting}
        variant={confirmMode === 'deactivate' ? 'danger' : 'primary'}
        title={
          confirmMode === 'deactivate'
            ? `Deactivate ${fullName}?`
            : confirmMode === 'reactivate'
              ? `Reactivate ${fullName}?`
              : `Reset password for ${fullName}?`
        }
        description={
          confirmMode === 'deactivate'
            ? 'This revokes all refresh sessions immediately and blocks console access.'
            : confirmMode === 'reactivate'
              ? 'This restores console sign-in access.'
              : 'A new temporary password will be emailed and existing sessions revoked.'
        }
        confirmLabel={
          confirmMode === 'deactivate'
            ? 'Deactivate'
            : confirmMode === 'reactivate'
              ? 'Reactivate'
              : 'Reset Password'
        }
      />
    </div>
  );
}
