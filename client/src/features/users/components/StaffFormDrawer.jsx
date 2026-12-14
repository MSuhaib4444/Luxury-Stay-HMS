import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Avatar,
  Button,
  Drawer,
  FileDropzone,
  Input,
  Select,
  toast,
} from '../../../shared/components/index.js';
import { usersApi } from '../api/usersApi.js';

const staffSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(80),
  lastName: z.string().trim().min(1, 'Last name is required').max(80),
  email: z.string().trim().email('Valid email is required'),
  phone: z.string().trim().optional(),
  jobTitle: z.string().trim().optional(),
  roleId: z.string().min(1, 'Select a role'),
  branches: z.array(z.string()).default([]),
  avatarUrl: z.string().optional(),
});

export function StaffFormDrawer({
  open,
  onClose,
  initialUser = null,
  roles = [],
  branches = [],
  onSaved,
}) {
  const isEditing = Boolean(initialUser);
  const [uploading, setUploading] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(staffSchema),
    defaultValues: {
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      jobTitle: '',
      roleId: '',
      branches: [],
      avatarUrl: '',
    },
  });

  useEffect(() => {
    if (!open) return;
    if (initialUser) {
      reset({
        firstName: initialUser.firstName || '',
        lastName: initialUser.lastName || '',
        email: initialUser.email || '',
        phone: initialUser.phone || '',
        jobTitle: initialUser.jobTitle || '',
        roleId: initialUser.role?._id || initialUser.role || '',
        branches: (initialUser.branches || []).map((b) => String(b._id || b)),
        avatarUrl: initialUser.avatarUrl || '',
      });
    } else {
      reset({
        firstName: '',
        lastName: '',
        email: '',
        phone: '',
        jobTitle: '',
        roleId: roles[0]?._id || '',
        branches: branches[0]?._id ? [String(branches[0]._id)] : [],
        avatarUrl: '',
      });
    }
  }, [open, initialUser, roles, branches, reset]);

  const avatarUrl = watch('avatarUrl');
  const selectedBranches = watch('branches') || [];
  const firstName = watch('firstName');
  const lastName = watch('lastName');

  const toggleBranch = (branchId) => {
    const exists = selectedBranches.includes(branchId);
    const next = exists
      ? selectedBranches.filter((b) => b !== branchId)
      : [...selectedBranches, branchId];
    setValue('branches', next);
  };

  const handleAvatarFiles = async (files) => {
    const file = files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const data = await usersApi.uploadAvatar(file);
      setValue('avatarUrl', data.avatarUrl);
      toast.success('Photo uploaded');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to upload photo');
    } finally {
      setUploading(false);
    }
  };

  const onSubmit = async (values) => {
    try {
      if (isEditing) {
        const payload = {
          firstName: values.firstName,
          lastName: values.lastName,
          phone: values.phone,
          jobTitle: values.jobTitle,
          roleId: values.roleId,
          branches: values.branches,
          avatarUrl: values.avatarUrl,
        };
        await usersApi.updateUser(initialUser._id, payload);
        toast.success('Staff member updated');
      } else {
        await usersApi.createUser(values);
        toast.success('Staff member created and temporary password emailed');
      }
      onSaved?.();
      onClose?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to save staff member');
    }
  };

  const assignableRoles = roles.filter((r) => r.slug !== 'guest');

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={isEditing ? 'Edit Staff Member' : 'Add Staff Member'}
      subtitle={
        isEditing
          ? 'Update profile, role assignment, or branch access.'
          : 'A temporary password will be emailed automatically.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="staff-form"
            loading={isSubmitting || uploading}
            data-testid="staff-submit-btn"
          >
            {isEditing ? 'Save Changes' : 'Create Staff Account'}
          </Button>
        </>
      }
    >
      <form id="staff-form" onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <div className="flex items-center gap-4">
          <Avatar
            src={avatarUrl}
            name={`${firstName || ''} ${lastName || ''}`.trim() || 'Staff'}
            size="lg"
          />
          <div className="flex-1">
            <FileDropzone
              label="Staff Portrait"
              hint="PNG, JPG, or WEBP up to 5MB"
              accept="image/jpeg,image/png,image/webp"
              onFiles={handleAvatarFiles}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="First Name"
            required
            error={errors.firstName?.message}
            {...register('firstName')}
          />
          <Input
            label="Last Name"
            required
            error={errors.lastName?.message}
            {...register('lastName')}
          />
        </div>

        <Input
          label="Work Email"
          type="email"
          required
          disabled={isEditing}
          error={errors.email?.message}
          {...register('email')}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input label="Phone" type="tel" error={errors.phone?.message} {...register('phone')} />
          <Input
            label="Job Title"
            placeholder="e.g. Head Concierge"
            error={errors.jobTitle?.message}
            {...register('jobTitle')}
          />
        </div>

        <Select
          label="Role"
          required
          error={errors.roleId?.message}
          options={assignableRoles.map((r) => ({ value: r._id, label: r.name }))}
          {...register('roleId')}
        />

        {branches.length > 0 && (
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-ink">Assigned Branches</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {branches.map((branch) => {
                const checked = selectedBranches.includes(String(branch._id));
                return (
                  <label
                    key={branch._id}
                    className="flex cursor-pointer items-center gap-2 rounded-[var(--radius-control)] border border-line bg-white px-3 py-2 text-sm hover:border-gold"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleBranch(String(branch._id))}
                      className="h-4 w-4 accent-gold"
                    />
                    <span className="truncate text-ink">
                      {branch.name} <span className="text-xs text-muted">({branch.code})</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}
      </form>
    </Drawer>
  );
}
