import { useState } from 'react';
import { ArrowDown, ArrowUp, Clock, GripVertical, Pencil, Plus } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  Checkbox,
  EmptyState,
  Input,
  Modal,
  Select,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { servicesApi } from '../api/servicesApi.js';

const CATEGORIES = [
  'RoomService',
  'InRoomDining',
  'Laundry',
  'Spa',
  'Transport',
  'Amenities',
  'TableReservation',
  'Concierge',
];

export function CatalogueManagerTab({ catalog = [], branchId, canManage = false, onRefresh }) {
  const [dragId, setDragId] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [form, setForm] = useState({
    name: '',
    category: 'InRoomDining',
    department: 'Kitchen',
    description: '',
    priceDollars: '25.00',
    taxTreatment: 'Taxable',
    prepMinutes: 25,
    dietaryText: '',
    alwaysAvailable: true,
    startTime: '06:00',
    endTime: '23:00',
    isAvailable: true,
    imageUrl: '',
    file: null,
  });
  const [saving, setSaving] = useState(false);

  const openCreate = () => {
    setEditingItem(null);
    setForm({
      name: '',
      category: 'InRoomDining',
      department: 'Kitchen',
      description: '',
      priceDollars: '25.00',
      taxTreatment: 'Taxable',
      prepMinutes: 25,
      dietaryText: '',
      alwaysAvailable: true,
      startTime: '06:00',
      endTime: '23:00',
      isAvailable: true,
      imageUrl: '',
      file: null,
    });
    setModalOpen(true);
  };

  const openEdit = (item) => {
    setEditingItem(item);
    setForm({
      name: item.name,
      category: item.category,
      department: item.department || 'FrontDesk',
      description: item.description || '',
      priceDollars: (Number(item.priceMinor || 0) / 100).toFixed(2),
      taxTreatment: item.taxTreatment || 'Taxable',
      prepMinutes: item.prepMinutes ?? 25,
      dietaryText: (item.dietaryTags || []).join(', '),
      alwaysAvailable: item.availability?.alwaysAvailable !== false,
      startTime: item.availability?.startTime || '06:00',
      endTime: item.availability?.endTime || '23:00',
      isAvailable: item.isAvailable !== false,
      imageUrl: item.imageUrl || '',
      file: null,
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        branchId,
        name: form.name,
        category: form.category,
        department: form.department,
        description: form.description,
        priceMinor: Math.max(0, Math.round(Number(form.priceDollars || 0) * 100)),
        taxTreatment: form.taxTreatment,
        prepMinutes: Number(form.prepMinutes || 0),
        dietaryTags: form.dietaryText
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        availability: {
          alwaysAvailable: form.alwaysAvailable,
          startTime: form.startTime,
          endTime: form.endTime,
        },
        isAvailable: form.isAvailable,
        imageUrl: form.imageUrl,
        ...(form.file ? { file: form.file } : {}),
      };

      if (editingItem) {
        await servicesApi.updateCatalogItem(editingItem._id, payload);
        toast.success(`Updated "${form.name}"`);
      } else {
        await servicesApi.createCatalogItem(payload);
        toast.success(`Added "${form.name}" to catalogue`);
      }
      setModalOpen(false);
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to save catalog item');
    } finally {
      setSaving(false);
    }
  };

  const handleReorder = async (sourceId, targetIdx) => {
    const srcIdx = catalog.findIndex((c) => c._id === sourceId);
    if (srcIdx < 0 || targetIdx < 0 || targetIdx >= catalog.length || srcIdx === targetIdx) return;
    const next = [...catalog];
    const [moved] = next.splice(srcIdx, 1);
    next.splice(targetIdx, 0, moved);
    try {
      await servicesApi.reorderCatalog({
        branchId,
        orderedIds: next.map((c) => c._id),
      });
      await onRefresh?.();
    } catch {
      toast.error('Failed to reorder catalogue');
    }
  };

  return (
    <div className="space-y-4" data-testid="catalogue-manager-tab">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate">
          Drag rows to curate menu presentation order, set dining/spa operating hours, dietary
          badges, and tax rules.
        </p>
        {canManage && (
          <Button type="button" size="sm" onClick={openCreate} data-testid="cat-add-item-btn">
            <Plus className="h-4 w-4" /> Add Service Item
          </Button>
        )}
      </div>

      {catalog.length === 0 ? (
        <EmptyState
          icon={Plus}
          title="No items in service catalogue"
          description="Add room service dishes, spa rituals, laundry pressing, or airport transfers."
        />
      ) : (
        <div className="space-y-2.5">
          {catalog.map((item, idx) => (
            <Card
              key={item._id}
              draggable={canManage}
              onDragStart={() => setDragId(item._id)}
              onDragOver={(e) => {
                if (canManage && dragId) e.preventDefault();
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (canManage && dragId) {
                  handleReorder(dragId, idx);
                  setDragId(null);
                }
              }}
              data-testid={`cat-row-${item.name}`}
              className="border-line bg-white"
            >
              <CardBody className="flex flex-wrap items-center justify-between gap-3 p-3.5">
                <div className="flex items-center gap-3 min-w-0">
                  {canManage && (
                    <GripVertical className="h-4 w-4 text-muted shrink-0 cursor-grab" />
                  )}
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-medium text-ink">{item.name}</h4>
                      <Badge variant="gold">{item.category}</Badge>
                      <Badge variant="neutral">{item.department}</Badge>
                      {!item.isAvailable && <Badge variant="danger">Inactive</Badge>}
                    </div>
                    <p className="mt-0.5 text-xs text-slate">
                      ${(Number(item.priceMinor || 0) / 100).toFixed(2)} • {item.taxTreatment} •{' '}
                      <Clock className="inline h-3 w-3" />{' '}
                      {item.availability?.alwaysAvailable !== false
                        ? '24/7'
                        : `${item.availability?.startTime}–${item.availability?.endTime}`}
                    </p>
                  </div>
                </div>

                {canManage && (
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={idx === 0}
                      onClick={() => handleReorder(item._id, idx - 1)}
                      aria-label={`Move ${item.name} up`}
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={idx === catalog.length - 1}
                      onClick={() => handleReorder(item._id, idx + 1)}
                      aria-label={`Move ${item.name} down`}
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => openEdit(item)}
                    >
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </Button>
                  </div>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingItem ? `Edit ${editingItem.name}` : 'Add Service Catalogue Item'}
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Input
            label="Item Title"
            required
            placeholder="e.g. Truffle Brioche Breakfast"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            data-testid="cat-name-input"
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Select
              label="Category"
              value={form.category}
              onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              options={CATEGORIES.map((c) => ({ value: c, label: c }))}
              data-testid="cat-category-select"
            />
            <Select
              label="Department Queue"
              value={form.department}
              onChange={(e) => setForm((f) => ({ ...f, department: e.target.value }))}
              options={['Kitchen', 'Laundry', 'Spa', 'Transport', 'FrontDesk'].map((d) => ({
                value: d,
                label: d,
              }))}
            />
            <Input
              label="Price ($)"
              type="number"
              step="0.01"
              min="0"
              value={form.priceDollars}
              onChange={(e) => setForm((f) => ({ ...f, priceDollars: e.target.value }))}
              data-testid="cat-price-input"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Tax Treatment"
              value={form.taxTreatment}
              onChange={(e) => setForm((f) => ({ ...f, taxTreatment: e.target.value }))}
              options={[
                { value: 'Taxable', label: 'Taxable (apply branch taxes)' },
                { value: 'TaxExempt', label: 'Tax Exempt' },
                { value: 'TaxInclusive', label: 'Tax Inclusive' },
              ]}
            />
            <Input
              label="Dietary Tags (comma separated)"
              placeholder="Vegetarian, GlutenFree"
              value={form.dietaryText}
              onChange={(e) => setForm((f) => ({ ...f, dietaryText: e.target.value }))}
            />
          </div>

          <div className="space-y-2 rounded-[var(--radius-input)] border border-line bg-ivory p-3">
            <Checkbox
              label="Available 24/7"
              checked={form.alwaysAvailable}
              onChange={(e) => setForm((f) => ({ ...f, alwaysAvailable: e.target.checked }))}
            />
            {!form.alwaysAvailable && (
              <div className="grid grid-cols-2 gap-3 pt-2">
                <Input
                  label="Start Time"
                  type="time"
                  value={form.startTime}
                  onChange={(e) => setForm((f) => ({ ...f, startTime: e.target.value }))}
                />
                <Input
                  label="End Time"
                  type="time"
                  value={form.endTime}
                  onChange={(e) => setForm((f) => ({ ...f, endTime: e.target.value }))}
                />
              </div>
            )}
          </div>

          <Textarea
            label="Guest-Facing Description"
            rows={2}
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
          />

          <Checkbox
            label="Active and orderable on guest menus"
            checked={form.isAvailable}
            onChange={(e) => setForm((f) => ({ ...f, isAvailable: e.target.checked }))}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving} data-testid="cat-submit-btn">
              Save Service Item
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
