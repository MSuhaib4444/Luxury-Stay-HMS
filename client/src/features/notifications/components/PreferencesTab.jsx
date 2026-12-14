import { useEffect, useState } from 'react';
import { BellRing, Mail, MessageSquare, ShieldAlert } from 'lucide-react';
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  Input,
  Skeleton,
  Switch,
  toast,
} from '../../../shared/components/index.js';
import { notificationsApi } from '../api/notificationsApi.js';

const CATEGORY_META = [
  {
    key: 'Reservations',
    label: 'Reservations & Bookings',
    desc: 'New bookings, modifications, cancellations, and stay reminders',
  },
  {
    key: 'FrontDesk',
    label: 'Front Desk & Arrivals',
    desc: 'Arrivals due, late check-out requests, and scheduled wake-up calls',
  },
  {
    key: 'Housekeeping',
    label: 'Housekeeping',
    desc: 'Task assignments, priority cleanings, and room readiness updates',
  },
  {
    key: 'Maintenance',
    label: 'Engineering & Maintenance',
    desc: 'Ticket alerts, assignments, and SLA escalation notices',
  },
  {
    key: 'Finance',
    label: 'Billing & Accounting',
    desc: 'Refund approvals, final invoices, and unpaid folio flags',
  },
  {
    key: 'GuestServices',
    label: 'Guest Services & Concierge',
    desc: 'Room service, spa, laundry, and transfer updates',
  },
  {
    key: 'Feedback',
    label: 'Feedback & Reputation',
    desc: 'Post-stay reviews and guest rating follow-ups',
  },
  {
    key: 'System',
    label: 'System & Announcements',
    desc: 'Occupancy alerts and operational bulletin broadcasts',
  },
];

export function PreferencesTab({ preferences, isLoading, onSaved }) {
  const [categories, setCategories] = useState({});
  const [quietHours, setQuietHours] = useState({ enabled: false, start: '22:00', end: '07:00' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!preferences) return;
    setCategories(preferences.categories || {});
    setQuietHours(preferences.quietHours || { enabled: false, start: '22:00', end: '07:00' });
  }, [preferences]);

  if (isLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const toggle = (catKey, channelKey, value) => {
    setCategories((prev) => ({
      ...prev,
      [catKey]: {
        inApp: true,
        email: true,
        sms: false,
        ...(prev[catKey] || {}),
        [channelKey]: value,
      },
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await notificationsApi.updatePreferences({ categories, quietHours });
      toast.success('Notification preferences saved');
      onSaved?.(updated);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to save preferences');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6" data-testid="preferences-tab">
      <div className="flex items-start gap-3 rounded-[var(--radius-card)] border border-danger/35 bg-danger/5 p-4 text-sm text-ink">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-danger" strokeWidth={1.5} />
        <div>
          <p className="font-semibold">Critical Alerts Always Override Preferences</p>
          <p className="mt-0.5 text-xs text-slate">
            Safety, low guest rating complaints, SLA escalations, wake-up call dues, and high-value
            refund approvals cannot be muted so urgent operational actions are never missed.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader
          title="Delivery Channels by Category"
          subtitle="Choose how you receive non-critical operational updates"
        />
        <CardBody className="divide-y divide-line p-0">
          {CATEGORY_META.map((cat) => {
            const pref = categories[cat.key] || { inApp: true, email: true, sms: false };
            return (
              <div
                key={cat.key}
                data-testid={`pref-row-${cat.key}`}
                className="flex flex-col justify-between gap-4 px-5 py-4 md:flex-row md:items-center"
              >
                <div className="space-y-0.5">
                  <p className="font-medium text-ink">{cat.label}</p>
                  <p className="text-xs text-slate">{cat.desc}</p>
                </div>

                <div className="flex flex-wrap items-center gap-5">
                  <div className="flex items-center gap-2">
                    <BellRing className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                    <span className="text-xs text-slate">In-App</span>
                    <Switch
                      checked={Boolean(pref.inApp)}
                      onChange={(val) => toggle(cat.key, 'inApp', val)}
                      aria-label={`${cat.label} In-App`}
                      data-testid={`pref-${cat.key}-inApp`}
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <Mail className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                    <span className="text-xs text-slate">Email</span>
                    <Switch
                      checked={Boolean(pref.email)}
                      onChange={(val) => toggle(cat.key, 'email', val)}
                      aria-label={`${cat.label} Email`}
                      data-testid={`pref-${cat.key}-email`}
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <MessageSquare className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                    <span className="text-xs text-slate">SMS</span>
                    <Switch
                      checked={Boolean(pref.sms)}
                      onChange={(val) => toggle(cat.key, 'sms', val)}
                      aria-label={`${cat.label} SMS`}
                      data-testid={`pref-${cat.key}-sms`}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Quiet Hours Window"
          subtitle="Optional pause on non-critical mobile alerts during off-shift rest"
        />
        <CardBody className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <Switch
              label="Enable Quiet Hours"
              checked={Boolean(quietHours.enabled)}
              onChange={(val) => setQuietHours((q) => ({ ...q, enabled: val }))}
            />
            <Input
              label="From"
              type="time"
              value={quietHours.start || '22:00'}
              onChange={(e) => setQuietHours((q) => ({ ...q, start: e.target.value }))}
              disabled={!quietHours.enabled}
            />
            <Input
              label="Until"
              type="time"
              value={quietHours.end || '07:00'}
              onChange={(e) => setQuietHours((q) => ({ ...q, end: e.target.value }))}
              disabled={!quietHours.enabled}
            />
          </div>
          <div className="flex flex-col items-start gap-2.5 sm:flex-row sm:items-center sm:gap-3">
            <span className="text-xs text-muted">Critical alerts always bypass Quiet Hours.</span>
            <Button type="submit" loading={saving} data-testid="save-preferences-btn">
              Save Preferences
            </Button>
          </div>
        </CardBody>
      </Card>
    </form>
  );
}
