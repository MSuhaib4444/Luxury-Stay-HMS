import { useEffect, useMemo, useState } from 'react';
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
import { formatMoney } from '../../../shared/utils/format.js';
import { settingsApi } from '../api/settingsApi.js';

export function TaxesChargesTab({
  bundle,
  targetBranchId,
  onSaveSection,
  savingSection,
  onDirtyChange,
  onRefresh,
}) {
  const resolved = useMemo(() => bundle?.resolved || {}, [bundle]);
  const [tourismFeeDollars, setTourismFeeDollars] = useState(
    String(((resolved['finance.tourismFeeMinor'] || 0) / 100).toFixed(2))
  );
  const [tourismFeePer, setTourismFeePer] = useState(resolved['finance.tourismFeePer'] || 'Night');
  const [roundingRule, setRoundingRule] = useState(resolved['finance.roundingRule'] || 'HalfUp');

  const [taxOpen, setTaxOpen] = useState(false);
  const [taxForm, setTaxForm] = useState({
    name: '',
    code: '',
    ratePercent: '10',
    appliesRoom: true,
    appliesService: true,
    isInclusive: false,
    isCompound: false,
  });
  const [savingTax, setSavingTax] = useState(false);

  const [scOpen, setScOpen] = useState(false);
  const [scForm, setScForm] = useState({
    name: '',
    ratePercent: '5',
    flatDollars: '0',
  });
  const [savingSc, setSavingSc] = useState(false);

  useEffect(() => {
    setTourismFeeDollars(String(((resolved['finance.tourismFeeMinor'] || 0) / 100).toFixed(2)));
    setTourismFeePer(resolved['finance.tourismFeePer'] || 'Night');
    setRoundingRule(resolved['finance.roundingRule'] || 'HalfUp');
    onDirtyChange?.(false);
  }, [bundle, onDirtyChange, resolved]);

  const handleSaveFinance = async (e) => {
    e.preventDefault();
    const minor = Math.round(Number(tourismFeeDollars || 0) * 100);
    await onSaveSection({
      'finance.tourismFeeMinor': Number.isFinite(minor) ? minor : 0,
      'finance.tourismFeePer': tourismFeePer,
      'finance.roundingRule': roundingRule,
    });
    onDirtyChange?.(false);
  };

  const handleCreateTax = async (e) => {
    e.preventDefault();
    if (!targetBranchId) {
      toast.error('Select a branch in the top switcher to add branch tax rules.');
      return;
    }
    const appliesTo = [];
    if (taxForm.appliesRoom) appliesTo.push('Room');
    if (taxForm.appliesService) appliesTo.push('Service');

    setSavingTax(true);
    try {
      await settingsApi.createTaxRule({
        branch: targetBranchId,
        name: taxForm.name,
        code: taxForm.code.toUpperCase(),
        ratePercent: Number(taxForm.ratePercent),
        appliesTo,
        isInclusive: taxForm.isInclusive,
        isCompound: taxForm.isCompound,
      });
      toast.success('Tax rule added');
      setTaxOpen(false);
      setTaxForm({
        name: '',
        code: '',
        ratePercent: '10',
        appliesRoom: true,
        appliesService: true,
        isInclusive: false,
        isCompound: false,
      });
      onRefresh?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to save tax rule');
    } finally {
      setSavingTax(false);
    }
  };

  const handleCreateSc = async (e) => {
    e.preventDefault();
    if (!targetBranchId) {
      toast.error('Select a branch in the top switcher to add service charges.');
      return;
    }
    setSavingSc(true);
    try {
      await settingsApi.createServiceCharge({
        branch: targetBranchId,
        name: scForm.name,
        ratePercent: Number(scForm.ratePercent || 0),
        flatMinor: Math.round(Number(scForm.flatDollars || 0) * 100),
      });
      toast.success('Service charge added');
      setScOpen(false);
      setScForm({ name: '', ratePercent: '5', flatDollars: '0' });
      onRefresh?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to save service charge');
    } finally {
      setSavingSc(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="Tourism Fee & Rounding"
          subtitle="Configure city levy basis and currency rounding rules."
        />
        <CardBody>
          <form onSubmit={handleSaveFinance} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Input
                label="Tourism Fee (Major Units)"
                type="number"
                step="0.01"
                min="0"
                value={tourismFeeDollars}
                onChange={(e) => {
                  setTourismFeeDollars(e.target.value);
                  onDirtyChange?.(true);
                }}
              />
              <Select
                label="Tourism Fee Basis"
                value={tourismFeePer}
                onChange={(e) => {
                  setTourismFeePer(e.target.value);
                  onDirtyChange?.(true);
                }}
                options={[
                  { value: 'Night', label: 'Per Room / Night' },
                  { value: 'Stay', label: 'Per Stay' },
                  { value: 'PersonNight', label: 'Per Guest / Night' },
                ]}
              />
              <Select
                label="Rounding Rule"
                value={roundingRule}
                onChange={(e) => {
                  setRoundingRule(e.target.value);
                  onDirtyChange?.(true);
                }}
                options={[
                  { value: 'HalfUp', label: 'Half Up (Standard)' },
                  { value: 'Floor', label: 'Round Down' },
                  { value: 'Ceil', label: 'Round Up' },
                ]}
              />
            </div>
            <Button type="submit" loading={savingSection}>
              Save Tax &amp; Rounding Defaults
            </Button>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Tax Rules"
          subtitle="Branch VAT, occupancy, and municipal taxes."
          action={
            <Button
              size="sm"
              leftIcon={<Plus className="h-4 w-4" strokeWidth={1.5} />}
              onClick={() => setTaxOpen(true)}
            >
              Add Tax Rule
            </Button>
          }
        />
        <CardBody>
          {!bundle?.taxRules?.length ? (
            <EmptyState
              title="No tax rules configured"
              description="Select a branch and add VAT or local occupancy tax rules."
            />
          ) : (
            <ul className="divide-y divide-line text-sm">
              {bundle.taxRules.map((rule) => (
                <li
                  key={rule._id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-ink">{rule.name}</span>
                      <Badge variant="gold">{rule.code}</Badge>
                      <Badge variant="neutral">
                        {rule.isInclusive ? 'Inclusive' : 'Exclusive'}
                      </Badge>
                    </div>
                    <p className="tabular-nums mt-0.5 text-xs text-muted">
                      {rule.ratePercent}% &middot; Applies to: {(rule.appliesTo || []).join(', ')}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Delete ${rule.name}`}
                    onClick={async () => {
                      await settingsApi.deleteTaxRule(rule._id);
                      toast.success('Tax rule deleted');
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
      </Card>

      <Card>
        <CardHeader
          title="Service Charges"
          subtitle="Mandatory resort or hospitality service levies."
          action={
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<Plus className="h-4 w-4" strokeWidth={1.5} />}
              onClick={() => setScOpen(true)}
            >
              Add Service Charge
            </Button>
          }
        />
        <CardBody>
          {!bundle?.serviceCharges?.length ? (
            <EmptyState
              title="No service charges configured"
              description="Add percentage or flat service charges for this property."
            />
          ) : (
            <ul className="divide-y divide-line text-sm">
              {bundle.serviceCharges.map((sc) => (
                <li key={sc._id} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-medium text-ink">{sc.name}</p>
                    <p className="tabular-nums text-xs text-muted">
                      {sc.ratePercent}% {sc.flatMinor ? `+ ${formatMoney(sc.flatMinor)}` : ''}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Delete ${sc.name}`}
                    onClick={async () => {
                      await settingsApi.deleteServiceCharge(sc._id);
                      toast.success('Service charge deleted');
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
      </Card>

      <Modal
        open={taxOpen}
        onClose={() => setTaxOpen(false)}
        title="New Tax Rule"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setTaxOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="add-tax-form" loading={savingTax}>
              Save Tax Rule
            </Button>
          </>
        }
      >
        <form id="add-tax-form" onSubmit={handleCreateTax} className="space-y-4">
          <Input
            label="Tax Name"
            required
            placeholder="e.g. Hospitality VAT"
            value={taxForm.name}
            onChange={(e) => setTaxForm((f) => ({ ...f, name: e.target.value }))}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Code"
              required
              placeholder="VAT"
              value={taxForm.code}
              onChange={(e) => setTaxForm((f) => ({ ...f, code: e.target.value }))}
            />
            <Input
              label="Rate (%)"
              type="number"
              step="0.01"
              min="0"
              max="100"
              required
              value={taxForm.ratePercent}
              onChange={(e) => setTaxForm((f) => ({ ...f, ratePercent: e.target.value }))}
            />
          </div>
          <div className="flex gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={taxForm.appliesRoom}
                onChange={(e) => setTaxForm((f) => ({ ...f, appliesRoom: e.target.checked }))}
                className="h-4 w-4 accent-gold"
              />
              <span>Rooms</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={taxForm.appliesService}
                onChange={(e) => setTaxForm((f) => ({ ...f, appliesService: e.target.checked }))}
                className="h-4 w-4 accent-gold"
              />
              <span>Services</span>
            </label>
          </div>
          <Switch
            label="Tax Inclusive"
            description="Included inside posted rates"
            checked={taxForm.isInclusive}
            onChange={(v) => setTaxForm((f) => ({ ...f, isInclusive: v }))}
          />
          <Switch
            label="Compound Tax"
            description="Calculated on subtotal plus prior taxes"
            checked={taxForm.isCompound}
            onChange={(v) => setTaxForm((f) => ({ ...f, isCompound: v }))}
          />
        </form>
      </Modal>

      <Modal
        open={scOpen}
        onClose={() => setScOpen(false)}
        title="New Service Charge"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setScOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="add-sc-form" loading={savingSc}>
              Save Service Charge
            </Button>
          </>
        }
      >
        <form id="add-sc-form" onSubmit={handleCreateSc} className="space-y-4">
          <Input
            label="Charge Name"
            required
            placeholder="e.g. Resort Service Levy"
            value={scForm.name}
            onChange={(e) => setScForm((f) => ({ ...f, name: e.target.value }))}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Rate (%)"
              type="number"
              step="0.01"
              min="0"
              max="100"
              value={scForm.ratePercent}
              onChange={(e) => setScForm((f) => ({ ...f, ratePercent: e.target.value }))}
            />
            <Input
              label="Flat Fee (Major)"
              type="number"
              step="0.01"
              min="0"
              value={scForm.flatDollars}
              onChange={(e) => setScForm((f) => ({ ...f, flatDollars: e.target.value }))}
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
