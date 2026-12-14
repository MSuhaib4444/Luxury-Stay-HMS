import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowLeft, ArrowUp, Check, Plus, Star, Trash2 } from 'lucide-react';
import {
  Badge,
  Breadcrumbs,
  Button,
  Card,
  CardBody,
  CardHeader,
  ErrorState,
  FileDropzone,
  Input,
  PageHeader,
  Select,
  Skeleton,
  Switch,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { CURATED_MEDIA } from '../../../shared/constants/media.js';
import { cn } from '../../../shared/utils/cn.js';
import { settingsApi } from '../../settings/api/settingsApi.js';
import { usersApi } from '../../users/api/usersApi.js';
import { roomsApi } from '../api/roomsApi.js';

const BED_TYPES = ['King Bed', 'Queen Bed', 'Twin Bed', 'Sofa Bed', 'Daybed', 'Crib'];

const CURATED_GALLERY_CHOICES = [
  { label: 'Royal Suite', ...CURATED_MEDIA.royalSuite },
  { label: 'Courtyard Pool', ...CURATED_MEDIA.heroLobby },
  { label: 'Spa Sanctuary', ...CURATED_MEDIA.spaSanctuary },
  { label: 'Private Dining', ...CURATED_MEDIA.privateDining },
];

function parseBedConfigToRows(configStr) {
  if (!configStr || typeof configStr !== 'string') {
    return [{ count: 1, type: 'King Bed' }];
  }
  const parts = configStr
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return [{ count: 1, type: 'King Bed' }];

  return parts.map((part) => {
    const match = part.match(/^(\d+)\s+(.+)$/);
    if (match) {
      return { count: Number(match[1]) || 1, type: match[2].trim() };
    }
    return { count: 1, type: part };
  });
}

function composeBedConfig(rows) {
  return rows
    .filter((r) => Number(r.count) > 0 && r.type.trim())
    .map((r) => `${Number(r.count)} ${r.type.trim()}`)
    .join(' + ');
}

export default function RoomTypeEditorPage() {
  const { id } = useParams();
  const isEditing = Boolean(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const role = useAuthStore((s) => s.role);
  const user = useAuthStore((s) => s.user);
  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  const isSuperAdmin = role === 'Super Admin';

  const defaultBranchId = selectedBranchId || user?.branches?.[0]?._id || user?.branches?.[0] || '';

  const [branchId, setBranchId] = useState(defaultBranchId);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [view, setView] = useState('Garden Courtyard');
  const [description, setDescription] = useState('');
  const [sizeSqm, setSizeSqm] = useState('42');
  const [baseRateDollars, setBaseRateDollars] = useState('380.00');
  const [maxAdults, setMaxAdults] = useState('2');
  const [maxChildren, setMaxChildren] = useState('1');
  const [maxOccupancy, setMaxOccupancy] = useState('3');
  const [sortOrder, setSortOrder] = useState('1');
  const [isActive, setIsActive] = useState(true);

  const [bedRows, setBedRows] = useState([{ count: 1, type: 'King Bed' }]);
  const [selectedAmenities, setSelectedAmenities] = useState([]);
  const [gallery, setGallery] = useState([
    { url: CURATED_MEDIA.royalSuite.url, alt: CURATED_MEDIA.royalSuite.alt, isPrimary: true },
  ]);
  const [customUrl, setCustomUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});

  const { data: branchesData } = useQuery({
    queryKey: ['accessible-branches'],
    queryFn: () => usersApi.getAccessibleBranches(),
    enabled: isSuperAdmin && !isEditing,
  });

  const { data: masterData } = useQuery({
    queryKey: ['master-data', branchId || 'all'],
    queryFn: () => settingsApi.listMasterData(),
  });

  const {
    data: existingData,
    isLoading: loadingExisting,
    isError: errorExisting,
    refetch,
  } = useQuery({
    queryKey: ['room-type-detail', id],
    queryFn: () => roomsApi.getRoomTypeById(id),
    enabled: isEditing,
  });

  useEffect(() => {
    if (!isEditing && !branchId && branchesData?.items?.[0]?._id) {
      setBranchId(String(branchesData.items[0]._id));
    }
  }, [branchId, branchesData, isEditing]);

  useEffect(() => {
    const rt = existingData?.roomType;
    if (!rt) return;
    setBranchId(String(rt.branch?._id || rt.branch || ''));
    setName(rt.name || '');
    setCode(rt.code || '');
    setView(rt.view || '');
    setDescription(rt.description || '');
    setSizeSqm(String(rt.sizeSqm ?? 38));
    setBaseRateDollars(((rt.baseRateMinor || 0) / 100).toFixed(2));
    setMaxAdults(String(rt.maxAdults ?? 2));
    setMaxChildren(String(rt.maxChildren ?? 1));
    setMaxOccupancy(String(rt.maxOccupancy ?? 3));
    setSortOrder(String(rt.sortOrder ?? 0));
    setIsActive(rt.isActive !== false);
    setBedRows(parseBedConfigToRows(rt.bedConfig));
    setSelectedAmenities((rt.amenities || []).map((a) => String(a._id || a)));
    const imgs = rt.gallery || rt.images || [];
    setGallery(imgs.length > 0 ? imgs : []);
  }, [existingData]);

  const bedPreview = useMemo(() => composeBedConfig(bedRows) || '1 King Bed', [bedRows]);
  const amenitiesCatalogue = masterData?.amenities || [];

  const toggleAmenity = (amenityId) => {
    const idStr = String(amenityId);
    setSelectedAmenities((prev) =>
      prev.includes(idStr) ? prev.filter((x) => x !== idStr) : [...prev, idStr]
    );
  };

  const handleUploadFiles = async (files) => {
    setUploading(true);
    try {
      const uploaded = [];
      for (const file of files) {
        const res = await roomsApi.uploadRoomTypeImage(file);
        uploaded.push({
          url: res.url,
          alt: name || file.name.replace(/\.[^.]+$/, ''),
          isPrimary: gallery.length === 0 && uploaded.length === 0,
        });
      }
      setGallery((prev) => [...prev, ...uploaded]);
      toast.success(`Uploaded ${uploaded.length} photo(s)`);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Image upload failed');
    } finally {
      setUploading(false);
    }
  };

  const addGalleryItem = (url, alt = '') => {
    const trimmed = url.trim();
    if (!trimmed) return;
    setGallery((prev) => [
      ...prev,
      { url: trimmed, alt: alt || name || 'Suite photograph', isPrimary: prev.length === 0 },
    ]);
    setCustomUrl('');
  };

  const setPrimaryPhoto = (idx) => {
    setGallery((prev) => prev.map((item, i) => ({ ...item, isPrimary: i === idx })));
  };

  const movePhoto = (idx, direction) => {
    const target = idx + direction;
    if (target < 0 || target >= gallery.length) return;
    setGallery((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const removePhoto = (idx) => {
    setGallery((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      if (next.length > 0 && !next.some((img) => img.isPrimary)) {
        next[0] = { ...next[0], isPrimary: true };
      }
      return next;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const nextErrors = {};
    if (!isEditing && !branchId) nextErrors.branch = 'Select a target branch';
    if (name.trim().length < 2) nextErrors.name = 'Room type name is required';
    if (!code.trim()) nextErrors.code = 'Short code is required';

    const adultsNum = Number(maxAdults);
    const childrenNum = Number(maxChildren);
    const occNum = Number(maxOccupancy);
    if (occNum < adultsNum) {
      nextErrors.maxOccupancy = 'Max occupancy must be at least max adults';
    }

    const rateMinor = Math.round(Number(baseRateDollars) * 100);
    if (!Number.isFinite(rateMinor) || rateMinor < 0) {
      nextErrors.baseRateDollars = 'Enter a valid non-negative nightly rate';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSaving(true);
    setErrors({});
    try {
      const payload = {
        ...(isEditing ? {} : { branch: branchId }),
        name: name.trim(),
        code: code.trim().toUpperCase(),
        view: view.trim(),
        description: description.trim(),
        sizeSqm: Number(sizeSqm) || 38,
        baseRateMinor: rateMinor,
        maxAdults: adultsNum,
        maxChildren: childrenNum,
        maxOccupancy: occNum,
        bedConfig: bedPreview,
        amenities: selectedAmenities,
        gallery,
        sortOrder: Number(sortOrder) || 0,
        isActive,
      };

      if (isEditing) {
        await roomsApi.updateRoomType(id, payload);
        toast.success('Room category updated');
      } else {
        await roomsApi.createRoomType(payload);
        toast.success('Room category created');
      }

      queryClient.invalidateQueries({ queryKey: ['room-types'] });
      queryClient.invalidateQueries({ queryKey: ['room-rack'] });
      navigate('/console/rooms?view=types');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to save room category');
    } finally {
      setSaving(false);
    }
  };

  if (isEditing && loadingExisting) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-14 w-80" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (isEditing && errorExisting) {
    return (
      <ErrorState
        title="Could not load room category"
        message="This room category could not be fetched."
        onRetry={refetch}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Breadcrumbs
          items={[
            { label: 'Rooms & Rack', to: '/console/rooms?view=types' },
            { label: isEditing ? `Edit ${name || 'Category'}` : 'New Room Type' },
          ]}
        />
        <Link to="/console/rooms?view=types">
          <Button variant="ghost" size="sm">
            <ArrowLeft className="h-4 w-4" strokeWidth={1.5} /> Back to Room Types
          </Button>
        </Link>
      </div>

      <PageHeader
        eyebrow="Accommodations"
        title={isEditing ? `Edit ${name || 'Room Category'}` : 'Create Room Category'}
        subtitle="Define spatial dimensions, sleeping arrangements, signature amenities, and photography."
      />

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="space-y-6 xl:col-span-7">
          <Card>
            <CardHeader
              title="Identity & Pricing"
              subtitle="Category code, view orientation, floor area, and nightly base rate."
            />
            <CardBody className="space-y-4">
              {!isEditing && isSuperAdmin && (
                <Select
                  label="Property Branch"
                  required
                  error={errors.branch}
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  options={[
                    { value: '', label: 'Select branch...' },
                    ...(branchesData?.items || []).map((b) => ({
                      value: String(b._id),
                      label: `${b.name} (${b.code})`,
                    })),
                  ]}
                />
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Input
                  label="Category Name"
                  required
                  error={errors.name}
                  placeholder="Deluxe Lakefront Suite"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="sm:col-span-2"
                />
                <Input
                  label="Short Code"
                  required
                  error={errors.code}
                  placeholder="DLX"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Input
                  label="Base Rate (per night)"
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  error={errors.baseRateDollars}
                  value={baseRateDollars}
                  onChange={(e) => setBaseRateDollars(e.target.value)}
                />
                <Input
                  label="Suite Area (m²)"
                  type="number"
                  min="10"
                  value={sizeSqm}
                  onChange={(e) => setSizeSqm(e.target.value)}
                />
                <Input
                  label="View"
                  placeholder="Lake Panorama"
                  value={view}
                  onChange={(e) => setView(e.target.value)}
                />
              </div>

              <Textarea
                label="Guest-Facing Description"
                rows={3}
                placeholder="Sun-drenched corner suite with private limestone terrace and bespoke oak millwork."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                <Input
                  label="Max Adults"
                  type="number"
                  min="1"
                  max="12"
                  value={maxAdults}
                  onChange={(e) => setMaxAdults(e.target.value)}
                />
                <Input
                  label="Max Children"
                  type="number"
                  min="0"
                  max="12"
                  value={maxChildren}
                  onChange={(e) => setMaxChildren(e.target.value)}
                />
                <Input
                  label="Max Total Guests"
                  type="number"
                  min="1"
                  max="16"
                  error={errors.maxOccupancy}
                  value={maxOccupancy}
                  onChange={(e) => setMaxOccupancy(e.target.value)}
                />
                <Input
                  label="Display Order"
                  type="number"
                  min="0"
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value)}
                />
              </div>

              <Switch
                label="Active for reservations and inventory assignment"
                checked={isActive}
                onChange={setIsActive}
              />
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Bed Configuration Builder"
              subtitle="Compose exact sleeping arrangements displayed to guests and housekeeping."
              action={
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setBedRows((r) => [...r, { count: 1, type: 'Twin Bed' }])}
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.5} /> Add Bed
                </Button>
              }
            />
            <CardBody className="space-y-4">
              {bedRows.map((row, idx) => (
                <div key={idx} className="flex items-end gap-3">
                  <Input
                    label={idx === 0 ? 'Quantity' : undefined}
                    type="number"
                    min="1"
                    max="6"
                    value={String(row.count)}
                    onChange={(e) =>
                      setBedRows((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, count: Number(e.target.value) || 1 } : item
                        )
                      )
                    }
                    className="w-24"
                  />
                  <Select
                    label={idx === 0 ? 'Bed Style' : undefined}
                    value={row.type}
                    onChange={(e) =>
                      setBedRows((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, type: e.target.value } : item
                        )
                      )
                    }
                    options={BED_TYPES.map((t) => ({ value: t, label: t }))}
                    className="flex-1"
                  />
                  {bedRows.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label="Remove bed row"
                      onClick={() => setBedRows((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <Trash2 className="h-4 w-4 text-danger" strokeWidth={1.5} />
                    </Button>
                  )}
                </div>
              ))}

              <div className="rounded-[var(--radius-control)] border border-line bg-ivory px-4 py-2.5 text-sm">
                <span className="text-xs font-semibold uppercase tracking-wider text-gold">
                  Composed Configuration:{' '}
                </span>
                <span className="font-medium text-ink" data-testid="bed-config-preview">
                  {bedPreview}
                </span>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Signature Amenities"
              subtitle="Select amenities included with this room category."
            />
            <CardBody>
              {amenitiesCatalogue.length === 0 ? (
                <p className="text-sm text-muted">
                  No amenities configured yet. Add amenities in Settings → Master Data.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {amenitiesCatalogue.map((am) => {
                    const checked = selectedAmenities.includes(String(am._id));
                    return (
                      <button
                        key={am._id}
                        type="button"
                        onClick={() => toggleAmenity(am._id)}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors',
                          checked
                            ? 'border-gold bg-gold/15 text-ink'
                            : 'border-line bg-white text-slate hover:border-gold/60'
                        )}
                      >
                        {checked && <Check className="h-3.5 w-3.5 text-gold" strokeWidth={2} />}
                        <span>{am.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </CardBody>
          </Card>
        </div>

        <div className="space-y-6 xl:col-span-5">
          <Card>
            <CardHeader
              title="Photography Gallery"
              subtitle="Upload photos, reorder frames, and designate the cover photograph."
            />
            <CardBody className="space-y-4">
              <FileDropzone
                label={uploading ? 'Uploading...' : 'Upload Suite Photographs'}
                hint="JPEG, PNG, or WebP up to 5MB"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onFiles={handleUploadFiles}
              />

              <div className="space-y-2">
                <span className="text-xs font-medium uppercase tracking-wider text-muted">
                  Or Add Curated Photograph / Image URL
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {CURATED_GALLERY_CHOICES.map((preset) => (
                    <Button
                      key={preset.label}
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => addGalleryItem(preset.url, preset.alt)}
                    >
                      + {preset.label}
                    </Button>
                  ))}
                </div>
                <div className="flex gap-2 pt-1">
                  <Input
                    aria-label="External photograph URL"
                    placeholder="https://images.unsplash.com/..."
                    value={customUrl}
                    onChange={(e) => setCustomUrl(e.target.value)}
                    className="flex-1"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => addGalleryItem(customUrl)}
                  >
                    Add
                  </Button>
                </div>
              </div>

              {gallery.length > 0 && (
                <div className="space-y-3 pt-2">
                  {gallery.map((img, idx) => (
                    <div
                      key={`${img.url}-${idx}`}
                      className="flex items-start gap-3 rounded-[var(--radius-control)] border border-line bg-ivory/70 p-2.5"
                    >
                      <img
                        src={img.url}
                        alt={img.alt || 'Gallery thumbnail'}
                        className="h-16 w-24 shrink-0 rounded-[var(--radius-control)] object-cover"
                      />
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          {img.isPrimary ? (
                            <Badge variant="gold">
                              <Star className="h-3 w-3" strokeWidth={1.5} /> Cover Photo
                            </Badge>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => setPrimaryPhoto(idx)}
                            >
                              Set as Cover
                            </Button>
                          )}

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label="Move photo up"
                              disabled={idx === 0}
                              onClick={() => movePhoto(idx, -1)}
                              className="rounded p-1 text-muted hover:bg-sand hover:text-ink disabled:opacity-35"
                            >
                              <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.5} />
                            </button>
                            <button
                              type="button"
                              aria-label="Move photo down"
                              disabled={idx === gallery.length - 1}
                              onClick={() => movePhoto(idx, 1)}
                              className="rounded p-1 text-muted hover:bg-sand hover:text-ink disabled:opacity-35"
                            >
                              <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.5} />
                            </button>
                            <button
                              type="button"
                              aria-label="Remove photo"
                              onClick={() => removePhoto(idx)}
                              className="rounded p-1 text-danger hover:bg-danger/10"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                            </button>
                          </div>
                        </div>
                        <Input
                          aria-label={`Alt text for photo ${idx + 1}`}
                          placeholder="Descriptive caption for accessibility"
                          value={img.alt || ''}
                          onChange={(e) =>
                            setGallery((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, alt: e.target.value } : item
                              )
                            )
                          }
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>

          <div className="flex items-center justify-end gap-3">
            <Link to="/console/rooms?view=types">
              <Button type="button" variant="secondary">
                Cancel
              </Button>
            </Link>
            <Button type="submit" loading={saving} data-testid="save-room-type-btn">
              {isEditing ? 'Save Room Category' : 'Create Room Category'}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
