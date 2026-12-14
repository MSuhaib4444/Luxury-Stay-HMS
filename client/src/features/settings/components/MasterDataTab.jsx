import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Select,
  Skeleton,
  Switch,
  toast,
} from '../../../shared/components/index.js';
import { cn } from '../../../shared/utils/cn.js';
import { settingsApi } from '../api/settingsApi.js';

const MASTER_CATEGORIES = [
  {
    id: 'amenities',
    label: 'Amenities',
    description: 'Room, bath, wellness, dining, and technology features',
  },
  {
    id: 'id_types',
    label: 'ID Types',
    description: 'Government IDs accepted during registration and check-in',
  },
  {
    id: 'nationalities',
    label: 'Nationalities',
    description: 'Guest nationality choices for arrival cards and reporting',
  },
  {
    id: 'departments',
    label: 'Departments',
    description: 'Operational hotel departments and cost centres',
  },
  {
    id: 'payment_methods',
    label: 'Payment Methods',
    description: 'Accepted tender types for folios, deposits, and refunds',
  },
  {
    id: 'service_categories',
    label: 'Service Categories',
    description: 'Room service, spa, transport, and concierge groupings',
  },
];

const INITIAL_FORM = {
  name: '',
  code: '',
  icon: 'Sparkles',
  amenityCategory: 'Room',
  sortOrder: '0',
  isActive: true,
  scope: 'global',
};

