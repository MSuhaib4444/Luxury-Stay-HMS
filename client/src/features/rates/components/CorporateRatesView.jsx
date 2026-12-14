import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Briefcase, Plus, Trash2 } from 'lucide-react';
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
import { formatMoney } from '../../../shared/utils/format.js';
import { pricingApi } from '../api/pricingApi.js';

export function CorporateRatesView({ branchId, roomTypes = [], currency = 'USD' }) {
  const queryClient = useQueryClient();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['pricing-corporate', branchId || 'default'],
    queryFn: () => pricingApi.listCorporateRates({ branchId: branchId || undefined }),
    enabled: Boolean(branchId),
  });

  const rates = data?.items || [];

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState({
    companyCode: '',
    companyName: '',
    contactEmail: '',
    roomType: '',
    pricingMode: 'PercentDiscount',
    discountPercent: '15',
    fixedRateDollars: '',
    isActive: true,
    notes: '',
  });

  const openCreate = () => {
    setEditing(null);
    setForm({
      companyCode: '',
      companyName: '',
      contactEmail: '',
      roomType: '',
      pricingMode: 'PercentDiscount',
      discountPercent: '15',
      fixedRateDollars: '',
      isActive: true,
      notes: '',
    });
    setOpen(true);
  };

  const openEdit = (r) => {
    setEditing(r);
    setForm({
      companyCode: r.companyCode,
      companyName: r.companyName,
      contactEmail: r.contactEmail || '',
      roomType: r.roomType?._id || r.roomType || '',
      pricingMode: r.pricingMode || 'PercentDiscount',
      discountPercent: String(r.discountPercent ?? 0),
      fixedRateDollars:
        r.fixedRateMinor !== null && r.fixedRateMinor !== undefined
          ? (r.fixedRateMinor / 100).toFixed(2)
          : '',
      isActive: Boolean(r.isActive),
      notes: r.notes || '',
    });
    setOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        branch: branchId,
        companyCode: form.companyCode.trim().toUpperCase(),
        companyName: form.companyName.trim(),
        contactEmail: form.contactEmail.trim(),
        roomType: form.roomType || null,
        pricingMode: form.pricingMode,
        discountPercent:
          form.pricingMode === 'PercentDiscount' ? Number(form.discountPercent || 0) : 0,
        fixedRateMinor:
          form.pricingMode === 'FixedRateMinor'
            ? Math.round(Number(form.fixedRateDollars || 0) * 100)
            : null,
        isActive: form.isActive,
        notes: form.notes.trim(),
      };
      if (editing) {
        await pricingApi.updateCorporateRate(editing._id, payload);
        toast.success('Corporate rate updated');
      } else {
        await pricingApi.createCorporateRate(payload);
        toast.success('Corporate rate created');
      }
      setOpen(false);
      queryClient.invalidateQueries({ queryKey: ['pricing-corporate'] });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to save corporate rate');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await pricingApi.deleteCorporateRate(deleteTarget._id);
      toast.success('Corporate rate removed');
      setDeleteTarget(null);
      queryClient.invalidateQueries({ queryKey: ['pricing-corporate'] });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to delete corporate rate');
    } finally {
      setDeleting(false);
    }
  };

  if (!branchId) {
    return (
      <EmptyState
        icon={Briefcase}
        title="Select a branch"
        description="Choose a branch to manage corporate negotiated rates."
      />
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Corporate Negotiated Rates"
          subtitle="Company codes linked to negotiated percentage discounts or contracted nightly rates."
          action={
            <Can permission="rates.manage">
              <Button type="button" size="sm" onClick={openCreate} data-testid="add-corporate-btn">
                <Plus className="h-4 w-4" strokeWidth={1.5} /> New Corporate Rate
              </Button>
            </Can>
          }
        />
        <CardBody>
          {isLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : isError ? (
            <ErrorState message="Could not load corporate rates." onRetry={refetch} />
          ) : rates.length === 0 ? (
            <EmptyState
              icon={Briefcase}
              title="No corporate agreements"
              description="Add contracted corporate accounts with company codes for automatic negotiated pricing."
            />
          ) : (
            <div className="divide-y divide-line rounded-[var(--radius-card)] border border-line bg-white">
              {rates.map((r) => (
                <div
                  key={r._id}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-ink">{r.companyName}</span>
                      <Badge variant="navy">{r.companyCode}</Badge>
                      {!r.isActive && <Badge variant="danger">Inactive</Badge>}
                    </div>
                    <p className="text-xs text-muted">
                      {r.roomType
                        ? `${r.roomType.name} (${r.roomType.code})`
                        : 'All room categories'}
                      {r.contactEmail ? ` · ${r.contactEmail}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="tabular-nums text-sm font-semibold text-ink">
                      {r.pricingMode === 'FixedRateMinor'
                        ? `${formatMoney(r.fixedRateMinor || 0, currency)} / night`
                        : `${r.discountPercent}% discount`}
                    </span>
                    <Can permission="rates.manage">
                      <Button type="button" size="sm" variant="ghost" onClick={() => openEdit(r)}>
                        Edit
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`Delete ${r.companyCode}`}
                        onClick={() => setDeleteTarget(r)}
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
        title={editing ? 'Edit Corporate Rate' : 'New Corporate Rate'}
        footer={
          <>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="corporate-rate-form" loading={saving}>
              Save
            </Button>
          </>
        }
      >
        <form id="corporate-rate-form" onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Company Code"
              required
              placeholder="e.g. ACME2026"
              value={form.companyCode}
              onChange={(e) =>
                setForm((p) => ({ ...p, companyCode: e.target.value.toUpperCase() }))
              }
            />
            <Input
              label="Company Name"
              required
              value={form.companyName}
              onChange={(e) => setForm((p) => ({ ...p, companyName: e.target.value }))}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Contact Email"
              type="email"
              value={form.contactEmail}
              onChange={(e) => setForm((p) => ({ ...p, contactEmail: e.target.value }))}
            />
            <Select
              label="Room Category Scope"
              value={form.roomType}
              onChange={(e) => setForm((p) => ({ ...p, roomType: e.target.value }))}
              options={[
                { value: '', label: 'All Room Categories' },
                ...roomTypes.map((rt) => ({
                  value: String(rt._id),
                  label: `${rt.name} (${rt.code})`,
                })),
              ]}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Pricing Mode"
              value={form.pricingMode}
              onChange={(e) => setForm((p) => ({ ...p, pricingMode: e.target.value }))}
              options={[
                { value: 'PercentDiscount', label: 'Percentage Discount' },
                { value: 'FixedRateMinor', label: `Contracted Fixed Rate (${currency})` },
              ]}
            />
            {form.pricingMode === 'PercentDiscount' ? (
              <Input
                label="Discount (%)"
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={form.discountPercent}
                onChange={(e) => setForm((p) => ({ ...p, discountPercent: e.target.value }))}
              />
            ) : (
              <Input
                label={`Fixed Nightly Rate (${currency})`}
                type="number"
                step="0.01"
                min="0"
                value={form.fixedRateDollars}
                onChange={(e) => setForm((p) => ({ ...p, fixedRateDollars: e.target.value }))}
              />
            )}
          </div>
          <Switch
            label="Active"
            checked={form.isActive}
            onChange={(v) => setForm((p) => ({ ...p, isActive: v }))}
          />
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        danger
        title="Delete corporate rate"
        description={`Delete negotiated rate for ${deleteTarget?.companyName}?`}
        confirmLabel="Delete"
      />
    </div>
  );
}
