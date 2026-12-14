import { useState } from 'react';
import { Archive, Check, Minus, Package, Plus, Search } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  Input,
  Modal,
  Select,
  StatusPill,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { housekeepingApi } from '../api/housekeepingApi.js';

export function SuppliesPanel({ supplies = [], branchId, canManage = false, onRefresh }) {
  const [openAdd, setOpenAdd] = useState(false);
  const [form, setForm] = useState({
    name: '',
    category: 'Linen',
    unit: 'sets',
    stockQty: 25,
    reorderLevel: 10,
  });
  const [saving, setSaving] = useState(false);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await housekeepingApi.upsertSupply({ ...form, branchId });
      toast.success('Supply item saved');
      setOpenAdd(false);
      setForm({ name: '', category: 'Linen', unit: 'sets', stockQty: 25, reorderLevel: 10 });
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to save supply');
    } finally {
      setSaving(false);
    }
  };

  const handleAdjust = async (item, delta) => {
    try {
      await housekeepingApi.adjustSupply(item._id, {
        delta,
        reason: delta > 0 ? 'Manual restock' : 'Manual usage adjustment',
      });
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Stock adjustment failed');
    }
  };

  return (
    <div className="space-y-4" data-testid="hk-supplies-panel">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-slate">
          Monitor linen, guest amenities, and cleaning inventory. Tasks deduct configured
          consumables automatically upon completion.
        </p>
        {canManage && (
          <Button
            type="button"
            size="sm"
            onClick={() => setOpenAdd(true)}
            data-testid="hk-add-supply-btn"
          >
            <Plus className="h-4 w-4" /> Add Supply
          </Button>
        )}
      </div>

      {supplies.length === 0 ? (
        <EmptyState
          icon={Package}
          title="No supply inventory items configured"
          description="Add linen and guest amenity stock levels to track usage and low-stock alerts."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {supplies.map((item) => (
            <Card key={item._id}>
              <CardBody className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="font-medium text-ink">{item.name}</h4>
                    <p className="text-xs text-slate">
                      {item.category} • Reorder at {item.reorderLevel} {item.unit}
                    </p>
                  </div>
                  <Badge variant={item.isLowStock ? 'danger' : 'success'}>
                    {item.isLowStock ? 'Low Stock' : 'In Stock'}
                  </Badge>
                </div>

                <div className="flex items-center justify-between rounded-[var(--radius-input)] border border-line bg-ivory px-3 py-2">
                  <span className="tabular-nums font-serif text-2xl font-semibold text-ink">
                    {item.stockQty}{' '}
                    <span className="font-sans text-xs font-normal text-slate">{item.unit}</span>
                  </span>
                  {canManage && (
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={item.stockQty <= 0}
                        onClick={() => handleAdjust(item, -1)}
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </Button>
                      <Button type="button" size="sm" onClick={() => handleAdjust(item, 10)}>
                        +10
                      </Button>
                    </div>
                  )}
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      <Modal open={openAdd} onClose={() => setOpenAdd(false)} title="Add Supply Item">
        <form onSubmit={handleSave} className="space-y-4">
          <Input
            label="Item Name"
            required
            placeholder="e.g. Egyptian Cotton King Sheet Set"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Category"
              value={form.category}
              onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              options={['Linen', 'Amenities', 'Cleaning'].map((c) => ({ value: c, label: c }))}
            />
            <Input
              label="Unit"
              value={form.unit}
              onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Current Stock"
              type="number"
              min="0"
              value={form.stockQty}
              onChange={(e) => setForm((f) => ({ ...f, stockQty: Number(e.target.value) }))}
            />
            <Input
              label="Low-Stock Reorder Level"
              type="number"
              min="0"
              value={form.reorderLevel}
              onChange={(e) => setForm((f) => ({ ...f, reorderLevel: Number(e.target.value) }))}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setOpenAdd(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Save Supply Item
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function LostFoundPanel({ items = [], rooms = [], branchId, canManage = false, onRefresh }) {
  const [logOpen, setLogOpen] = useState(false);
  const [claimItem, setClaimItem] = useState(null);
  const [logForm, setLogForm] = useState({
    roomId: '',
    location: '',
    itemName: '',
    description: '',
    category: 'Personal',
    files: [],
  });
  const [claimForm, setClaimForm] = useState({
    claimedByName: '',
    contact: '',
    idReference: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);

  const handleLog = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await housekeepingApi.createLostFound({ ...logForm, branchId });
      toast.success('Lost & Found item logged');
      setLogOpen(false);
      setLogForm({
        roomId: '',
        location: '',
        itemName: '',
        description: '',
        category: 'Personal',
        files: [],
      });
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to log item');
    } finally {
      setSaving(false);
    }
  };

  const handleClaim = async (e) => {
    e.preventDefault();
    if (!claimItem) return;
    setSaving(true);
    try {
      await housekeepingApi.updateLostFoundStatus(claimItem._id, {
        status: 'Claimed',
        ...claimForm,
      });
      toast.success(`${claimItem.itemNumber} marked Claimed`);
      setClaimItem(null);
      setClaimForm({ claimedByName: '', contact: '', idReference: '', notes: '' });
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to record claim');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4" data-testid="hk-lost-found-panel">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-slate">
          Track found guest belongings by room, finder, status, and signed claim handoff.
        </p>
        <Button
          type="button"
          size="sm"
          onClick={() => setLogOpen(true)}
          data-testid="hk-lf-log-btn"
        >
          <Plus className="h-4 w-4" /> Log Found Item
        </Button>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No lost and found entries recorded"
          description="Housekeepers and supervisors can log any left-behind guest belongings here."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {items.map((item) => (
            <Card key={item._id} data-testid={`hk-lf-card-${item.itemNumber}`}>
              <CardBody className="space-y-2.5 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-gold">
                      {item.itemNumber}
                    </p>
                    <h4 className="font-medium text-ink">{item.itemName}</h4>
                    <p className="text-xs text-slate">
                      {item.room?.roomNumber
                        ? `Room ${item.room.roomNumber}`
                        : item.location || 'Common area'}{' '}
                      • Found by{' '}
                      {item.foundBy
                        ? `${item.foundBy.firstName} ${item.foundBy.lastName}`
                        : 'Staff'}
                    </p>
                  </div>
                  <StatusPill status={item.status} />
                </div>

                {item.description && <p className="text-sm text-slate">{item.description}</p>}

                {item.status === 'Claimed' && item.claimDetails?.claimedByName && (
                  <p className="rounded bg-success/10 px-2.5 py-1.5 text-xs text-ink">
                    Claimed by <strong>{item.claimDetails.claimedByName}</strong> (
                    {item.claimDetails.contact || 'Verified'})
                  </p>
                )}

                {canManage && item.status === 'Logged' && (
                  <div className="flex justify-end gap-2 border-t border-line pt-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={async () => {
                        await housekeepingApi.updateLostFoundStatus(item._id, {
                          status: 'Disposed',
                        });
                        toast.info(`${item.itemNumber} marked Disposed`);
                        await onRefresh?.();
                      }}
                    >
                      <Archive className="h-3.5 w-3.5" /> Dispose
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setClaimItem(item)}
                      data-testid={`hk-lf-claim-${item.itemNumber}`}
                    >
                      <Check className="h-3.5 w-3.5" /> Record Claim
                    </Button>
                  </div>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      <Modal open={logOpen} onClose={() => setLogOpen(false)} title="Log Found Item">
        <form onSubmit={handleLog} className="space-y-4">
          <Input
            label="Item Name"
            required
            placeholder="e.g. Silver Watch, Passport Sleeve"
            value={logForm.itemName}
            onChange={(e) => setLogForm((f) => ({ ...f, itemName: e.target.value }))}
            data-testid="hk-lf-name"
          />
          <Select
            label="Room (optional)"
            placeholder="Select room or leave blank for public area"
            value={logForm.roomId}
            onChange={(e) => setLogForm((f) => ({ ...f, roomId: e.target.value }))}
            options={rooms.map((r) => ({
              value: r._id,
              label: `Room ${r.roomNumber}`,
            }))}
          />
          <Input
            label="Exact Spot / Location"
            placeholder="e.g. Bedside drawer or Spa locker 4"
            value={logForm.location}
            onChange={(e) => setLogForm((f) => ({ ...f, location: e.target.value }))}
          />
          <Textarea
            label="Description"
            rows={2}
            value={logForm.description}
            onChange={(e) => setLogForm((f) => ({ ...f, description: e.target.value }))}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setLogOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving} data-testid="hk-lf-submit">
              Save Record
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(claimItem)}
        onClose={() => setClaimItem(null)}
        title={`Record Claim — ${claimItem?.itemNumber || ''}`}
      >
        <form onSubmit={handleClaim} className="space-y-4">
          <Input
            label="Claimed By (Guest Full Name)"
            required
            value={claimForm.claimedByName}
            onChange={(e) => setClaimForm((f) => ({ ...f, claimedByName: e.target.value }))}
            data-testid="hk-claim-name"
          />
          <Input
            label="Guest Phone or Email"
            value={claimForm.contact}
            onChange={(e) => setClaimForm((f) => ({ ...f, contact: e.target.value }))}
          />
          <Input
            label="ID / Signature Reference"
            value={claimForm.idReference}
            onChange={(e) => setClaimForm((f) => ({ ...f, idReference: e.target.value }))}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setClaimItem(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving} data-testid="hk-claim-submit">
              Mark Claimed
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
