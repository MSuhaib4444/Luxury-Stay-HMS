import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarRange, Percent, Plus, Sparkles, Trash2 } from 'lucide-react';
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
import { cn } from '../../../shared/utils/cn.js';
import { pricingApi } from '../api/pricingApi.js';

const DOW_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function SeasonsRulesView({ branchId, roomTypes = [], currency = 'USD' }) {
  const queryClient = useQueryClient();

  const {
    data: seasonsData,
    isLoading: loadingSeasons,
    isError: errorSeasons,
    refetch: refetchSeasons,
  } = useQuery({
    queryKey: ['pricing-seasons', branchId || 'default'],
    queryFn: () => pricingApi.listSeasons({ branchId: branchId || undefined }),
    enabled: Boolean(branchId),
  });

  const {
    data: rulesData,
    isLoading: loadingRules,
    isError: errorRules,
    refetch: refetchRules,
  } = useQuery({
    queryKey: ['pricing-rules', branchId || 'default'],
    queryFn: () => pricingApi.listRateRules({ branchId: branchId || undefined }),
    enabled: Boolean(branchId),
  });

  const seasons = seasonsData?.items || [];
  const rules = rulesData?.items || [];

  const [seasonOpen, setSeasonOpen] = useState(false);
  const [editingSeason, setEditingSeason] = useState(null);
  const [savingSeason, setSavingSeason] = useState(false);
  const [seasonForm, setSeasonForm] = useState({
    name: '',
    kind: 'Season',
    roomType: '',
    startDate: '',
    endDate: '',
    mode: 'multiplier',
    multiplierPercent: '125',
    overrideDollars: '',
    priority: '10',
    isActive: true,
    description: '',
  });

  const [ruleOpen, setRuleOpen] = useState(false);
  const [editingRule, setEditingRule] = useState(null);
  const [savingRule, setSavingRule] = useState(false);
  const [ruleForm, setRuleForm] = useState({
    name: '',
    ruleType: 'DayOfWeek',
    offerCategory: 'Weekend',
    roomType: '',
    adjustmentType: 'Percent',
    adjustmentValue: '20',
    priority: '10',
    daysOfWeek: [5, 6],
    minNights: '3',
    minAdvanceDays: '21',
    maxAdvanceDays: '3',
    loyaltyTier: 'Gold',
    isActive: true,
  });

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const openNewSeason = () => {
    setEditingSeason(null);
    setSeasonForm({
      name: '',
      kind: 'Season',
      roomType: '',
      startDate: new Date().toISOString().slice(0, 10),
      endDate: new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10),
      mode: 'multiplier',
      multiplierPercent: '125',
      overrideDollars: '',
      priority: '10',
      isActive: true,
      description: '',
    });
    setSeasonOpen(true);
  };

  const openEditSeason = (s) => {
    setEditingSeason(s);
    const hasOverride = s.overrideRateMinor !== null && s.overrideRateMinor !== undefined;
    setSeasonForm({
      name: s.name,
      kind: s.kind || 'Season',
      roomType: s.roomType?._id || s.roomType || '',
      startDate: String(s.startDate).slice(0, 10),
      endDate: String(s.endDate).slice(0, 10),
      mode: hasOverride ? 'override' : 'multiplier',
      multiplierPercent: String(s.multiplierPercent ?? 100),
      overrideDollars: hasOverride ? (s.overrideRateMinor / 100).toFixed(2) : '',
      priority: String(s.priority ?? 10),
      isActive: Boolean(s.isActive),
      description: s.description || '',
    });
    setSeasonOpen(true);
  };

  const handleSaveSeason = async (e) => {
    e.preventDefault();
    setSavingSeason(true);
    try {
      const payload = {
        branch: branchId,
        name: seasonForm.name.trim(),
        kind: seasonForm.kind,
        roomType: seasonForm.roomType || null,
        startDate: seasonForm.startDate,
        endDate: seasonForm.endDate,
        priority: Number(seasonForm.priority || 10),
        isActive: seasonForm.isActive,
        description: seasonForm.description.trim(),
        multiplierPercent:
          seasonForm.mode === 'multiplier' ? Number(seasonForm.multiplierPercent || 100) : 100,
        overrideRateMinor:
          seasonForm.mode === 'override'
            ? Math.round(Number(seasonForm.overrideDollars || 0) * 100)
            : null,
      };
      if (editingSeason) {
        await pricingApi.updateSeason(editingSeason._id, payload);
        toast.success('Seasonal rate updated');
      } else {
        await pricingApi.createSeason(payload);
        toast.success('Seasonal rate created');
      }
      setSeasonOpen(false);
      queryClient.invalidateQueries({ queryKey: ['pricing-seasons'] });
      queryClient.invalidateQueries({ queryKey: ['pricing-calendar'] });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to save seasonal rate');
    } finally {
      setSavingSeason(false);
    }
  };

  const openNewRule = () => {
    setEditingRule(null);
    setRuleForm({
      name: '',
      ruleType: 'DayOfWeek',
      offerCategory: 'Weekend',
      roomType: '',
      adjustmentType: 'Percent',
      adjustmentValue: '20',
      priority: '10',
      daysOfWeek: [5, 6],
      minNights: '3',
      minAdvanceDays: '21',
      maxAdvanceDays: '3',
      loyaltyTier: 'Gold',
      isActive: true,
    });
    setRuleOpen(true);
  };

  const openEditRule = (r) => {
    setEditingRule(r);
    setRuleForm({
      name: r.name,
      ruleType: r.ruleType,
      offerCategory: r.offerCategory || 'Standard',
      roomType: r.roomType?._id || r.roomType || '',
      adjustmentType: r.adjustmentType,
      adjustmentValue: String(r.adjustmentValue),
      priority: String(r.priority ?? 10),
      daysOfWeek: r.conditions?.daysOfWeek || [],
      minNights: String(r.conditions?.minNights ?? 3),
      minAdvanceDays: String(r.conditions?.minAdvanceDays ?? 21),
      maxAdvanceDays: String(r.conditions?.maxAdvanceDays ?? 3),
      loyaltyTier: r.conditions?.loyaltyTiers?.[0] || 'Gold',
      isActive: Boolean(r.isActive),
    });
    setRuleOpen(true);
  };

  const handleSaveRule = async (e) => {
    e.preventDefault();
    setSavingRule(true);
    try {
      const conditions = {};
      if (ruleForm.ruleType === 'DayOfWeek') {
        conditions.daysOfWeek = ruleForm.daysOfWeek;
      } else if (ruleForm.ruleType === 'LengthOfStay') {
        conditions.minNights = Number(ruleForm.minNights || 2);
      } else if (ruleForm.ruleType === 'AdvanceBooking') {
        if (ruleForm.offerCategory === 'LastMinute') {
          conditions.maxAdvanceDays = Number(ruleForm.maxAdvanceDays || 3);
        } else {
          conditions.minAdvanceDays = Number(ruleForm.minAdvanceDays || 14);
        }
      } else if (ruleForm.ruleType === 'Loyalty') {
        conditions.loyaltyTiers = [ruleForm.loyaltyTier];
      }

      const payload = {
        branch: branchId,
        name: ruleForm.name.trim(),
        ruleType: ruleForm.ruleType,
        offerCategory: ruleForm.offerCategory,
        roomType: ruleForm.roomType || null,
        adjustmentType: ruleForm.adjustmentType,
        adjustmentValue:
          ruleForm.adjustmentType === 'FlatMinor'
            ? Math.round(Number(ruleForm.adjustmentValue || 0) * 100)
            : Number(ruleForm.adjustmentValue || 0),
        priority: Number(ruleForm.priority || 10),
        conditions,
        isActive: ruleForm.isActive,
      };

      if (editingRule) {
        await pricingApi.updateRateRule(editingRule._id, payload);
        toast.success('Rate rule updated');
      } else {
        await pricingApi.createRateRule(payload);
        toast.success('Rate rule created');
      }
      setRuleOpen(false);
      queryClient.invalidateQueries({ queryKey: ['pricing-rules'] });
      queryClient.invalidateQueries({ queryKey: ['pricing-calendar'] });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to save rate rule');
    } finally {
      setSavingRule(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.type === 'season') {
        await pricingApi.deleteSeason(deleteTarget.id);
        queryClient.invalidateQueries({ queryKey: ['pricing-seasons'] });
      } else {
        await pricingApi.deleteRateRule(deleteTarget.id);
        queryClient.invalidateQueries({ queryKey: ['pricing-rules'] });
      }
      queryClient.invalidateQueries({ queryKey: ['pricing-calendar'] });
      toast.success('Deleted');
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to delete');
    } finally {
      setDeleting(false);
    }
  };

  if (!branchId) {
    return (
      <EmptyState
        icon={CalendarRange}
        title="Select a branch"
        description="Choose a branch to configure seasonal rates, special events, and dynamic rules."
      />
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="Seasons & Special Events"
          subtitle="Date-range multipliers and event overrides evaluated by priority."
          action={
            <Can permission="rates.manage">
              <Button type="button" size="sm" onClick={openNewSeason} data-testid="add-season-btn">
                <Plus className="h-4 w-4" strokeWidth={1.5} /> New Season / Event
              </Button>
            </Can>
          }
        />
        <CardBody>
          {loadingSeasons ? (
            <Skeleton className="h-32 w-full" />
          ) : errorSeasons ? (
            <ErrorState message="Failed to load seasonal rates." onRetry={refetchSeasons} />
          ) : seasons.length === 0 ? (
            <EmptyState
              icon={Sparkles}
              title="No seasons or special events"
              description="Define peak seasons, holiday surcharges, or special event overrides with priority ordering."
            />
          ) : (
            <div className="divide-y divide-line rounded-[var(--radius-card)] border border-line bg-white">
              {seasons.map((s) => (
                <div
                  key={s._id}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-ink">{s.name}</span>
                      <Badge variant={s.kind === 'SpecialEvent' ? 'gold' : 'info'}>{s.kind}</Badge>
                      <Badge variant="neutral">Priority {s.priority}</Badge>
                      {!s.isActive && <Badge variant="danger">Inactive</Badge>}
                    </div>
                    <p className="text-xs text-muted">
                      {formatDate(s.startDate)} → {formatDate(s.endDate)} ·{' '}
                      {s.roomType
                        ? `${s.roomType.name} (${s.roomType.code})`
                        : 'All room categories'}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="tabular-nums text-sm font-semibold text-ink">
                      {s.overrideRateMinor !== null && s.overrideRateMinor !== undefined
                        ? formatMoney(s.overrideRateMinor, currency)
                        : `${s.multiplierPercent}% of base`}
                    </span>
                    <Can permission="rates.manage">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => openEditSeason(s)}
                      >
                        Edit
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`Delete ${s.name}`}
                        onClick={() => setDeleteTarget({ type: 'season', id: s._id, name: s.name })}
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

      <Card>
        <CardHeader
          title="Dynamic Rate Rules & Offers"
          subtitle="Weekend/weekday pricing, length-of-stay discounts, early-bird, last-minute, and loyalty tiers."
          action={
            <Can permission="rates.manage">
              <Button type="button" size="sm" onClick={openNewRule} data-testid="add-rule-btn">
                <Plus className="h-4 w-4" strokeWidth={1.5} /> New Rate Rule
              </Button>
            </Can>
          }
        />
        <CardBody>
          {loadingRules ? (
            <Skeleton className="h-32 w-full" />
          ) : errorRules ? (
            <ErrorState message="Failed to load rate rules." onRetry={refetchRules} />
          ) : rules.length === 0 ? (
            <EmptyState
              icon={Percent}
              title="No dynamic rate rules"
              description="Add weekend uplifts, 3+ night stay discounts, early-bird or last-minute offers."
            />
          ) : (
            <div className="divide-y divide-line rounded-[var(--radius-card)] border border-line bg-white">
              {rules.map((r) => (
                <div
                  key={r._id}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-ink">{r.name}</span>
                      <Badge variant="gold">{r.offerCategory || r.ruleType}</Badge>
                      {!r.isActive && <Badge variant="danger">Inactive</Badge>}
                    </div>
                    <p className="text-xs text-muted">
                      {r.ruleType === 'DayOfWeek' &&
                        `Days: ${(r.conditions?.daysOfWeek || []).map((d) => DOW_LABELS[d]).join(', ')}`}
                      {r.ruleType === 'LengthOfStay' &&
                        `Minimum stay: ${r.conditions?.minNights || 1} nights`}
                      {r.ruleType === 'AdvanceBooking' &&
                        (r.conditions?.maxAdvanceDays !== undefined
                          ? `Booked within ${r.conditions.maxAdvanceDays} days of arrival`
                          : `Booked ${r.conditions?.minAdvanceDays || 0}+ days ahead`)}
                      {r.ruleType === 'Loyalty' &&
                        `Tiers: ${(r.conditions?.loyaltyTiers || []).join(', ')}`}
                      {' · '}
                      {r.roomType ? r.roomType.name : 'All categories'}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span
                      className={cn(
                        'tabular-nums text-sm font-semibold',
                        r.adjustmentValue < 0 ? 'text-success' : 'text-ink'
                      )}
                    >
                      {r.adjustmentValue > 0 ? '+' : ''}
                      {r.adjustmentType === 'Percent'
                        ? `${r.adjustmentValue}%`
                        : formatMoney(r.adjustmentValue, currency)}
                    </span>
                    <Can permission="rates.manage">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => openEditRule(r)}
                      >
                        Edit
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`Delete ${r.name}`}
                        onClick={() => setDeleteTarget({ type: 'rule', id: r._id, name: r.name })}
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
        open={seasonOpen}
        onClose={() => setSeasonOpen(false)}
        title={editingSeason ? 'Edit Season / Event' : 'Create Season / Event'}
        footer={
          <>
            <Button type="button" variant="ghost" onClick={() => setSeasonOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="season-form" loading={savingSeason}>
              Save
            </Button>
          </>
        }
      >
        <form id="season-form" onSubmit={handleSaveSeason} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Name"
              required
              value={seasonForm.name}
              onChange={(e) => setSeasonForm((p) => ({ ...p, name: e.target.value }))}
            />
            <Select
              label="Kind"
              value={seasonForm.kind}
              onChange={(e) => setSeasonForm((p) => ({ ...p, kind: e.target.value }))}
              options={[
                { value: 'Season', label: 'Season' },
                { value: 'SpecialEvent', label: 'Special Event' },
                { value: 'Override', label: 'Date-Range Override' },
              ]}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Start Date"
              type="date"
              required
              value={seasonForm.startDate}
              onChange={(e) => setSeasonForm((p) => ({ ...p, startDate: e.target.value }))}
            />
            <Input
              label="End Date"
              type="date"
              required
              value={seasonForm.endDate}
              onChange={(e) => setSeasonForm((p) => ({ ...p, endDate: e.target.value }))}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Room Category Scope"
              value={seasonForm.roomType}
              onChange={(e) => setSeasonForm((p) => ({ ...p, roomType: e.target.value }))}
              options={[
                { value: '', label: 'All Room Categories' },
                ...roomTypes.map((rt) => ({
                  value: String(rt._id),
                  label: `${rt.name} (${rt.code})`,
                })),
              ]}
            />
            <Input
              label="Priority (higher wins)"
              type="number"
              value={seasonForm.priority}
              onChange={(e) => setSeasonForm((p) => ({ ...p, priority: e.target.value }))}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Pricing Mode"
              value={seasonForm.mode}
              onChange={(e) => setSeasonForm((p) => ({ ...p, mode: e.target.value }))}
              options={[
                { value: 'multiplier', label: 'Multiplier (% of base rate)' },
                { value: 'override', label: `Fixed Nightly Rate (${currency})` },
              ]}
            />
            {seasonForm.mode === 'multiplier' ? (
              <Input
                label="Multiplier (%)"
                type="number"
                min="10"
                max="500"
                required
                value={seasonForm.multiplierPercent}
                onChange={(e) =>
                  setSeasonForm((p) => ({ ...p, multiplierPercent: e.target.value }))
                }
              />
            ) : (
              <Input
                label={`Override Rate (${currency})`}
                type="number"
                step="0.01"
                min="0"
                required
                value={seasonForm.overrideDollars}
                onChange={(e) => setSeasonForm((p) => ({ ...p, overrideDollars: e.target.value }))}
              />
            )}
          </div>
          <Switch
            label="Active"
            checked={seasonForm.isActive}
            onChange={(val) => setSeasonForm((p) => ({ ...p, isActive: val }))}
          />
        </form>
      </Modal>

      <Modal
        open={ruleOpen}
        onClose={() => setRuleOpen(false)}
        title={editingRule ? 'Edit Rate Rule' : 'Create Rate Rule'}
        footer={
          <>
            <Button type="button" variant="ghost" onClick={() => setRuleOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="rate-rule-form" loading={savingRule}>
              Save Rule
            </Button>
          </>
        }
      >
        <form id="rate-rule-form" onSubmit={handleSaveRule} className="space-y-4">
          <Input
            label="Rule Name"
            required
            placeholder="e.g. Weekend Premium +20% or Stay 4+ Save 10%"
            value={ruleForm.name}
            onChange={(e) => setRuleForm((p) => ({ ...p, name: e.target.value }))}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Rule Type"
              value={ruleForm.ruleType}
              onChange={(e) => {
                const nextType = e.target.value;
                const catMap = {
                  DayOfWeek: 'Weekend',
                  LengthOfStay: 'LengthOfStay',
                  AdvanceBooking: 'EarlyBird',
                  Loyalty: 'Loyalty',
                };
                setRuleForm((p) => ({
                  ...p,
                  ruleType: nextType,
                  offerCategory: catMap[nextType] || 'Standard',
                }));
              }}
              options={[
                { value: 'DayOfWeek', label: 'Weekday / Weekend' },
                { value: 'LengthOfStay', label: 'Length of Stay' },
                { value: 'AdvanceBooking', label: 'Early-Bird / Last-Minute' },
                { value: 'Loyalty', label: 'Loyalty Tier' },
              ]}
            />
            <Select
              label="Offer Category"
              value={ruleForm.offerCategory}
              onChange={(e) => setRuleForm((p) => ({ ...p, offerCategory: e.target.value }))}
              options={[
                { value: 'Weekend', label: 'Weekend' },
                { value: 'Weekday', label: 'Weekday' },
                { value: 'LengthOfStay', label: 'Length of Stay' },
                { value: 'EarlyBird', label: 'Early Bird' },
                { value: 'LastMinute', label: 'Last Minute' },
                { value: 'Loyalty', label: 'Loyalty' },
              ]}
            />
          </div>

          {ruleForm.ruleType === 'DayOfWeek' && (
            <div>
              <p className="mb-2 text-xs font-medium text-ink">Applicable Days</p>
              <div className="flex flex-wrap gap-2">
                {DOW_LABELS.map((label, idx) => {
                  const active = ruleForm.daysOfWeek.includes(idx);
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() =>
                        setRuleForm((p) => ({
                          ...p,
                          daysOfWeek: active
                            ? p.daysOfWeek.filter((d) => d !== idx)
                            : [...p.daysOfWeek, idx],
                        }))
                      }
                      className={cn(
                        'rounded-[var(--radius-control)] border px-2.5 py-1 text-xs font-medium',
                        active ? 'border-gold bg-gold text-ink' : 'border-line bg-white text-slate'
                      )}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {ruleForm.ruleType === 'LengthOfStay' && (
            <Input
              label="Minimum Nights"
              type="number"
              min="1"
              value={ruleForm.minNights}
              onChange={(e) => setRuleForm((p) => ({ ...p, minNights: e.target.value }))}
            />
          )}

          {ruleForm.ruleType === 'AdvanceBooking' &&
            (ruleForm.offerCategory === 'LastMinute' ? (
              <Input
                label="Maximum Days Before Check-in"
                type="number"
                min="0"
                value={ruleForm.maxAdvanceDays}
                onChange={(e) => setRuleForm((p) => ({ ...p, maxAdvanceDays: e.target.value }))}
              />
            ) : (
              <Input
                label="Minimum Advance Days"
                type="number"
                min="1"
                value={ruleForm.minAdvanceDays}
                onChange={(e) => setRuleForm((p) => ({ ...p, minAdvanceDays: e.target.value }))}
              />
            ))}

          {ruleForm.ruleType === 'Loyalty' && (
            <Select
              label="Loyalty Tier"
              value={ruleForm.loyaltyTier}
              onChange={(e) => setRuleForm((p) => ({ ...p, loyaltyTier: e.target.value }))}
              options={[
                { value: 'Silver', label: 'Silver' },
                { value: 'Gold', label: 'Gold' },
                { value: 'Patron', label: 'Patron' },
              ]}
            />
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <Select
              label="Adjustment Type"
              value={ruleForm.adjustmentType}
              onChange={(e) => setRuleForm((p) => ({ ...p, adjustmentType: e.target.value }))}
              options={[
                { value: 'Percent', label: 'Percentage (%)' },
                { value: 'FlatMinor', label: `Flat (${currency})` },
              ]}
            />
            <Input
              label="Value (negative = discount)"
              type="number"
              step="0.01"
              required
              value={ruleForm.adjustmentValue}
              onChange={(e) => setRuleForm((p) => ({ ...p, adjustmentValue: e.target.value }))}
            />
            <Input
              label="Priority"
              type="number"
              value={ruleForm.priority}
              onChange={(e) => setRuleForm((p) => ({ ...p, priority: e.target.value }))}
            />
          </div>

          <Switch
            label="Active"
            checked={ruleForm.isActive}
            onChange={(val) => setRuleForm((p) => ({ ...p, isActive: val }))}
          />
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteConfirm}
        loading={deleting}
        danger
        title="Confirm deletion"
        description={`Delete "${deleteTarget?.name}"? This cannot be undone.`}
        confirmLabel="Delete"
      />
    </div>
  );
}
