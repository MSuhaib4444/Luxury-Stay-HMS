import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, ShieldCheck, Smartphone, Trash2, UserCheck } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  ErrorState,
  Input,
  Select,
  Skeleton,
  toast,
} from '../../../shared/components/index.js';
import { http } from '../../../shared/api/http.js';
import { Reveal } from '../../../shared/motion/index.js';
import { notificationsApi } from '../../notifications/api/notificationsApi.js';
import { PreferencesTab } from '../../notifications/components/PreferencesTab.jsx';
import { portalApi } from '../api/portalApi.js';

export function PortalProfilePage() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    phone: '',
    nationality: '',
    dateOfBirth: '',
    bedType: '',
    floorPreference: '',
    pillowType: '',
    quietRoom: false,
    smoking: false,
    dietary: '',
    occasions: '',
    notes: '',
    marketingEmail: false,
    smsUpdates: false,
  });
  const [savingProfile, setSavingProfile] = useState(false);

  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });
  const [savingPw, setSavingPw] = useState(false);
  const [toggling2FA, setToggling2FA] = useState(false);

  const profileQuery = useQuery({
    queryKey: ['portal-profile'],
    queryFn: () => portalApi.getProfile(),
  });

  const sessionsQuery = useQuery({
    queryKey: ['portal-auth-sessions'],
    queryFn: async () => {
      const res = await http.get('/auth/sessions');
      return res.data.data;
    },
  });

  const notifPrefsQuery = useQuery({
    queryKey: ['portal-notification-prefs'],
    queryFn: () => notificationsApi.getPreferences(),
  });

  useEffect(() => {
    const p = profileQuery.data?.profile;
    if (!p) return;
    setForm({
      firstName: p.firstName || '',
      lastName: p.lastName || '',
      phone: p.phone || '',
      nationality: p.nationality || '',
      dateOfBirth: p.dateOfBirth ? String(p.dateOfBirth).slice(0, 10) : '',
      bedType: p.preferences?.bedType || '',
      floorPreference: p.preferences?.floorPreference || '',
      pillowType: p.preferences?.pillowType || '',
      quietRoom: Boolean(p.preferences?.quietRoom),
      smoking: Boolean(p.preferences?.smoking),
      dietary: p.preferences?.dietary || '',
      occasions: p.preferences?.occasions || '',
      notes: p.preferences?.notes || '',
      marketingEmail: Boolean(p.consents?.marketingEmail),
      smsUpdates: Boolean(p.consents?.smsUpdates),
    });
  }, [profileQuery.data]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await portalApi.updateProfile({
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        phone: form.phone.trim(),
        nationality: form.nationality.trim(),
        dateOfBirth: form.dateOfBirth || null,
        preferences: {
          bedType: form.bedType,
          floorPreference: form.floorPreference,
          pillowType: form.pillowType,
          quietRoom: form.quietRoom,
          smoking: form.smoking,
          dietary: form.dietary,
          occasions: form.occasions,
          notes: form.notes,
        },
        consents: {
          marketingEmail: form.marketingEmail,
          smsUpdates: form.smsUpdates,
        },
      });
      toast.success('Profile and stay preferences saved');
      profileQuery.refetch();
      queryClient.invalidateQueries({ queryKey: ['portal-dashboard'] });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to save profile');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setSavingPw(true);
    try {
      await http.post('/auth/change-password', pwForm);
      toast.success('Password updated successfully');
      setPwForm({ currentPassword: '', newPassword: '' });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to update password');
    } finally {
      setSavingPw(false);
    }
  };

  const handleToggle2FA = async () => {
    const enabled = Boolean(profileQuery.data?.profile?.twoFactorEnabled);
    setToggling2FA(true);
    try {
      await http.post(enabled ? '/auth/2fa/disable' : '/auth/2fa/enable');
      toast.success(
        enabled ? 'Two-factor email verification disabled' : 'Two-factor email verification enabled'
      );
      profileQuery.refetch();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to update 2FA setting');
    } finally {
      setToggling2FA(false);
    }
  };

  const handleRevokeSession = async (familyId) => {
    try {
      await http.delete(`/auth/sessions/${familyId}`);
      toast.success('Session revoked');
      sessionsQuery.refetch();
    } catch {
      toast.error('Unable to revoke session');
    }
  };

  if (profileQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (profileQuery.isError || !profileQuery.data) {
    return (
      <ErrorState
        title="Unable to load profile"
        description="Please retry retrieving your account preferences."
        onRetry={profileQuery.refetch}
      />
    );
  }

  const profile = profileQuery.data.profile;
  const sessions = sessionsQuery.data?.sessions || sessionsQuery.data?.items || [];

  return (
    <div className="space-y-8" data-testid="portal-profile-page">
      <Reveal className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold">
            Account & Sanctuary Settings
          </span>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Profile & Security</h1>
          <p className="mt-1 text-sm text-slate">
            Personalise every stay preference, manage consents, and keep your sign-in sessions
            secure.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {profile.idDocument?.maskedNumber && (
            <Badge variant="success">
              <UserCheck className="mr-1 h-3.5 w-3.5" strokeWidth={1.5} />
              ID Verified ({profile.idDocument.type} {profile.idDocument.maskedNumber})
            </Badge>
          )}
          <Link to="/portal/privacy">
            <Button size="sm" variant="secondary">
              Privacy &amp; GDPR Centre
            </Button>
          </Link>
        </div>
      </Reveal>

      <form onSubmit={handleSaveProfile} className="space-y-6">
        <Card>
          <CardHeader title="Personal Details & Suite Preferences" />
          <CardBody className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="First Name"
              required
              value={form.firstName}
              onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))}
              data-testid="profile-first-name"
            />
            <Input
              label="Last Name"
              required
              value={form.lastName}
              onChange={(e) => setForm((f) => ({ ...f, lastName: e.target.value }))}
            />
            <Input label="Email Address" value={profile.email} disabled />
            <Input
              label="Mobile Phone"
              value={form.phone}
              onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
            />
            <Input
              label="Nationality"
              value={form.nationality}
              onChange={(e) => setForm((f) => ({ ...f, nationality: e.target.value }))}
            />
            <Input
              label="Date of Birth"
              type="date"
              value={form.dateOfBirth}
              onChange={(e) => setForm((f) => ({ ...f, dateOfBirth: e.target.value }))}
            />

            <Select
              label="Preferred Bed"
              value={form.bedType}
              onChange={(e) => setForm((f) => ({ ...f, bedType: e.target.value }))}
              options={[
                { value: '', label: 'No preference' },
                { value: 'King', label: 'King' },
                { value: 'Queen', label: 'Queen' },
                { value: 'Twin', label: 'Two Twins' },
              ]}
            />
            <Select
              label="Floor Preference"
              value={form.floorPreference}
              onChange={(e) => setForm((f) => ({ ...f, floorPreference: e.target.value }))}
              options={[
                { value: '', label: 'No preference' },
                { value: 'High', label: 'High Floor' },
                { value: 'Mid', label: 'Mid Floor' },
                { value: 'Low', label: 'Lower Floor' },
              ]}
            />
            <Input
              label="Dietary Preferences"
              value={form.dietary}
              onChange={(e) => setForm((f) => ({ ...f, dietary: e.target.value }))}
            />
            <Input
              label="Celebration / Occasion Dates"
              placeholder="e.g. Anniversary October 14"
              value={form.occasions}
              onChange={(e) => setForm((f) => ({ ...f, occasions: e.target.value }))}
            />
            <div className="space-y-2 sm:col-span-2">
              <Checkbox
                label="Prefer a quiet sanctuary away from elevators"
                checked={form.quietRoom}
                onChange={(e) => setForm((f) => ({ ...f, quietRoom: e.target.checked }))}
              />
              <Checkbox
                label="Receive curated seasonal offers & private member previews by email"
                checked={form.marketingEmail}
                onChange={(e) => setForm((f) => ({ ...f, marketingEmail: e.target.checked }))}
              />
              <Checkbox
                label="Receive arrival and chauffeur SMS updates"
                checked={form.smsUpdates}
                onChange={(e) => setForm((f) => ({ ...f, smsUpdates: e.target.checked }))}
              />
            </div>

            <div className="sm:col-span-2">
              <Button type="submit" loading={savingProfile} data-testid="profile-save-btn">
                Save Profile & Preferences
              </Button>
            </div>
          </CardBody>
        </Card>
      </form>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Password & Two-Factor Security" />
          <CardBody className="space-y-5">
            <div className="flex items-center justify-between rounded border border-line bg-ivory p-3.5">
              <div className="flex items-center gap-3">
                <ShieldCheck className="h-5 w-5 text-gold" strokeWidth={1.5} />
                <div>
                  <p className="text-sm font-medium text-ink">Email Two-Factor Verification</p>
                  <p className="text-xs text-slate">
                    {profile.twoFactorEnabled
                      ? 'Active on sign-in from new sessions'
                      : 'Add a one-time email verification code on login'}
                  </p>
                </div>
              </div>
              <Button
                size="sm"
                variant="secondary"
                loading={toggling2FA}
                onClick={handleToggle2FA}
                data-testid="toggle-2fa-btn"
              >
                {profile.twoFactorEnabled ? 'Disable' : 'Enable'}
              </Button>
            </div>

            <form onSubmit={handleChangePassword} className="space-y-3 border-t border-line pt-4">
              <Input
                label="Current Password"
                type="password"
                required
                value={pwForm.currentPassword}
                onChange={(e) => setPwForm((p) => ({ ...p, currentPassword: e.target.value }))}
              />
              <Input
                label="New Password"
                type="password"
                required
                value={pwForm.newPassword}
                onChange={(e) => setPwForm((p) => ({ ...p, newPassword: e.target.value }))}
              />
              <Button
                type="submit"
                size="sm"
                leftIcon={<KeyRound className="h-4 w-4" strokeWidth={1.5} />}
                loading={savingPw}
              >
                Update Password
              </Button>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Active Sign-In Sessions" subtitle="Signed-in browsers and devices" />
          <CardBody className="space-y-3">
            {sessions.length === 0 ? (
              <p className="text-sm text-muted">Current browser session active.</p>
            ) : (
              sessions.map((s) => (
                <div
                  key={s.familyId || s._id}
                  className="flex items-center justify-between gap-2 rounded border border-line bg-ivory p-3 text-xs"
                >
                  <div className="flex items-start gap-2.5">
                    <Smartphone className="mt-0.5 h-4 w-4 text-gold" strokeWidth={1.5} />
                    <div>
                      <p className="font-medium text-ink">
                        {s.userAgent?.slice(0, 48) || 'Authenticated Browser'}
                      </p>
                      <p className="text-muted">
                        IP {s.ipAddress || 'Current session'} ·{' '}
                        {s.lastUsedAt ? new Date(s.lastUsedAt).toLocaleDateString() : 'Active'}
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    leftIcon={<Trash2 className="h-4 w-4" strokeWidth={1.5} />}
                    onClick={() => handleRevokeSession(s.familyId || s._id)}
                  >
                    Revoke
                  </Button>
                </div>
              ))
            )}
          </CardBody>
        </Card>
      </div>

      <PreferencesTab
        preferences={notifPrefsQuery.data}
        isLoading={notifPrefsQuery.isLoading}
        onSaved={() => notifPrefsQuery.refetch()}
      />
    </div>
  );
}
