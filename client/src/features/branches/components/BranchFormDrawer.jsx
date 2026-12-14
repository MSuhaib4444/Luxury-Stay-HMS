import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Trash2 } from 'lucide-react';
import {
  Button,
  Drawer,
  FileDropzone,
  Input,
  Select,
  Switch,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { branchesApi } from '../api/branchesApi.js';

const FACILITY_OPTIONS = [
  'Spa & Thermal Sanctuary',
  'Private Beach / Waterfront',
  'Fine Dining Restaurant',
  'Rooftop Bar',
  '24h Concierge & Butler',
  'Chauffeur Transfers',
  'Heated Infinity Pool',
  'Fitness & Pilates Studio',
  'Private Boardrooms',
  'Valet Parking',
];

const TIMEZONES = [
  'UTC',
  'Europe/Zurich',
  'Europe/London',
  'Europe/Rome',
  'Asia/Tokyo',
  'America/New_York',
  'Asia/Dubai',
];

const branchSchema = z.object({
  name: z.string().trim().min(2, 'Branch name is required').max(120),
  code: z.string().trim().min(2, 'Branch code is required').max(16),
  email: z.string().trim().email('Valid email is required'),
  phone: z.string().trim().min(5, 'Phone is required'),
  line1: z.string().trim().min(1, 'Street address is required'),
  city: z.string().trim().min(1, 'City is required'),
  country: z.string().trim().min(1, 'Country is required'),
  postalCode: z.string().trim().optional(),
  timezone: z.string().min(2),
  currency: z.string().trim().length(3, 'Use 3-letter ISO code (e.g. USD, CHF)'),
  starRating: z.coerce.number().int().min(1).max(5),
  checkInTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM'),
  checkOutTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM'),
  lat: z.string().optional(),
  lng: z.string().optional(),
  description: z.string().trim().max(2000).optional(),
  isActive: z.boolean().default(true),
});

export function BranchFormDrawer({ open, onClose, initialBranch = null, onSaved }) {
  const isEditing = Boolean(initialBranch);
  const [facilities, setFacilities] = useState([]);
  const [gallery, setGallery] = useState([]);
  const [uploading, setUploading] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(branchSchema),
    defaultValues: {
      name: '',
      code: '',
      email: '',
      phone: '',
      line1: '',
      city: '',
      country: '',
      postalCode: '',
      timezone: 'UTC',
      currency: 'USD',
      starRating: 5,
      checkInTime: '14:00',
      checkOutTime: '12:00',
      lat: '',
      lng: '',
      description: '',
      isActive: true,
    },
  });

  useEffect(() => {
    if (!open) return;
    if (initialBranch) {
      reset({
        name: initialBranch.name || '',
        code: initialBranch.code || '',
        email: initialBranch.email || '',
        phone: initialBranch.phone || '',
        line1: initialBranch.address?.line1 || '',
        city: initialBranch.address?.city || '',
        country: initialBranch.address?.country || '',
        postalCode: initialBranch.address?.postalCode || '',
        timezone: initialBranch.timezone || 'UTC',
        currency: initialBranch.currency || 'USD',
        starRating: initialBranch.starRating || 5,
        checkInTime: initialBranch.checkInTime || '14:00',
        checkOutTime: initialBranch.checkOutTime || '12:00',
        lat:
          initialBranch.coordinates?.lat !== null && initialBranch.coordinates?.lat !== undefined
            ? String(initialBranch.coordinates.lat)
            : '',
        lng:
          initialBranch.coordinates?.lng !== null && initialBranch.coordinates?.lng !== undefined
            ? String(initialBranch.coordinates.lng)
            : '',
        description: initialBranch.description || '',
        isActive: initialBranch.isActive ?? initialBranch.status === 'Active',
      });
      setFacilities(initialBranch.facilities || []);
      setGallery(initialBranch.gallery || []);
    } else {
      reset({
        name: '',
        code: '',
        email: '',
        phone: '',
        line1: '',
        city: '',
        country: '',
        postalCode: '',
        timezone: 'UTC',
        currency: 'USD',
        starRating: 5,
        checkInTime: '14:00',
        checkOutTime: '12:00',
        lat: '',
        lng: '',
        description: '',
        isActive: true,
      });
      setFacilities(['24h Concierge & Butler', 'Fine Dining Restaurant']);
      setGallery([]);
    }
  }, [open, initialBranch, reset]);

  const isActive = watch('isActive');

  const toggleFacility = (fac) => {
    setFacilities((prev) => (prev.includes(fac) ? prev.filter((f) => f !== fac) : [...prev, fac]));
  };

  const handleGalleryUpload = async (files) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      const uploaded = await Promise.all(files.map((f) => branchesApi.uploadGalleryImage(f)));
      setGallery((prev) => [
        ...prev,
        ...uploaded.map((item, idx) => ({
          url: item.url,
          alt: 'Property gallery image',
          isPrimary: prev.length === 0 && idx === 0,
        })),
      ]);
      toast.success('Gallery photo uploaded');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to upload gallery image');
    } finally {
      setUploading(false);
    }
  };

  const onSubmit = async (values) => {
    const latNum = values.lat !== '' && values.lat !== undefined ? Number(values.lat) : null;
    const lngNum = values.lng !== '' && values.lng !== undefined ? Number(values.lng) : null;

    const payload = {
      name: values.name,
      code: values.code.toUpperCase(),
      email: values.email,
      phone: values.phone,
      timezone: values.timezone,
      currency: values.currency.toUpperCase(),
      starRating: Number(values.starRating),
      checkInTime: values.checkInTime,
      checkOutTime: values.checkOutTime,
      description: values.description || '',
      address: {
        line1: values.line1,
        city: values.city,
        country: values.country,
        postalCode: values.postalCode || '',
      },
      coordinates: {
        lat: Number.isFinite(latNum) ? latNum : null,
        lng: Number.isFinite(lngNum) ? lngNum : null,
      },
      facilities,
      gallery,
      isActive: values.isActive,
      status: values.isActive ? 'Active' : 'Inactive',
    };

    try {
      if (isEditing) {
        await branchesApi.update(initialBranch._id, payload);
        toast.success(`${values.name} updated`);
      } else {
        await branchesApi.create(payload);
        toast.success(`${values.name} created`);
      }
      onSaved?.();
      onClose?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to save branch');
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={isEditing ? `Edit ${initialBranch.name}` : 'New Hotel Branch'}
      subtitle="Configure property details, coordinates, facilities, and gallery."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="branch-form"
            loading={isSubmitting || uploading}
            data-testid="branch-submit-btn"
          >
            {isEditing ? 'Save Branch' : 'Create Branch'}
          </Button>
        </>
      }
    >
      <form id="branch-form" onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Input
            label="Property Name"
            required
            className="sm:col-span-2"
            error={errors.name?.message}
            {...register('name')}
          />
          <Input
            label="Code"
            required
            placeholder="GVA"
            error={errors.code?.message}
            {...register('code')}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Email"
            type="email"
            required
            error={errors.email?.message}
            {...register('email')}
          />
          <Input
            label="Phone"
            type="tel"
            required
            error={errors.phone?.message}
            {...register('phone')}
          />
        </div>

        <Input
          label="Street Address"
          required
          error={errors.line1?.message}
          {...register('line1')}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Input label="City" required error={errors.city?.message} {...register('city')} />
          <Input
            label="Country"
            required
            error={errors.country?.message}
            {...register('country')}
          />
          <Input
            label="Postal Code"
            error={errors.postalCode?.message}
            {...register('postalCode')}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Latitude (Optional)"
            type="number"
            step="any"
            placeholder="46.2044"
            {...register('lat')}
          />
          <Input
            label="Longitude (Optional)"
            type="number"
            step="any"
            placeholder="6.1432"
            {...register('lng')}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Select
            label="Timezone"
            options={TIMEZONES.map((tz) => ({ value: tz, label: tz }))}
            {...register('timezone')}
          />
          <Input
            label="Currency"
            required
            error={errors.currency?.message}
            {...register('currency')}
          />
          <Select
            label="Star Rating"
            options={[5, 4, 3].map((n) => ({ value: String(n), label: `${n} Stars` }))}
            {...register('starRating')}
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Input
            label="Check-in Time"
            error={errors.checkInTime?.message}
            {...register('checkInTime')}
          />
          <Input
            label="Check-out Time"
            error={errors.checkOutTime?.message}
            {...register('checkOutTime')}
          />
        </div>

        <Textarea label="Description" rows={3} {...register('description')} />

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-ink">Facilities</legend>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {FACILITY_OPTIONS.map((fac) => (
              <label
                key={fac}
                className="flex cursor-pointer items-center gap-2 rounded-[var(--radius-control)] border border-line bg-white px-3 py-1.5 text-xs text-ink hover:border-gold"
              >
                <input
                  type="checkbox"
                  checked={facilities.includes(fac)}
                  onChange={() => toggleFacility(fac)}
                  className="h-3.5 w-3.5 accent-gold"
                />
                <span>{fac}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="space-y-2">
          <FileDropzone
            label="Property Gallery"
            hint="PNG, JPG, or WEBP up to 5MB"
            accept="image/jpeg,image/png,image/webp"
            multiple
            onFiles={handleGalleryUpload}
          />
          {gallery.length > 0 && (
            <div className="grid grid-cols-3 gap-2 pt-1">
              {gallery.map((img, idx) => (
                <div
                  key={`${img.url}-${idx}`}
                  className="relative overflow-hidden rounded border border-line"
                >
                  <img
                    src={img.url}
                    alt={img.alt || 'Branch'}
                    className="h-16 w-full object-cover"
                  />
                  <button
                    type="button"
                    aria-label="Remove gallery photo"
                    onClick={() => setGallery((prev) => prev.filter((_, i) => i !== idx))}
                    className="absolute right-1 top-1 rounded bg-ink/75 p-1 text-ivory hover:bg-danger"
                  >
                    <Trash2 className="h-3 w-3" strokeWidth={1.5} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <Switch
          label="Branch Active"
          description="Inactive branches are hidden from public bookings."
          checked={isActive}
          onChange={(v) => setValue('isActive', v)}
        />
      </form>
    </Drawer>
  );
}
