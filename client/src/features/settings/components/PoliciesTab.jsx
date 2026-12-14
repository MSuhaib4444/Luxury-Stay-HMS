import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Input,
  Modal,
  Select,
  Switch,
  toast,
} from '../../../shared/components/index.js';
import { settingsApi } from '../api/settingsApi.js';
import { buildPolicyPreviewSentence } from '../utils/policyPreview.js';

export function PoliciesTab({ bundle, targetBranchId, onRefresh }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    type: 'Cancellation',
    freeCancelHours: '48',
    penaltyType: 'FirstNight',
    penaltyValue: '100',
    depositPercent: '25',
    graceHours: '2',
    feeDollars: '75',
    childFreeAge: '12',
    petsAllowed: true,
    petFeeDollars: '50',
  });

  const previewSentence = buildPolicyPreviewSentence({
    type: form.type,
    freeCancelHours: Number(form.freeCancelHours || 0),
    penaltyType: form.penaltyType,
    penaltyValue: Number(form.penaltyValue || 0),
    depositPercent: Number(form.depositPercent || 0),
    graceHours: Number(form.graceHours || 0),
    feeMinor: Math.round(Number(form.feeDollars || 0) * 100),
    childFreeAge: Number(form.childFreeAge || 12),
    petsAllowed: form.petsAllowed,
    petFeeMinor: Math.round(Number(form.petFeeDollars || 0) * 100),
  });

  const handleSave = async (e) => {
    e.preventDefault();
    if (!targetBranchId) {
      toast.error('Select a branch in the top switcher to create a policy template.');
      return;
    }

    setSaving(true);
    try {
      await settingsApi.createPolicy({
        branch: targetBranchId,
        name: form.name,
        type: form.type,
        freeCancelHours: Number(form.freeCancelHours || 0),
        penaltyType: form.penaltyType,
        penaltyValue: Number(form.penaltyValue || 0),
        depositPercent: Number(form.depositPercent || 0),
        graceHours: Number(form.graceHours || 0),
        feeMinor: Math.round(Number(form.feeDollars || 0) * 100),
        childFreeAge: Number(form.childFreeAge || 12),
        petsAllowed: form.petsAllowed,
        petFeeMinor: Math.round(Number(form.petFeeDollars || 0) * 100),
        description: previewSentence,
      });
      toast.success('Policy template saved');
      setOpen(false);
      setForm((prev) => ({ ...prev, name: '' }));
      onRefresh?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to save policy template');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Policy Templates"
        subtitle="Cancellation tiers, deposits, no-show, late checkout, early check-in, and child/pet policies."
        action={
          <Button
            size="sm"
            leftIcon={<Plus className="h-4 w-4" strokeWidth={1.5} />}
            onClick={() => setOpen(true)}
            data-testid="add-policy-btn"
          >
            Add Policy Template
          </Button>
        }
      />
      <CardBody>
        {!bundle?.policies?.length ? (
          <EmptyState
            title="No policy templates yet"
            description="Create reusable cancellation, deposit, and arrival/departure policies for this branch."
          />
        ) : (
          <ul className="divide-y divide-line text-sm">
            {bundle.policies.map((pol) => (
              <li key={pol._id} className="flex items-start justify-between gap-4 py-3.5">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-ink">{pol.name}</span>
                    <Badge variant="gold">{pol.type}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate">
                    {pol.description || buildPolicyPreviewSentence(pol)}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Delete ${pol.name}`}
                  onClick={async () => {
                    await settingsApi.deletePolicy(pol._id);
                    toast.success('Policy template deleted');
                    onRefresh?.();
                  }}
                >
                  <Trash2 className="h-4 w-4 text-danger" strokeWidth={1.5} />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardBody>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="New Policy Template"
        subtitle="Configure rules and review the plain-language guest wording below."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="add-policy-form" loading={saving}>
              Save Policy
            </Button>
          </>
        }
      >
        <form id="add-policy-form" onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Policy Name"
              required
              placeholder="e.g. Flexible 48h"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
            <Select
              label="Policy Type"
              value={form.type}
              onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}
              options={[
                { value: 'Cancellation', label: 'Cancellation' },
                { value: 'Deposit', label: 'Deposit' },
                { value: 'NoShow', label: 'No-Show' },
                { value: 'LateCheckout', label: 'Late Check-out' },
                { value: 'EarlyCheckin', label: 'Early Check-in' },
                { value: 'ChildAndPet', label: 'Child & Pet Rules' },
              ]}
            />
          </div>

          {(form.type === 'Cancellation' || form.type === 'NoShow') && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {form.type === 'Cancellation' && (
                <Input
                  label="Free Cancel (Hours)"
                  type="number"
                  min="0"
                  value={form.freeCancelHours}
                  onChange={(e) => setForm((f) => ({ ...f, freeCancelHours: e.target.value }))}
                />
              )}
              <Select
                label="Penalty Type"
                value={form.penaltyType}
                onChange={(e) => setForm((f) => ({ ...f, penaltyType: e.target.value }))}
                options={[
                  { value: 'FirstNight', label: 'First Night' },
                  { value: 'Percent', label: 'Percent of Stay' },
                  { value: 'FlatMinor', label: 'Flat Fee' },
                ]}
              />
              <Input
                label="Penalty Value"
                type="number"
                min="0"
                value={form.penaltyValue}
                onChange={(e) => setForm((f) => ({ ...f, penaltyValue: e.target.value }))}
              />
            </div>
          )}

          {form.type === 'Deposit' && (
            <Input
              label="Deposit Required (%)"
              type="number"
              min="0"
              max="100"
              value={form.depositPercent}
              onChange={(e) => setForm((f) => ({ ...f, depositPercent: e.target.value }))}
            />
          )}

          {(form.type === 'LateCheckout' || form.type === 'EarlyCheckin') && (
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Window / Grace Hours"
                type="number"
                min="0"
                value={form.graceHours}
                onChange={(e) => setForm((f) => ({ ...f, graceHours: e.target.value }))}
              />
              <Input
                label="Fee (Major Units)"
                type="number"
                min="0"
                step="0.01"
                value={form.feeDollars}
                onChange={(e) => setForm((f) => ({ ...f, feeDollars: e.target.value }))}
              />
            </div>
          )}

          {form.type === 'ChildAndPet' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Complimentary Child Max Age"
                  type="number"
                  min="0"
                  max="18"
                  value={form.childFreeAge}
                  onChange={(e) => setForm((f) => ({ ...f, childFreeAge: e.target.value }))}
                />
                <Input
                  label="Pet Stay Fee (Major)"
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.petFeeDollars}
                  onChange={(e) => setForm((f) => ({ ...f, petFeeDollars: e.target.value }))}
                />
              </div>
              <Switch
                label="Pets Allowed"
                checked={form.petsAllowed}
                onChange={(v) => setForm((f) => ({ ...f, petsAllowed: v }))}
              />
            </div>
          )}

          <div
            data-testid="policy-preview"
            className="rounded-[var(--radius-control)] border border-gold/40 bg-ivory p-3.5 text-xs text-ink"
          >
            <p className="mb-1 font-semibold uppercase tracking-wider text-gold">
              Plain-Language Preview
            </p>
            <p className="leading-relaxed">{previewSentence}</p>
          </div>
        </form>
      </Modal>
    </Card>
  );
}
