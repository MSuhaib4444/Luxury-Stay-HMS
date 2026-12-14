import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Button,
  Checkbox,
  Drawer,
  Input,
  Select,
  toast,
} from '../../../shared/components/index.js';
import { usersApi } from '../api/usersApi.js';

const guestSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(80),
  lastName: z.string().trim().min(1, 'Last name is required').max(80),
  email: z.union([z.string().trim().email('Valid email is required'), z.literal('')]).optional(),
  phone: z.string().trim().optional(),
  nationality: z.string().trim().optional(),
  idType: z.enum(['', 'Passport', 'NationalID', 'DriversLicense', 'Other']).optional(),
  idNumber: z.string().trim().optional(),
  idCountry: z.string().trim().optional(),
  vipTier: z.enum(['None', 'Silver', 'Gold', 'Patron']).default('None'),
  isVip: z.boolean().default(false),
  tagsText: z.string().optional(),
});

export function GuestFormDrawer({ open, onClose, initialGuest = null, onSaved }) {
  const isEditing = Boolean(initialGuest);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(guestSchema),
    defaultValues: {
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      nationality: '',
      idType: '',
      idNumber: '',
      idCountry: '',
      vipTier: 'None',
      isVip: false,
      tagsText: '',
    },
  });

  useEffect(() => {
    if (!open) return;
    if (initialGuest) {
      reset({
        firstName: initialGuest.firstName || '',
        lastName: initialGuest.lastName || '',
        email: initialGuest.email || '',
        phone: initialGuest.phone || '',
        nationality: initialGuest.nationality || '',
        idType: initialGuest.idDocument?.type || '',
        idNumber: '',
        idCountry: initialGuest.idDocument?.country || '',
        vipTier: initialGuest.vipTier || 'None',
        isVip: Boolean(initialGuest.isVip),
        tagsText: (initialGuest.tags || []).join(', '),
      });
    } else {
      reset({
        firstName: '',
        lastName: '',
        email: '',
        phone: '',
        nationality: '',
        idType: 'Passport',
        idNumber: '',
        idCountry: '',
        vipTier: 'None',
        isVip: false,
        tagsText: '',
      });
    }
  }, [open, initialGuest, reset]);

  const onSubmit = async (values) => {
    const tags = (values.tagsText || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const payload = {
      firstName: values.firstName,
      lastName: values.lastName,
      email: values.email || '',
      phone: values.phone || '',
      nationality: values.nationality || '',
      vipTier: values.vipTier,
      isVip: values.isVip || values.vipTier !== 'None',
      tags,
    };

    if (values.idType || values.idNumber || values.idCountry) {
      payload.idDocument = {
        type: values.idType || '',
        country: values.idCountry || '',
        ...(values.idNumber ? { number: values.idNumber } : {}),
      };
    }

    try {
      if (isEditing) {
        await usersApi.updateGuest(initialGuest._id, payload);
        toast.success('Guest profile updated');
      } else {
        await usersApi.createGuest(payload);
        toast.success('Walk-in guest profile created');
      }
      onSaved?.();
      onClose?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to save guest profile');
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={isEditing ? 'Edit Guest Profile' : 'Quick-Create Walk-In Guest'}
      subtitle="Identity numbers are automatically masked in standard views."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" form="guest-form" loading={isSubmitting}>
            {isEditing ? 'Save Changes' : 'Create Guest'}
          </Button>
        </>
      }
    >
      <form id="guest-form" onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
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
          label="Email (Optional)"
          type="email"
          error={errors.email?.message}
          {...register('email')}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input label="Phone" type="tel" error={errors.phone?.message} {...register('phone')} />
          <Input
            label="Nationality"
            placeholder="e.g. Swiss"
            error={errors.nationality?.message}
            {...register('nationality')}
          />
        </div>

        <div className="rounded-[var(--radius-control)] border border-line bg-ivory/70 p-3.5 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">
            Identity Document
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Document Type"
              options={[
                { value: '', label: 'None' },
                { value: 'Passport', label: 'Passport' },
                { value: 'NationalID', label: 'National ID' },
                { value: 'DriversLicense', label: "Driver's License" },
                { value: 'Other', label: 'Other' },
              ]}
              {...register('idType')}
            />
            <Input label="Issuing Country" placeholder="e.g. CH" {...register('idCountry')} />
          </div>
          <Input
            label={isEditing ? 'Replace ID Number (Leave blank to keep)' : 'Document Number'}
            placeholder="e.g. P99887766"
            {...register('idNumber')}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label="VIP Tier"
            options={[
              { value: 'None', label: 'Standard' },
              { value: 'Silver', label: 'Silver' },
              { value: 'Gold', label: 'Gold' },
              { value: 'Patron', label: 'Patron' },
            ]}
            {...register('vipTier')}
          />
          <Input
            label="Tags (comma-separated)"
            placeholder="VIP, Corporate, Repeat"
            {...register('tagsText')}
          />
        </div>

        <Checkbox label="Flag as VIP guest" {...register('isVip')} />
      </form>
    </Drawer>
  );
}
