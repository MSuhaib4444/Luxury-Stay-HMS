import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Plus, TicketPercent, Trash2, XCircle } from 'lucide-react';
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
  toast,
} from '../../../shared/components/index.js';
import { formatDate, formatMoney } from '../../../shared/utils/format.js';
import { pricingApi } from '../api/pricingApi.js';

export function PromosView({ branchId, roomTypes = [], ratePlans = [], currency = 'USD' }) {
  const queryClient = useQueryClient();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['pricing-promos', branchId || 'default'],
    queryFn: () => pricingApi.listPromos({ branchId: branchId || undefined }),
    enabled: Boolean(branchId),
  });

  const promos = data?.items || [];

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState({
    code: '',
    description: '',
    discountType: 'Percent',
    discountValue: '15',
    maxDiscountDollars: '',
    maxUses: '',
    perGuestLimit: '1',
    minNights: '1',
    minSpendDollars: '0',
    isStackable: false,
    validFrom: new Date().toISOString().slice(0, 10),
    validTo: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10),
    isActive: true,
  });

  const [previewForm, setPreviewForm] = useState({
    code: '',
    roomTypeId: '',
    ratePlanId: '',
    nights: '2',
    subtotalDollars: '500.00',
    hasCorporateRate: false,
  });
  const [previewResult, setPreviewResult] = useState(null);
  const [checkingPreview, setCheckingPreview] = useState(false);

  const openCreate = () => {
    setEditing(null);
    setForm({
      code: '',
      description: '',
      discountType: 'Percent',
      discountValue: '15',
      maxDiscountDollars: '',
      maxUses: '100',
      perGuestLimit: '1',
      minNights: '1',
      minSpendDollars: '0',
      isStackable: false,
      validFrom: new Date().toISOString().slice(0, 10),
      validTo: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10),
      isActive: true,
    });
    setOpen(true);
  };

  const openEdit = (p) => {
    setEditing(p);
    setForm({
      code: p.code,
      description: p.description || '',
      discountType: p.discountType,
      discountValue:
        p.discountType === 'FlatMinor'
          ? ((p.discountValue || 0) / 100).toFixed(2)
          : String(p.discountValue),
      maxDiscountDollars:
        p.maxDiscountMinor !== null && p.maxDiscountMinor !== undefined
          ? (p.maxDiscountMinor / 100).toFixed(2)
          : '',
      maxUses: p.maxUses !== null && p.maxUses !== undefined ? String(p.maxUses) : '',
      perGuestLimit: String(p.perGuestLimit || 1),
      minNights: String(p.minNights || 1),
      minSpendDollars: ((p.minSpendMinor || 0) / 100).toFixed(2),
      isStackable: Boolean(p.isStackable),
      validFrom: String(p.validFrom).slice(0, 10),
      validTo: String(p.validTo).slice(0, 10),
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
        code: form.code.trim().toUpperCase(),
        description: form.description.trim(),
        discountType: form.discountType,
        discountValue:
          form.discountType === 'FlatMinor'
            ? Math.round(Number(form.discountValue || 0) * 100)
            : Number(form.discountValue || 0),
        maxDiscountMinor: form.maxDiscountDollars
          ? Math.round(Number(form.maxDiscountDollars) * 100)
          : null,
        maxUses: form.maxUses ? Number(form.maxUses) : null,
        perGuestLimit: Number(form.perGuestLimit || 1),
        minNights: Number(form.minNights || 1),
        minSpendMinor: Math.round(Number(form.minSpendDollars || 0) * 100),
        isStackable: form.isStackable,
        validFrom: `${form.validFrom}T00:00:00.000Z`,
        validTo: `${form.validTo}T23:59:59.999Z`,
        isActive: form.isActive,
      };
      if (editing) {
        await pricingApi.updatePromo(editing._id, payload);
        toast.success('Promo code updated');
      } else {
        await pricingApi.createPromo(payload);
        toast.success('Promo code created');
      }
      setOpen(false);
      queryClient.invalidateQueries({ queryKey: ['pricing-promos'] });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to save promo code');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await pricingApi.deletePromo(deleteTarget._id);
      toast.success('Promo code deleted');
      setDeleteTarget(null);
      queryClient.invalidateQueries({ queryKey: ['pricing-promos'] });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to delete promo code');
    } finally {
      setDeleting(false);
    }
  };

  const handlePreviewValidate = async (e) => {
    e.preventDefault();
    if (!previewForm.code.trim()) return;
    setCheckingPreview(true);
    try {
      const res = await pricingApi.validatePromo({
        branchId,
        code: previewForm.code.trim().toUpperCase(),
        roomTypeId: previewForm.roomTypeId || null,
        ratePlanId: previewForm.ratePlanId || null,
        nights: Number(previewForm.nights || 1),
        subtotalMinor: Math.round(Number(previewForm.subtotalDollars || 0) * 100),
        hasCorporateRate: previewForm.hasCorporateRate,
      });
      setPreviewResult(res);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Validation check failed');
    } finally {
      setCheckingPreview(false);
    }
  };

  if (!branchId) {
    return (
      <EmptyState
        icon={TicketPercent}
        title="Select a branch"
        description="Choose a branch to view and manage promotional codes."
      />
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="Promo Validity Preview"
          subtitle="Test any promo code against stay conditions to verify discounts or rejection reasons."
        />
        <CardBody>
          <form onSubmit={handlePreviewValidate} className="grid gap-3 md:grid-cols-6">
            <Input
              label="Promo Code"
              placeholder="e.g. WINTER20"
              value={previewForm.code}
              onChange={(e) =>
                setPreviewForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))
              }
              data-testid="promo-preview-code"
            />
            <Select
              label="Room Category"
              value={previewForm.roomTypeId}
              onChange={(e) => setPreviewForm((p) => ({ ...p, roomTypeId: e.target.value }))}
              options={[
                { value: '', label: 'Any Category' },
                ...roomTypes.map((r) => ({ value: String(r._id), label: r.name })),
              ]}
            />
            <Select
              label="Rate Plan"
              value={previewForm.ratePlanId}
              onChange={(e) => setPreviewForm((p) => ({ ...p, ratePlanId: e.target.value }))}
              options={[
                { value: '', label: 'Any Plan' },
                ...ratePlans.map((rp) => ({ value: String(rp._id), label: rp.name })),
              ]}
            />
            <Input
              label="Nights"
              type="number"
              min="1"
              value={previewForm.nights}
              onChange={(e) => setPreviewForm((p) => ({ ...p, nights: e.target.value }))}
            />
            <Input
              label={`Subtotal (${currency})`}
              type="number"
              step="0.01"
              min="0"
              value={previewForm.subtotalDollars}
              onChange={(e) => setPreviewForm((p) => ({ ...p, subtotalDollars: e.target.value }))}
            />
            <div className="flex items-end">
              <Button
                type="submit"
                loading={checkingPreview}
                className="w-full"
                data-testid="promo-preview-submit"
              >
                Check Validity
              </Button>
            </div>
          </form>

          {previewResult && (
            <div
              className="mt-4 flex items-center justify-between gap-4 rounded-[var(--radius-control)] border border-line bg-ivory/70 px-4 py-3 text-sm"
              data-testid="promo-preview-result"
            >
              <div className="flex items-center gap-2.5">
                {previewResult.valid ? (
                  <CheckCircle2 className="h-5 w-5 text-success" strokeWidth={1.5} />
                ) : (
                  <XCircle className="h-5 w-5 text-danger" strokeWidth={1.5} />
                )}
                <div>
                  <p className="font-medium text-ink">
                    {previewResult.valid
                      ? `Valid — saves ${formatMoney(previewResult.discountMinor, currency)}`
                      : previewResult.reason}
                  </p>
                  {!previewResult.valid && previewResult.reasonCode && (
                    <p className="text-xs text-muted">Rejection code: {previewResult.reasonCode}</p>
                  )}
                </div>
              </div>
              {previewResult.promo && (
                <Badge variant={previewResult.promo.isStackable ? 'info' : 'gold'}>
                  {previewResult.promo.isStackable ? 'Stackable' : 'Exclusive'}
                </Badge>
              )}
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Promotional Codes"
          subtitle="Track redemptions, usage caps, stackability, and validity windows."
          action={
            <Can permission="rates.manage">
              <Button type="button" size="sm" onClick={openCreate} data-testid="add-promo-btn">
                <Plus className="h-4 w-4" strokeWidth={1.5} /> New Promo Code
              </Button>
            </Can>
          }
        />
        <CardBody>
          {isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : isError ? (
            <ErrorState message="Could not load promo codes." onRetry={refetch} />
          ) : promos.length === 0 ? (
            <EmptyState
              icon={TicketPercent}
              title="No promotional codes"
              description="Create percentage or flat-value promo codes with redemption limits and eligibility rules."
            />
          ) : (
            <div className="divide-y divide-line rounded-[var(--radius-card)] border border-line bg-white">
              {promos.map((p) => (
                <div
                  key={p._id}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-ink">{p.code}</span>
                      <Badge variant="gold">
                        {p.discountType === 'Percent'
                          ? `${p.discountValue}% off`
                          : `${formatMoney(p.discountValue, currency)} off`}
                      </Badge>
                      <Badge variant={p.isStackable ? 'info' : 'neutral'}>
                        {p.isStackable ? 'Stackable' : 'Exclusive'}
                      </Badge>
                      {!p.isActive && <Badge variant="danger">Inactive</Badge>}
                    </div>
                    <p className="text-xs text-muted">
                      Valid {formatDate(p.validFrom)} → {formatDate(p.validTo)} · Min {p.minNights}{' '}
                      night(s)
                      {p.minSpendMinor > 0
                        ? ` · Min spend ${formatMoney(p.minSpendMinor, currency)}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="text-right text-xs">
                      <div className="tabular-nums font-semibold text-ink">
                        {p.usedCount || 0} / {p.maxUses ?? '∞'} uses
                      </div>
                      <div className="tabular-nums text-muted">
                        Granted: {formatMoney(p.stats?.totalDiscountMinor || 0, currency)}
                      </div>
                    </div>
                    <Can permission="rates.manage">
                      <Button type="button" size="sm" variant="ghost" onClick={() => openEdit(p)}>
                        Edit
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`Delete ${p.code}`}
                        onClick={() => setDeleteTarget(p)}
                      >
                        <Trash2 className="h-4 w-4 text-danger" strokeWidth={1.5} />
                      </Button>
                    </Can>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? 'Edit Promo Code' : 'Create Promo Code'}
        size="md"
        footer={
          <>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="promo-form" loading={saving}>
              Save Promo
            </Button>
          </>
        }
      >
        <form id="promo-form" onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Code"
              required
              value={form.code}
              onChange={(e) => setForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
            />
            <Input
              label="Description"
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Select
              label="Discount Type"
              value={form.discountType}
              onChange={(e) => setForm((p) => ({ ...p, discountType: e.target.value }))}
              options={[
                { value: 'Percent', label: 'Percentage (%)' },
                { value: 'FlatMinor', label: `Flat (${currency})` },
              ]}
            />
            <Input
              label={form.discountType === 'Percent' ? 'Percent (%)' : `Amount (${currency})`}
              type="number"
              step="0.01"
              min="0"
              required
              value={form.discountValue}
              onChange={(e) => setForm((p) => ({ ...p, discountValue: e.target.value }))}
            />
            <Input
              label={`Max Cap (${currency})`}
              type="number"
              step="0.01"
              min="0"
              placeholder="Optional"
              value={form.maxDiscountDollars}
              onChange={(e) => setForm((p) => ({ ...p, maxDiscountDollars: e.target.value }))}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Valid From"
              type="date"
              required
              value={form.validFrom}
              onChange={(e) => setForm((p) => ({ ...p, validFrom: e.target.value }))}
            />
            <Input
              label="Valid To"
              type="date"
              required
              value={form.validTo}
              onChange={(e) => setForm((p) => ({ ...p, validTo: e.target.value }))}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <Input
              label="Max Total Uses"
              type="number"
              min="1"
              placeholder="Unlimited"
              value={form.maxUses}
              onChange={(e) => setForm((p) => ({ ...p, maxUses: e.target.value }))}
            />
            <Input
              label="Per Guest Limit"
              type="number"
              min="1"
              value={form.perGuestLimit}
              onChange={(e) => setForm((p) => ({ ...p, perGuestLimit: e.target.value }))}
            />
            <Input
              label="Min Nights"
              type="number"
              min="1"
              value={form.minNights}
              onChange={(e) => setForm((p) => ({ ...p, minNights: e.target.value }))}
            />
            <Input
              label={`Min Spend (${currency})`}
              type="number"
              step="0.01"
              min="0"
              value={form.minSpendDollars}
              onChange={(e) => setForm((p) => ({ ...p, minSpendDollars: e.target.value }))}
            />
          </div>
          <div className="flex flex-wrap gap-6">
            <Switch
              label="Stackable with automatic offers"
              checked={form.isStackable}
              onChange={(v) => setForm((p) => ({ ...p, isStackable: v }))}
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
        title="Delete promo code"
        description={`Delete promo "${deleteTarget?.code}"?`}
        confirmLabel="Delete"
      />
    </div>
  );
}