export function MasterDataTab({ targetBranchId, isSuperAdmin }) {
  const queryClient = useQueryClient();
  const [activeCategory, setActiveCategory] = useState('amenities');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [deletingItem, setDeletingItem] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [form, setForm] = useState(INITIAL_FORM);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['master-data', targetBranchId || 'all'],
    queryFn: () => settingsApi.listMasterData(),
  });

  const currentMeta =
    MASTER_CATEGORIES.find((c) => c.id === activeCategory) || MASTER_CATEGORIES[0];
  const items = data?.[activeCategory] || [];

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['master-data'] });
  };

  const openCreateModal = () => {
    setEditingItem(null);
    setForm({
      ...INITIAL_FORM,
      sortOrder: String(items.length + 1),
      scope: isSuperAdmin && !targetBranchId ? 'global' : targetBranchId ? 'branch' : 'global',
    });
    setModalOpen(true);
  };

  const openEditModal = (item) => {
    setEditingItem(item);
    setForm({
      name: item.name || '',
      code: item.code || item.slug || '',
      icon: item.icon || 'Sparkles',
      amenityCategory: item.category || 'Room',
      sortOrder: String(item.sortOrder ?? 0),
      isActive: item.isActive ?? true,
      scope: item.branch ? 'branch' : 'global',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        sortOrder: Number(form.sortOrder || 0),
        isActive: form.isActive,
      };

      if (activeCategory === 'amenities') {
        payload.icon = form.icon.trim() || 'Sparkles';
        payload.amenityCategory = form.amenityCategory;
      } else if (form.code.trim()) {
        payload.code = form.code.trim().toUpperCase();
      }

      if (editingItem) {
        await settingsApi.updateMasterItem(activeCategory, editingItem._id, payload);
        toast.success(`${currentMeta.label.slice(0, -1)} updated`);
      } else {
        payload.branch =
          isSuperAdmin && form.scope === 'global' ? null : targetBranchId || undefined;
        await settingsApi.createMasterItem(activeCategory, payload);
        toast.success('Master data item added');
      }
      setModalOpen(false);
      setEditingItem(null);
      invalidate();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to save item');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (item, nextActive) => {
    try {
      await settingsApi.updateMasterItem(activeCategory, item._id, { isActive: nextActive });
      toast.success(`${item.name} ${nextActive ? 'enabled' : 'disabled'}`);
      invalidate();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to update status');
    }
  };

  const handleDelete = async () => {
    if (!deletingItem) return;
    setDeleting(true);
    try {
      await settingsApi.deleteMasterItem(activeCategory, deletingItem._id);
      toast.success(`Removed "${deletingItem.name}"`);
      setDeletingItem(null);
      invalidate();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to delete item');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="space-y-2 lg:col-span-4">
        <Card>
          <CardHeader title="Master Catalogues" subtitle="Select a list to manage" />
          <CardBody className="space-y-1.5 p-3">
            {MASTER_CATEGORIES.map((cat) => {
              const active = cat.id === activeCategory;
              const count = data?.[cat.id]?.length ?? 0;
              return (
                <button
                  key={cat.id}
                  type="button"
                  data-testid={`master-cat-${cat.id}`}
                  onClick={() => setActiveCategory(cat.id)}
                  className={cn(
                    'flex w-full items-center justify-between rounded-[var(--radius-control)] border px-3.5 py-2.5 text-left transition-colors',
                    active
                      ? 'border-gold bg-sand/70 text-ink'
                      : 'border-transparent text-slate hover:bg-ivory hover:text-ink'
                  )}
                >
                  <div>
                    <p className="text-sm font-medium text-ink">{cat.label}</p>
                    <p className="text-xs text-muted">{cat.description}</p>
                  </div>
                  <Badge variant={active ? 'gold' : 'neutral'}>{count}</Badge>
                </button>
              );
            })}
          </CardBody>
        </Card>
      </div>

      <div className="lg:col-span-8">
        <Card>
          <CardHeader
            title={currentMeta.label}
            subtitle={currentMeta.description}
            action={
              <Button size="sm" data-testid="master-add-btn" onClick={openCreateModal}>
                <Plus className="h-4 w-4" strokeWidth={1.5} /> Add Item
              </Button>
            }
          />
          <CardBody>
            {isLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : isError ? (
              <ErrorState
                title="Could not load master data"
                message="Please retry loading reference catalogues."
                onRetry={refetch}
              />
            ) : items.length === 0 ? (
              <EmptyState
                title={`No ${currentMeta.label.toLowerCase()} yet`}
                description="Add your first catalogue entry to make it selectable across the property."
                action={
                  <Button size="sm" onClick={openCreateModal}>
                    <Plus className="h-4 w-4" strokeWidth={1.5} /> Add Item
                  </Button>
                }
              />
            ) : (
              <div className="divide-y divide-line">
                {items.map((item) => {
                  const canMutate = Boolean(item.branch) || isSuperAdmin;
                  return (
                    <div
                      key={item._id}
                      data-testid="master-item-row"
                      className="flex flex-wrap items-center justify-between gap-3 py-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-ink">{item.name}</span>
                          <Badge variant="neutral">{item.code || item.slug}</Badge>
                          {activeCategory === 'amenities' && item.category && (
                            <Badge variant="info">{item.category}</Badge>
                          )}
                          <Badge variant={item.branch ? 'gold' : 'neutral'}>
                            {item.branch ? 'Branch' : 'Global'}
                          </Badge>
                        </div>
                        <p className="mt-0.5 text-xs text-muted">
                          Display order: <span className="tabular-nums">{item.sortOrder ?? 0}</span>
                          {activeCategory === 'amenities' && item.icon
                            ? ` • Icon: ${item.icon}`
                            : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-3">
                        <Switch
                          checked={item.isActive !== false}
                          disabled={!canMutate}
                          aria-label={`Toggle ${item.name}`}
                          onChange={(checked) => handleToggleActive(item, checked)}
                        />
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={!canMutate}
                          aria-label={`Edit ${item.name}`}
                          onClick={() => openEditModal(item)}
                        >
                          <Pencil className="h-4 w-4" strokeWidth={1.5} />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={!canMutate}
                          aria-label={`Delete ${item.name}`}
                          onClick={() => setDeletingItem(item)}
                        >
                          <Trash2 className="h-4 w-4 text-danger" strokeWidth={1.5} />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingItem
            ? `Edit ${currentMeta.label.slice(0, -1)}`
            : `Add ${currentMeta.label.slice(0, -1)}`
        }
        subtitle="Configure display name, ordering, and availability."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Input
            label="Name"
            required
            placeholder="e.g., Butler Service"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          />

          {activeCategory === 'amenities' ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Select
                label="Amenity Group"
                value={form.amenityCategory}
                onChange={(e) => setForm((f) => ({ ...f, amenityCategory: e.target.value }))}
                options={[
                  { value: 'Room', label: 'Room' },
                  { value: 'Bath', label: 'Bath' },
                  { value: 'Wellness', label: 'Wellness' },
                  { value: 'Tech', label: 'Tech' },
                  { value: 'Dining', label: 'Dining' },
                ]}
              />
              <Input
                label="Lucide Icon Name"
                placeholder="Sparkles"
                value={form.icon}
                onChange={(e) => setForm((f) => ({ ...f, icon: e.target.value }))}
              />
            </div>
          ) : (
            <Input
              label="Code"
              placeholder="Auto-generated if left blank"
              value={form.code}
              onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
            />
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Sort Order"
              type="number"
              min="0"
              value={form.sortOrder}
              onChange={(e) => setForm((f) => ({ ...f, sortOrder: e.target.value }))}
            />
            {!editingItem && isSuperAdmin && targetBranchId && (
              <Select
                label="Scope"
                value={form.scope}
                onChange={(e) => setForm((f) => ({ ...f, scope: e.target.value }))}
                options={[
                  { value: 'global', label: 'Global (All Branches)' },
                  { value: 'branch', label: 'Selected Branch Only' },
                ]}
              />
            )}
          </div>

          <Switch
            label="Active and selectable"
            checked={form.isActive}
            onChange={(val) => setForm((f) => ({ ...f, isActive: val }))}
          />

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving} data-testid="master-save-btn">
              {editingItem ? 'Save Changes' : 'Create Item'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingItem)}
        onClose={() => setDeletingItem(null)}
        onConfirm={handleDelete}
        title="Delete master data item"
        description={
          deletingItem
            ? `Remove "${deletingItem.name}" from ${currentMeta.label}? Existing historical records retain their saved value.`
            : ''
        }
        confirmLabel="Delete"
        loading={deleting}
      />
    </div>
  );
}
