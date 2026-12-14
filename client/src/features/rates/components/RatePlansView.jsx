import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Tag, Trash2 } from 'lucide-react';
import {
  Badge,
  Button,
  Can,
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
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { formatMoney } from '../../../shared/utils/format.js';
import { pricingApi } from '../api/pricingApi.js';

const PLAN_PRESETS = [
  {
    label: 'Room Only',
    name: 'Room Only',
    code: 'RO',
    planCategory: 'RoomOnly',
    mealPlan: 'RoomOnly',
    refundable: true,
    modifierType: 'Percent',
    modifierValue: '0',
    mealAdult: '0',
    mealChild: '0',
  },
  {
    label: 'Bed & Breakfast',
    name: 'Bed and Breakfast',
    code: 'BB',
    planCategory: 'BedAndBreakfast',
    mealPlan: 'BedAndBreakfast',
    refundable: true,
    modifierType: 'Percent',
    modifierValue: '0',
    mealAdult: '35.00',
    mealChild: '18.00',
  },
  {
    label: 'Half Board',
    name: 'Half Board',
    code: 'HB',
    planCategory: 'HalfBoard',
    mealPlan: 'HalfBoard',
    refundable: true,
    modifierType: 'Percent',
    modifierValue: '0',
    mealAdult: '85.00',
    mealChild: '42.50',
  },
  {
    label: 'Flexible',
    name: 'Flexible Rate',
    code: 'FLEX',
    planCategory: 'Flexible',
    mealPlan: 'RoomOnly',
    refundable: true,
    modifierType: 'Percent',
    modifierValue: '10',
    mealAdult: '0',
    mealChild: '0',
  },
  {
    label: 'Non-Refundable Saver',
    name: 'Non-Refundable Saver',
    code: 'NRS',
    planCategory: 'NonRefundableSaver',
    mealPlan: 'RoomOnly',
    refundable: false,
    modifierType: 'Percent',
    modifierValue: '-15',
    mealAdult: '0',
    mealChild: '0',
  },
];

export function RatePlansView({ branchId, currency = 'USD' }) {
  const queryClient = useQueryClient();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['pricing-rate-plans', branchId || 'default'],
    queryFn: () => pricingApi.listRatePlans({ branchId: branchId || undefined }),
    enabled: Boolean(branchId),
  });

  const plans = data?.items || [];
  const policies = data?.policies || [];
  const cancelPolicies = policies.filter((p) => p.type === 'Cancellation');
  const depositPolicies = policies.filter((p) => p.type === 'Deposit');

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState({
    name: '',
    code: '',
    planCategory: 'RoomOnly',
    mealPlan: 'RoomOnly',
    description: '',
    refundable: true,
    modifierType: 'Percent',
    modifierValue: '0',
    mealSupplementAdultDollars: '0',
    mealSupplementChildDollars: '0',
    policyTemplate: '',
    depositPolicyTemplate: '',
    minNights: '1',
    minAdvanceDays: '0',
    requireCorporateCode: false,
    isDefault: false,
    isActive: true,
  });

  const openCreate = (preset = null) => {
    setEditing(null);
    setForm({
      name: preset?.name || '',
      code: preset?.code || '',
      planCategory: preset?.planCategory || 'RoomOnly',
      mealPlan: preset?.mealPlan || 'RoomOnly',
      description: '',
      refundable: preset ? preset.refundable : true,
      modifierType: preset?.modifierType || 'Percent',
      modifierValue: preset?.modifierValue || '0',
      mealSupplementAdultDollars: preset?.mealAdult || '0',
      mealSupplementChildDollars: preset?.mealChild || '0',
      policyTemplate: cancelPolicies[0]?._id || '',
      depositPolicyTemplate: depositPolicies[0]?._id || '',
      minNights: '1',
      minAdvanceDays: '0',
      requireCorporateCode: false,
      isDefault: false,
      isActive: true,
    });
    setOpen(true);
  };

  const openEdit = (p) => {
    setEditing(p);
    setForm({
      name: p.name,
      code: p.code,
      planCategory: p.planCategory || 'Custom',
      mealPlan: p.mealPlan || 'RoomOnly',
      description: p.description || '',
      refundable: Boolean(p.refundable),
      modifierType: p.modifierType || 'Percent',
      modifierValue:
        p.modifierType === 'FlatMinor'
          ? ((p.modifierValue || 0) / 100).toFixed(2)
          : String(p.modifierValue || 0),
      mealSupplementAdultDollars: ((p.mealSupplementAdultMinor || 0) / 100).toFixed(2),
      mealSupplementChildDollars: ((p.mealSupplementChildMinor || 0) / 100).toFixed(2),
      policyTemplate: p.policyTemplate?._id || p.policyTemplate || '',
      depositPolicyTemplate: p.depositPolicyTemplate?._id || p.depositPolicyTemplate || '',
      minNights: String(p.eligibility?.minNights || 1),
      minAdvanceDays: String(p.eligibility?.minAdvanceDays || 0),
      requireCorporateCode: Boolean(p.eligibility?.requireCorporateCode),
      isDefault: Boolean(p.isDefault),
      isActive: Boolean(p.isActive),
    });
    setOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        branch: branchId,
        name: form.name.trim(),
        code: form.code.trim().toUpperCase(),
        planCategory: form.planCategory,
        mealPlan: form.mealPlan,
        description: form.description.trim(),
        refundable: form.refundable,
        modifierType: form.modifierType,
        modifierValue:
          form.modifierType === 'FlatMinor'
            ? Math.round(Number(form.modifierValue || 0) * 100)
            : Number(form.modifierValue || 0),
        mealSupplementAdultMinor: Math.round(Number(form.mealSupplementAdultDollars || 0) * 100),
        mealSupplementChildMinor: Math.round(Number(form.mealSupplementChildDollars || 0) * 100),
        policyTemplate: form.policyTemplate || null,
        depositPolicyTemplate: form.depositPolicyTemplate || null,
        eligibility: {
          minNights: Number(form.minNights || 1),
          minAdvanceDays: Number(form.minAdvanceDays || 0),
          requireCorporateCode: form.requireCorporateCode,
        },
        isDefault: form.isDefault,
        isActive: form.isActive,
      };
      if (editing) {
        await pricingApi.updateRatePlan(editing._id, payload);
        toast.success('Rate plan updated');
      } else {
        await pricingApi.createRatePlan(payload);
        toast.success('Rate plan created');
      }
      setOpen(false);
      queryClient.invalidateQueries({ queryKey: ['pricing-rate-plans'] });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to save rate plan');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await pricingApi.deleteRatePlan(deleteTarget._id);
      toast.success('Rate plan removed');
      setDeleteTarget(null);
      queryClient.invalidateQueries({ queryKey: ['pricing-rate-plans'] });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to delete rate plan');
    } finally {
      setDeleting(false);
    }
  };

  if (!branchId) {
    return (
      <EmptyState
        icon={Tag}
        title="Select a branch"
        description="Choose a branch to configure rate plans, meal supplements, and policy links."
      />
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Rate Plans"
          subtitle="Room Only, Bed & Breakfast, Half Board, Flexible, and Non-Refundable Saver plans with linked policies."
          action={
            <Can permission="rates.manage">
              <div className="flex flex-wrap items-center gap-2">
                {PLAN_PRESETS.map((preset) => (
                  <Button
                    key={preset.code}
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => openCreate(preset)}
                  >
                    + {preset.label}
                  </Button>
                ))}
                <Button
                  type="button"
                  size="sm"
                  onClick={() => openCreate(null)}
                  data-testid="add-rate-plan-btn"
                >
                  <Plus className="h-4 w-4" strokeWidth={1.5} /> Custom Plan
                </Button>
              </div>
            </Can>
          }
        />

        <CardBody>
          {isLoading ? (
            <Skeleton className="h-36 w-full" />
          ) : isError ? (
            <ErrorState message="Could not load rate plans." onRetry={refetch} />
          ) : plans.length === 0 ? (
            <EmptyState
              icon={Tag}
              title="No rate plans configured"
              description="Use one of the preset buttons above (Room Only, Bed & Breakfast, Half Board, Flexible, Non-Refundable Saver) to get started."
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {plans.map((p) => (
                <div
                  key={p._id}
                  className="flex flex-col justify-between rounded-[var(--radius-card)] border border-line bg-white p-5"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-serif text-lg font-medium text-ink">{p.name}</h4>
                          <Badge variant="gold">{p.code}</Badge>
                          <Badge variant={p.refundable ? 'success' : 'warning'}>
                            {p.refundable ? 'Refundable' : 'Non-Refundable'}
                          </Badge>
                        </div>
                        <p className="mt-0.5 text-xs text-muted">
                          {p.mealPlan} · {p.planCategory}
                        </p>
                      </div>
                      {!p.isActive && <Badge variant="danger">Inactive</Badge>}
                    </div>

                    <div className="grid grid-cols-2 gap-2 rounded-[var(--radius-control)] bg-ivory/70 p-3 text-xs">
                      <div>
                        <span className="text-muted">Rate Modifier:</span>{' '}
                        <span className="tabular-nums font-semibold text-ink">
                          {p.modifierValue > 0 ? '+' : ''}
                          {p.modifierType === 'Percent'
                            ? `${p.modifierValue}%`
                            : formatMoney(p.modifierValue, currency)}
                        </span>
                      </div>
                      <div>
                        <span className="text-muted">Meal / Adult:</span>{' '}
                        <span className="tabular-nums font-semibold text-ink">
                          {formatMoney(p.mealSupplementAdultMinor || 0, currency)}
                        </span>
                      </div>
                      <div>
                        <span className="text-muted">Cancellation:</span>{' '}
                        <span className="font-medium text-ink">
                          {p.policyTemplate?.name || 'Branch Default'}
                        </span>
                      </div>
                      <div>
                        <span className="text-muted">Deposit:</span>{' '}
                        <span className="font-medium text-ink">
                          {p.depositPolicyTemplate?.name || (p.refundable ? 'None' : '100%')}
                        </span>
                      </div>
                    </div>
                  </div>

                  <Can permission="rates.manage">
                    <div className="mt-4 flex justify-end gap-2 border-t border-line pt-3">
                      <Button type="button" size="sm" variant="ghost" onClick={() => openEdit(p)}>
                        Edit
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`Delete ${p.name}`}
                        onClick={() => setDeleteTarget(p)}
                      >
                        <Trash2 className="h-4 w-4 text-danger" strokeWidth={1.5} />
                      </Button>
                    </div>
                  </Can>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? 'Edit Rate Plan' : 'Create Rate Plan'}
        size="lg"
        footer={
          <>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="rate-plan-form" loading={saving}>
              Save Rate Plan
            </Button>
          </>
        }
      >
        <form id="rate-plan-form" onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Plan Name"
              required
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
            />
            <Input
              label="Code"
              required
              value={form.code}
              onChange={(e) => setForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Plan Category"
              value={form.planCategory}
              onChange={(e) => setForm((p) => ({ ...p, planCategory: e.target.value }))}
              options={[
                { value: 'RoomOnly', label: 'Room Only' },
                { value: 'BedAndBreakfast', label: 'Bed and Breakfast' },
                { value: 'HalfBoard', label: 'Half Board' },
                { value: 'Flexible', label: 'Flexible' },
                { value: 'NonRefundableSaver', label: 'Non-Refundable Saver' },
                { value: 'Custom', label: 'Custom' },
              ]}
            />
            <Select
              label="Meal Plan"
              value={form.mealPlan}
              onChange={(e) => setForm((p) => ({ ...p, mealPlan: e.target.value }))}
              options={[
                { value: 'RoomOnly', label: 'Room Only' },
                { value: 'BedAndBreakfast', label: 'Bed & Breakfast' },
                { value: 'HalfBoard', label: 'Half Board' },
                { value: 'FullBoard', label: 'Full Board' },
                { value: 'AllInclusive', label: 'All Inclusive' },
              ]}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <Select
              label="Modifier Type"
              value={form.modifierType}
              onChange={(e) => setForm((p) => ({ ...p, modifierType: e.target.value }))}
              options={[
                { value: 'Percent', label: 'Percent (%)' },
                { value: 'FlatMinor', label: `Flat (${currency})` },
              ]}
            />
            <Input
              label="Modifier Value"
              type="number"
              step="0.01"
              value={form.modifierValue}
              onChange={(e) => setForm((p) => ({ ...p, modifierValue: e.target.value }))}
            />
            <Input
              label={`Adult Meal (${currency}/nt)`}
              type="number"
              step="0.01"
              min="0"
              value={form.mealSupplementAdultDollars}
              onChange={(e) =>
                setForm((p) => ({ ...p, mealSupplementAdultDollars: e.target.value }))
              }
            />
            <Input
              label={`Child Meal (${currency}/nt)`}
              type="number"
              step="0.01"
              min="0"
              value={form.mealSupplementChildDollars}
              onChange={(e) =>
                setForm((p) => ({ ...p, mealSupplementChildDollars: e.target.value }))
              }
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Cancellation Policy Template"
              value={form.policyTemplate}
              onChange={(e) => setForm((p) => ({ ...p, policyTemplate: e.target.value }))}
              options={[
                { value: '', label: 'Branch Default Cancellation Policy' },
                ...cancelPolicies.map((pol) => ({ value: String(pol._id), label: pol.name })),
              ]}
            />
            <Select
              label="Deposit Policy Template"
              value={form.depositPolicyTemplate}
              onChange={(e) => setForm((p) => ({ ...p, depositPolicyTemplate: e.target.value }))}
              options={[
                { value: '', label: 'Branch Default Deposit Policy' },
                ...depositPolicies.map((pol) => ({ value: String(pol._id), label: pol.name })),
              ]}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Minimum Nights"
              type="number"
              min="1"
              value={form.minNights}
              onChange={(e) => setForm((p) => ({ ...p, minNights: e.target.value }))}
            />
            <Input
              label="Minimum Advance Days"
              type="number"
              min="0"
              value={form.minAdvanceDays}
              onChange={(e) => setForm((p) => ({ ...p, minAdvanceDays: e.target.value }))}
            />
          </div>

          <Textarea
            label="Description"
            rows={2}
            value={form.description}
            onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
          />

          <div className="flex flex-wrap gap-6">
            <Switch
              label="Refundable rate plan"
              checked={form.refundable}
              onChange={(v) => setForm((p) => ({ ...p, refundable: v }))}
            />
            <Switch
              label="Requires corporate code"
              checked={form.requireCorporateCode}
              onChange={(v) => setForm((p) => ({ ...p, requireCorporateCode: v }))}
            />
            <Switch
              label="Active"
              checked={form.isActive}
              onChange={(v) => setForm((p) => ({ ...p, isActive: v }))}
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        danger
        title="Delete rate plan"
        description={`Delete "${deleteTarget?.name}"? Existing bookings preserve their price snapshot.`}
        confirmLabel="Delete"
      />
    </div>
  );
}
