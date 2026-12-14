import { Fragment, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, Trash2 } from 'lucide-react';
import {
  Badge,
  Button,
  Can,
  Card,
  CardBody,
  ConfirmDialog,
  ErrorState,
  Input,
  Modal,
  PageHeader,
  Skeleton,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { usersApi } from '../api/usersApi.js';

const createRoleSchema = z.object({
  name: z.string().trim().min(2, 'Role name must be at least 2 characters').max(60),
  description: z.string().trim().max(300).optional(),
});

export default function RolesMatrixPage() {
  const queryClient = useQueryClient();
  const { can } = usePermission();
  const canManage = can('roles.manage');

  const [createOpen, setCreateOpen] = useState(false);
  const [selectedPerms, setSelectedPerms] = useState([]);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['roles-catalogue'],
    queryFn: () => usersApi.listRoles(),
  });

  const roles = data?.roles || [];
  const catalogue = useMemo(() => data?.catalogue || [], [data?.catalogue]);

  const groupedCatalogue = useMemo(() => {
    const groups = new Map();
    for (const perm of catalogue) {
      const list = groups.get(perm.module) || [];
      list.push(perm);
      groups.set(perm.module, list);
    }
    return Array.from(groups.entries());
  }, [catalogue]);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(createRoleSchema) });

  const handleTogglePermission = async (role, permKey) => {
    if (!canManage || role.slug === 'super-admin') return;
    const hasPerm = role.permissions.includes(permKey);
    const nextPerms = hasPerm
      ? role.permissions.filter((p) => p !== permKey)
      : [...role.permissions, permKey];

    try {
      await usersApi.updateRole(role._id, { permissions: nextPerms });
      queryClient.invalidateQueries({ queryKey: ['roles-catalogue'] });
      toast.success(`Updated ${role.name}`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to update role permissions');
    }
  };

  const handleCreateRole = async (values) => {
    try {
      await usersApi.createRole({
        name: values.name,
        description: values.description || '',
        permissions: selectedPerms,
      });
      toast.success(`Role "${values.name}" created`);
      setCreateOpen(false);
      reset();
      setSelectedPerms([]);
      queryClient.invalidateQueries({ queryKey: ['roles-catalogue'] });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to create role');
    }
  };

  const handleDeleteRole = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await usersApi.deleteRole(deleteTarget._id);
      toast.success(`Role "${deleteTarget.name}" deleted`);
      setDeleteTarget(null);
      queryClient.invalidateQueries({ queryKey: ['roles-catalogue'] });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to delete role');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Access Control"
        title="Roles & Permission Matrix"
        subtitle="Review system role privileges or create custom operational roles."
        breadcrumbs={[{ label: 'Console', to: '/console/dashboard' }, { label: 'Roles & Access' }]}
        actions={
          <Can permission="roles.manage">
            <Button
              size="sm"
              leftIcon={<Plus className="h-4 w-4" strokeWidth={1.5} />}
              onClick={() => setCreateOpen(true)}
              data-testid="create-role-btn"
            >
              Create Custom Role
            </Button>
          </Can>
        }
      />

      {isLoading ? (
        <Skeleton className="h-96 w-full" />
      ) : isError ? (
        <ErrorState title="Unable to load permission matrix" onRetry={refetch} />
      ) : (
        <Card>
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[840px] border-collapse text-left text-sm">
                <thead className="border-b border-line bg-sand/60 text-xs font-semibold uppercase tracking-wider text-muted">
                  <tr>
                    <th className="sticky left-0 z-10 bg-sand/90 px-4 py-3.5 text-ink">
                      Permission
                    </th>
                    {roles.map((role) => (
                      <th key={role._id} className="px-3 py-3.5 text-center">
                        <div className="flex flex-col items-center gap-1">
                          <span className="text-ink">{role.name}</span>
                          <div className="flex items-center gap-1">
                            {role.isSystem ? (
                              <Badge variant="neutral">System</Badge>
                            ) : (
                              <>
                                <Badge variant="gold">Custom</Badge>
                                <Can permission="roles.manage">
                                  <button
                                    type="button"
                                    aria-label={`Delete ${role.name}`}
                                    onClick={() => setDeleteTarget(role)}
                                    className="rounded p-0.5 text-muted hover:text-danger"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                                  </button>
                                </Can>
                              </>
                            )}
                          </div>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {groupedCatalogue.map(([moduleName, perms]) => (
                    <Fragment key={moduleName}>
                      <tr className="bg-ivory">
                        <td
                          colSpan={roles.length + 1}
                          className="px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-gold"
                        >
                          {moduleName}
                        </td>
                      </tr>
                      {perms.map((perm) => (
                        <tr key={perm.key} className="hover:bg-ivory/60">
                          <td className="sticky left-0 bg-white px-4 py-2.5">
                            <p className="font-medium text-ink">{perm.key}</p>
                            <p className="text-xs text-muted">{perm.description}</p>
                          </td>
                          {roles.map((role) => {
                            const checked = role.permissions.includes(perm.key);
                            const disabled = !canManage || role.slug === 'super-admin';
                            return (
                              <td
                                key={`${role._id}-${perm.key}`}
                                className="px-3 py-2.5 text-center"
                              >
                                <input
                                  type="checkbox"
                                  aria-label={`${role.name} ${perm.key}`}
                                  checked={checked}
                                  disabled={disabled}
                                  onChange={() => handleTogglePermission(role, perm.key)}
                                  className="h-4 w-4 cursor-pointer accent-gold disabled:cursor-not-allowed disabled:opacity-60"
                                />
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Custom Role"
        subtitle="Define a specialized hotel role and assign its permissions."
        size="lg"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setCreateOpen(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" form="create-role-form" loading={isSubmitting}>
              Create Role
            </Button>
          </>
        }
      >
        <form
          id="create-role-form"
          onSubmit={handleSubmit(handleCreateRole)}
          noValidate
          className="space-y-4"
        >
          <Input
            label="Role Name"
            placeholder="e.g. Night Auditor"
            required
            error={errors.name?.message}
            {...register('name')}
          />
          <Textarea
            label="Description"
            rows={2}
            placeholder="Responsibilities and scope..."
            error={errors.description?.message}
            {...register('description')}
          />

          <div className="space-y-2">
            <p className="text-sm font-medium text-ink">Initial Permissions</p>
            <div className="grid max-h-60 grid-cols-1 gap-2 overflow-y-auto rounded-[var(--radius-control)] border border-line bg-white p-3 sm:grid-cols-2">
              {catalogue.map((perm) => {
                const checked = selectedPerms.includes(perm.key);
                return (
                  <label key={perm.key} className="flex cursor-pointer items-start gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedPerms((prev) =>
                          prev.includes(perm.key)
                            ? prev.filter((k) => k !== perm.key)
                            : [...prev, perm.key]
                        )
                      }
                      className="mt-0.5 h-3.5 w-3.5 accent-gold"
                    />
                    <span>
                      <strong className="text-ink">{perm.key}</strong>
                      <span className="block text-muted">{perm.description}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteRole}
        loading={deleting}
        title={`Delete custom role "${deleteTarget?.name}"?`}
        description="This permanently removes the custom role. Roles with active users cannot be deleted."
        confirmLabel="Delete Role"
      />
    </div>
  );
}
