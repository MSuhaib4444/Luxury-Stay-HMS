import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  ErrorState,
  Input,
  PageHeader,
  Select,
  Skeleton,
  Switch,
  Tabs,
  toast,
} from '../../../shared/components/index.js';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { settingsApi } from '../api/settingsApi.js';
import { TaxesChargesTab } from '../components/TaxesChargesTab.jsx';
import { PoliciesTab } from '../components/PoliciesTab.jsx';
import { MasterDataTab } from '../components/MasterDataTab.jsx';

function ScopeOverrideBadge({ isOverridden, onReset, resetting }) {
  if (!isOverridden) return null;
  return (
    <div className="flex items-center gap-2">
      <Badge variant="gold">Branch override</Badge>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        loading={resetting}
        onClick={onReset}
        title="Revert to global default"
      >
        <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} /> Reset
      </Button>
    </div>
  );
}

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const role = useAuthStore((s) => s.role);
  const user = useAuthStore((s) => s.user);
  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  const isSuperAdmin = role === 'Super Admin';

  const [activeTab, setActiveTab] = useState('general');
  const [scopeMode, setScopeMode] = useState(selectedBranchId ? 'branch' : 'global');
  const [isDirty, setIsDirty] = useState(false);
  const [pendingTab, setPendingTab] = useState(null);
  const [savingSection, setSavingSection] = useState(false);
  const [resettingKey, setResettingKey] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  const targetBranchId = useMemo(() => {
    if (isSuperAdmin) {
      return scopeMode === 'branch' ? selectedBranchId : null;
    }
    return selectedBranchId || user?.branches?.[0]?._id || user?.branches?.[0] || null;
  }, [isSuperAdmin, scopeMode, selectedBranchId, user]);

  const effectiveScope = targetBranchId ? 'branch' : 'global';

  useEffect(() => {
    if (isSuperAdmin) {
      setScopeMode(selectedBranchId ? 'branch' : 'global');
    }
  }, [isSuperAdmin, selectedBranchId]);

  const {
    data: bundle,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['settings-bundle', selectedBranchId || 'global'],
    queryFn: () => settingsApi.getBundle(),
  });

  const [generalForm, setGeneralForm] = useState({
    hotelGroupName: 'LuxuryStay Hospitality',
    supportEmail: 'concierge@luxurystay.example',
    defaultCurrency: 'USD',
    defaultTimezone: 'UTC',
  });

  const [bookingForm, setBookingForm] = useState({
    holdMinutes: '15',
    advanceBookingDays: '365',
    minStayNights: '1',
    maxStayNights: '30',
    overbookingBuffer: '0',
  });

  const [securityForm, setSecurityForm] = useState({
    passwordMinLength: '8',
    sessionIdleMinutes: '25',
    lockoutThreshold: '5',
    lockoutDurationMinutes: '15',
    enforceAdmin2FA: false,
  });

  const syncFormsFromBundle = (sourceBundle) => {
    if (!sourceBundle?.resolved) return;
    const r = sourceBundle.resolved;
    setGeneralForm({
      hotelGroupName: String(r['general.hotelGroupName'] ?? 'LuxuryStay Hospitality'),
      supportEmail: String(r['general.supportEmail'] ?? 'concierge@luxurystay.example'),
      defaultCurrency: String(r['general.defaultCurrency'] ?? 'USD'),
      defaultTimezone: String(r['general.defaultTimezone'] ?? 'UTC'),
    });
    setBookingForm({
      holdMinutes: String(r['booking.holdMinutes'] ?? 15),
      advanceBookingDays: String(r['booking.advanceBookingDays'] ?? 365),
      minStayNights: String(r['booking.minStayNights'] ?? 1),
      maxStayNights: String(r['booking.maxStayNights'] ?? 30),
      overbookingBuffer: String(r['booking.overbookingBuffer'] ?? 0),
    });
    setSecurityForm({
      passwordMinLength: String(r['auth.passwordMinLength'] ?? 8),
      sessionIdleMinutes: String(r['auth.sessionIdleMinutes'] ?? 25),
      lockoutThreshold: String(r['auth.lockoutThreshold'] ?? 5),
      lockoutDurationMinutes: String(r['auth.lockoutDurationMinutes'] ?? 15),
      enforceAdmin2FA: Boolean(r['auth.enforceAdmin2FA']),
    });
    setFieldErrors({});
    setIsDirty(false);
  };

  useEffect(() => {
    syncFormsFromBundle(bundle);
  }, [bundle]);

  const refreshBundle = () => {
    queryClient.invalidateQueries({ queryKey: ['settings-bundle'] });
  };

  const handleSaveSection = async (values) => {
    setSavingSection(true);
    setFieldErrors({});
    try {
      await settingsApi.updateSettings({
        scope: effectiveScope,
        branchId: targetBranchId || undefined,
        values,
      });
      toast.success(
        effectiveScope === 'branch' ? 'Branch override settings saved' : 'Global settings updated'
      );
      setIsDirty(false);
      refreshBundle();
    } catch (err) {
      const apiErrors = err?.response?.data?.errors;
      if (Array.isArray(apiErrors)) {
        const mapped = {};
        for (const item of apiErrors) {
          if (item.field) mapped[item.field] = item.message;
        }
        setFieldErrors(mapped);
      }
      toast.error(err?.response?.data?.message || 'Unable to save settings');
    } finally {
      setSavingSection(false);
    }
  };

  const handleResetOverride = async (key) => {
    if (!targetBranchId) return;
    setResettingKey(key);
    try {
      await settingsApi.resetOverride(key, targetBranchId);
      toast.success('Reverted setting to global default');
      refreshBundle();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to reset override');
    } finally {
      setResettingKey(null);
    }
  };

  const handleTabChange = (nextTabId) => {
    if (nextTabId === activeTab) return;
    if (isDirty) {
      setPendingTab(nextTabId);
      return;
    }
    setActiveTab(nextTabId);
  };

  const confirmDiscardAndSwitch = () => {
    const next = pendingTab;
    setPendingTab(null);
    syncFormsFromBundle(bundle);
    if (next) setActiveTab(next);
  };

  const isKeyOverridden = (key) =>
    Boolean(
      effectiveScope === 'branch' &&
      bundle?.branchOverrides &&
      Object.prototype.hasOwnProperty.call(bundle.branchOverrides, key)
    );

  const handleSaveGeneral = async (e) => {
    e.preventDefault();
    await handleSaveSection({
      'general.hotelGroupName': generalForm.hotelGroupName.trim(),
      'general.supportEmail': generalForm.supportEmail.trim(),
      'general.defaultCurrency': generalForm.defaultCurrency.trim().toUpperCase(),
      'general.defaultTimezone': generalForm.defaultTimezone.trim(),
    });
  };

  const handleSaveBooking = async (e) => {
    e.preventDefault();
    const minStay = Number(bookingForm.minStayNights);
    const maxStay = Number(bookingForm.maxStayNights);
    if (minStay > maxStay) {
      setFieldErrors({
        'booking.minStayNights': 'Minimum stay cannot exceed maximum stay',
      });
      toast.error('Minimum stay cannot exceed maximum stay');
      return;
    }
    await handleSaveSection({
      'booking.holdMinutes': Number(bookingForm.holdMinutes),
      'booking.advanceBookingDays': Number(bookingForm.advanceBookingDays),
      'booking.minStayNights': minStay,
      'booking.maxStayNights': maxStay,
      'booking.overbookingBuffer': Number(bookingForm.overbookingBuffer),
    });
  };

  const handleSaveSecurity = async (e) => {
    e.preventDefault();
    await handleSaveSection({
      'auth.passwordMinLength': Number(securityForm.passwordMinLength),
      'auth.sessionIdleMinutes': Number(securityForm.sessionIdleMinutes),
      'auth.lockoutThreshold': Number(securityForm.lockoutThreshold),
      'auth.lockoutDurationMinutes': Number(securityForm.lockoutDurationMinutes),
      'auth.enforceAdmin2FA': Boolean(securityForm.enforceAdmin2FA),
    });
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-14 w-72" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (isError) {
    return (
      <ErrorState
        title="Could not load system settings"
        message="Please retry fetching configuration and branch overrides."
        onRetry={refetch}
      />
    );
  }

  const tabs = [
    {
      id: 'general',
      label: 'General',
      content: (
        <Card>
          <CardHeader
            title="General Hospitality Defaults"
            subtitle="Brand identity, guest support contact, and currency standards."
          />
          <CardBody>
            <form onSubmit={handleSaveGeneral} className="space-y-5">
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium uppercase tracking-wider text-muted">
                      Hotel Group Name
                    </span>
                    <ScopeOverrideBadge
                      isOverridden={isKeyOverridden('general.hotelGroupName')}
                      resetting={resettingKey === 'general.hotelGroupName'}
                      onReset={() => handleResetOverride('general.hotelGroupName')}
                    />
                  </div>
                  <Input
                    required
                    error={fieldErrors['general.hotelGroupName']}
                    value={generalForm.hotelGroupName}
                    onChange={(e) => {
                      setGeneralForm((f) => ({ ...f, hotelGroupName: e.target.value }));
                      setIsDirty(true);
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium uppercase tracking-wider text-muted">
                      Concierge Support Email
                    </span>
                    <ScopeOverrideBadge
                      isOverridden={isKeyOverridden('general.supportEmail')}
                      resetting={resettingKey === 'general.supportEmail'}
                      onReset={() => handleResetOverride('general.supportEmail')}
                    />
                  </div>
                  <Input
                    type="email"
                    required
                    error={fieldErrors['general.supportEmail']}
                    value={generalForm.supportEmail}
                    onChange={(e) => {
                      setGeneralForm((f) => ({ ...f, supportEmail: e.target.value }));
                      setIsDirty(true);
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium uppercase tracking-wider text-muted">
                      Default Currency (ISO-4217)
                    </span>
                    <ScopeOverrideBadge
                      isOverridden={isKeyOverridden('general.defaultCurrency')}
                      resetting={resettingKey === 'general.defaultCurrency'}
                      onReset={() => handleResetOverride('general.defaultCurrency')}
                    />
                  </div>
                  <Select
                    value={generalForm.defaultCurrency}
                    onChange={(e) => {
                      setGeneralForm((f) => ({ ...f, defaultCurrency: e.target.value }));
                      setIsDirty(true);
                    }}
                    options={[
                      { value: 'USD', label: 'USD — US Dollar' },
                      { value: 'EUR', label: 'EUR — Euro' },
                      { value: 'GBP', label: 'GBP — British Pound' },
                      { value: 'AED', label: 'AED — UAE Dirham' },
                      { value: 'CHF', label: 'CHF — Swiss Franc' },
                    ]}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium uppercase tracking-wider text-muted">
                      Default Timezone
                    </span>
                    <ScopeOverrideBadge
                      isOverridden={isKeyOverridden('general.defaultTimezone')}
                      resetting={resettingKey === 'general.defaultTimezone'}
                      onReset={() => handleResetOverride('general.defaultTimezone')}
                    />
                  </div>
                  <Input
                    required
                    error={fieldErrors['general.defaultTimezone']}
                    value={generalForm.defaultTimezone}
                    onChange={(e) => {
                      setGeneralForm((f) => ({ ...f, defaultTimezone: e.target.value }));
                      setIsDirty(true);
                    }}
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <Button type="submit" loading={savingSection} data-testid="save-general-btn">
                  Save General Settings
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      ),
    },
    {
      id: 'taxes',
      label: 'Taxes and Charges',
      content: (
        <TaxesChargesTab
          bundle={bundle}
          targetBranchId={targetBranchId}
          onSaveSection={handleSaveSection}
          savingSection={savingSection}
          onDirtyChange={setIsDirty}
          onRefresh={refreshBundle}
        />
      ),
    },
    {
      id: 'policies',
      label: 'Policies',
      content: (
        <PoliciesTab bundle={bundle} targetBranchId={targetBranchId} onRefresh={refreshBundle} />
      ),
    },
    {
      id: 'booking',
      label: 'Booking',
      content: (
        <Card>
          <CardHeader
            title="Reservation & Inventory Controls"
            subtitle="Checkout hold durations, stay length limits, and overbooking buffers."
          />
          <CardBody>
            <form onSubmit={handleSaveBooking} className="space-y-5">
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium uppercase tracking-wider text-muted">
                      Checkout Hold (min)
                    </span>
                    <ScopeOverrideBadge
                      isOverridden={isKeyOverridden('booking.holdMinutes')}
                      resetting={resettingKey === 'booking.holdMinutes'}
                      onReset={() => handleResetOverride('booking.holdMinutes')}
                    />
                  </div>
                  <Input
                    type="number"
                    min="5"
                    max="120"
                    error={fieldErrors['booking.holdMinutes']}
                    value={bookingForm.holdMinutes}
                    onChange={(e) => {
                      setBookingForm((f) => ({ ...f, holdMinutes: e.target.value }));
                      setIsDirty(true);
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium uppercase tracking-wider text-muted">
                      Advance Window (days)
                    </span>
                    <ScopeOverrideBadge
                      isOverridden={isKeyOverridden('booking.advanceBookingDays')}
                      resetting={resettingKey === 'booking.advanceBookingDays'}
                      onReset={() => handleResetOverride('booking.advanceBookingDays')}
                    />
                  </div>
                  <Input
                    type="number"
                    min="1"
                    max="730"
                    error={fieldErrors['booking.advanceBookingDays']}
                    value={bookingForm.advanceBookingDays}
                    onChange={(e) => {
                      setBookingForm((f) => ({ ...f, advanceBookingDays: e.target.value }));
                      setIsDirty(true);
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium uppercase tracking-wider text-muted">
                      Overbooking Buffer
                    </span>
                    <ScopeOverrideBadge
                      isOverridden={isKeyOverridden('booking.overbookingBuffer')}
                      resetting={resettingKey === 'booking.overbookingBuffer'}
                      onReset={() => handleResetOverride('booking.overbookingBuffer')}
                    />
                  </div>
                  <Input
                    type="number"
                    min="0"
                    max="20"
                    error={fieldErrors['booking.overbookingBuffer']}
                    value={bookingForm.overbookingBuffer}
                    onChange={(e) => {
                      setBookingForm((f) => ({ ...f, overbookingBuffer: e.target.value }));
                      setIsDirty(true);
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium uppercase tracking-wider text-muted">
                      Minimum Stay (nights)
                    </span>
                    <ScopeOverrideBadge
                      isOverridden={isKeyOverridden('booking.minStayNights')}
                      resetting={resettingKey === 'booking.minStayNights'}
                      onReset={() => handleResetOverride('booking.minStayNights')}
                    />
                  </div>
                  <Input
                    type="number"
                    min="1"
                    max="30"
                    error={fieldErrors['booking.minStayNights']}
                    value={bookingForm.minStayNights}
                    onChange={(e) => {
                      setBookingForm((f) => ({ ...f, minStayNights: e.target.value }));
                      setIsDirty(true);
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium uppercase tracking-wider text-muted">
                      Maximum Stay (nights)
                    </span>
                    <ScopeOverrideBadge
                      isOverridden={isKeyOverridden('booking.maxStayNights')}
                      resetting={resettingKey === 'booking.maxStayNights'}
                      onReset={() => handleResetOverride('booking.maxStayNights')}
                    />
                  </div>
                  <Input
                    type="number"
                    min="1"
                    max="365"
                    error={fieldErrors['booking.maxStayNights']}
                    value={bookingForm.maxStayNights}
                    onChange={(e) => {
                      setBookingForm((f) => ({ ...f, maxStayNights: e.target.value }));
                      setIsDirty(true);
                    }}
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <Button type="submit" loading={savingSection} data-testid="save-booking-btn">
                  Save Booking Settings
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      ),
    },
    {
      id: 'security',
      label: 'Security',
      content: (
        <Card>
          <CardHeader
            title="Authentication & Session Security"
            subtitle="Password minimums, idle timeout, account lockout, and executive 2FA."
          />
          <CardBody>
            <form onSubmit={handleSaveSecurity} className="space-y-5">
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <Input
                  label="Minimum Password Length"
                  type="number"
                  min="8"
                  max="64"
                  error={fieldErrors['auth.passwordMinLength']}
                  value={securityForm.passwordMinLength}
                  onChange={(e) => {
                    setSecurityForm((f) => ({ ...f, passwordMinLength: e.target.value }));
                    setIsDirty(true);
                  }}
                />
                <Input
                  label="Session Idle Timeout (minutes)"
                  type="number"
                  min="5"
                  max="240"
                  error={fieldErrors['auth.sessionIdleMinutes']}
                  value={securityForm.sessionIdleMinutes}
                  onChange={(e) => {
                    setSecurityForm((f) => ({ ...f, sessionIdleMinutes: e.target.value }));
                    setIsDirty(true);
                  }}
                />
                <Input
                  label="Failed Login Lockout Threshold"
                  type="number"
                  min="3"
                  max="15"
                  error={fieldErrors['auth.lockoutThreshold']}
                  value={securityForm.lockoutThreshold}
                  onChange={(e) => {
                    setSecurityForm((f) => ({ ...f, lockoutThreshold: e.target.value }));
                    setIsDirty(true);
                  }}
                />
                <Input
                  label="Lockout Duration (minutes)"
                  type="number"
                  min="5"
                  max="120"
                  error={fieldErrors['auth.lockoutDurationMinutes']}
                  value={securityForm.lockoutDurationMinutes}
                  onChange={(e) => {
                    setSecurityForm((f) => ({ ...f, lockoutDurationMinutes: e.target.value }));
                    setIsDirty(true);
                  }}
                />
              </div>

              <div className="rounded-[var(--radius-control)] border border-line bg-ivory p-4">
                <Switch
                  label="Enforce Two-Factor Authentication for Super Admin & Branch Managers"
                  description="Requires an email one-time code after password verification."
                  checked={securityForm.enforceAdmin2FA}
                  onChange={(val) => {
                    setSecurityForm((f) => ({ ...f, enforceAdmin2FA: val }));
                    setIsDirty(true);
                  }}
                />
              </div>

              <div className="flex justify-end">
                <Button type="submit" loading={savingSection} data-testid="save-security-btn">
                  Save Security Settings
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      ),
    },
    {
      id: 'master-data',
      label: 'Master Data',
      content: <MasterDataTab targetBranchId={targetBranchId} isSuperAdmin={isSuperAdmin} />,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="System & Property Settings"
        subtitle="Manage global hospitality defaults, branch overrides, taxes, policies, and master catalogues."
      />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-line bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium uppercase tracking-wider text-muted">
            Active Scope:
          </span>
          <Badge variant={effectiveScope === 'branch' ? 'gold' : 'info'}>
            {effectiveScope === 'branch' ? 'Branch Override' : 'Global Defaults'}
          </Badge>
          {isDirty && <Badge variant="warning">Unsaved changes</Badge>}
        </div>

        {isSuperAdmin && (
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant={scopeMode === 'global' ? 'primary' : 'secondary'}
              onClick={() => setScopeMode('global')}
            >
              Global Defaults
            </Button>
            <Button
              size="sm"
              variant={scopeMode === 'branch' ? 'primary' : 'secondary'}
              disabled={!selectedBranchId}
              title={
                selectedBranchId
                  ? 'Edit overrides for the selected branch'
                  : 'Select a branch in the top bar first'
              }
              onClick={() => setScopeMode('branch')}
            >
              Branch Override
            </Button>
          </div>
        )}
      </div>

      <Tabs tabs={tabs} activeId={activeTab} onChange={handleTabChange} />

      <ConfirmDialog
        open={Boolean(pendingTab)}
        onClose={() => setPendingTab(null)}
        onConfirm={confirmDiscardAndSwitch}
        title="Discard unsaved changes?"
        description="You have unsaved changes on this settings tab. Switching tabs now will discard your edits."
        confirmLabel="Discard & Switch"
        cancelLabel="Keep Editing"
        variant="danger"
      />
    </div>
  );
}
