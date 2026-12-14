import { useState } from 'react';
import { format } from 'date-fns';
import { Megaphone, Plus, Trash2 } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  Input,
  Modal,
  Select,
  Skeleton,
  Switch,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { notificationsApi } from '../api/notificationsApi.js';

export function AnnouncementsTab({ announcements = [], branchId, isLoading, onRefresh }) {
  const [openCreate, setOpenCreate] = useState(false);
  const [form, setForm] = useState({
    title: '',
    message: '',
    audience: 'AllStaff',
    targetRolesText: '',
    severity: 'Info',
    endsAt: '',
    showBanner: true,
    isPinned: false,
  });
  const [busy, setBusy] = useState(false);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.message.trim()) {
      toast.error('Title and message are required');
      return;
    }
    setBusy(true);
    try {
      const targetRoles = form.targetRolesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await notificationsApi.createAnnouncement({
        branchId,
        title: form.title.trim(),
        message: form.message.trim(),
        audience: form.audience,
        targetRoles,
        severity: form.severity,
        showBanner: form.showBanner,
        isPinned: form.isPinned,
        endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null,
      });
      toast.success('Announcement broadcast published');
      setOpenCreate(false);
      setForm({
        title: '',
        message: '',
        audience: 'AllStaff',
        targetRolesText: '',
        severity: 'Info',
        endsAt: '',
        showBanner: true,
        isPinned: false,
      });
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to publish announcement');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await notificationsApi.deleteAnnouncement(id);
      toast.success('Announcement deleted');
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to delete announcement');
    }
  };

  return (
    <div className="space-y-4" data-testid="announcements-tab">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-serif text-xl font-medium text-ink">Broadcast Announcements</h3>
          <p className="text-xs text-slate">
            Displayed as banners and delivered into recipients&apos; notification centres.
          </p>
        </div>
        <Button
          type="button"
          onClick={() => setOpenCreate(true)}
          data-testid="announcement-new-btn"
        >
          <Plus className="h-4 w-4" /> New Announcement
        </Button>
      </div>

      {isLoading ? (
        <div className="space-y-2.5">
          {[1, 2].map((n) => (
            <Skeleton key={n} className="h-24 w-full" />
          ))}
        </div>
      ) : announcements.length === 0 ? (
        <EmptyState
          icon={Megaphone}
          title="No announcements yet"
          description="Publish shift briefings, maintenance advisories, or guest concierge updates."
        />
      ) : (
        <div className="space-y-3">
          {announcements.map((a) => {
            const expired = a.endsAt && new Date(a.endsAt) < new Date();
            return (
              <Card key={a._id} data-testid={`announcement-row-${a._id}`}>
                <CardBody className="flex flex-wrap items-start justify-between gap-4 p-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-ink">{a.title}</span>
                      <Badge
                        variant={
                          a.severity === 'Critical'
                            ? 'danger'
                            : a.severity === 'Warning'
                              ? 'warning'
                              : 'gold'
                        }
                      >
                        {a.severity}
                      </Badge>
                      <Badge variant="neutral">{a.audience}</Badge>
                      {a.targetRoles?.length > 0 && (
                        <Badge variant="info">{a.targetRoles.join(', ')}</Badge>
                      )}
                      {expired && <Badge variant="neutral">Expired</Badge>}
                    </div>
                    <p className="text-sm text-slate">{a.message}</p>
                    <p className="text-xs text-muted">
                      {a.branch?.name || 'All Branches'}
                      {a.endsAt
                        ? ` • Expires ${format(new Date(a.endsAt), 'MMM d, yyyy p')}`
                        : ' • No expiry'}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => handleDelete(a._id)}
                    aria-label="Delete announcement"
                  >
                    <Trash2 className="h-4 w-4 text-muted hover:text-danger" />
                  </Button>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={openCreate}
        onClose={() => setOpenCreate(false)}
        title="Publish Broadcast Announcement"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <Input
            label="Headline"
            required
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            placeholder="VIP Arrival Protocol - Marina Dubai"
            data-testid="announcement-title-input"
          />
          <Textarea
            label="Message"
            rows={3}
            required
            value={form.message}
            onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
            placeholder="Chauffeur arrival at 15:00; suite pre-inspected..."
            data-testid="announcement-message-input"
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Audience"
              value={form.audience}
              onChange={(e) => setForm((f) => ({ ...f, audience: e.target.value }))}
              options={[
                { value: 'AllStaff', label: 'All Staff' },
                { value: 'BranchStaff', label: 'Branch Staff Only' },
                { value: 'Guests', label: 'Signed-In Guests' },
                { value: 'All', label: 'Staff & Guests' },
              ]}
              data-testid="announcement-audience-select"
            />
            <Select
              label="Severity"
              value={form.severity}
              onChange={(e) => setForm((f) => ({ ...f, severity: e.target.value }))}
              options={[
                { value: 'Info', label: 'Informational' },
                { value: 'Warning', label: 'Advisory Warning' },
                { value: 'Critical', label: 'Critical Alert' },
              ]}
            />
          </div>
          <Input
            label="Specific Role Slugs (optional, comma-separated)"
            value={form.targetRolesText}
            onChange={(e) => setForm((f) => ({ ...f, targetRolesText: e.target.value }))}
            placeholder="receptionist, housekeeping-supervisor"
          />
          <Input
            label="Expiry Date & Time (optional)"
            type="datetime-local"
            value={form.endsAt}
            onChange={(e) => setForm((f) => ({ ...f, endsAt: e.target.value }))}
          />
          <div className="flex flex-wrap gap-6">
            <Switch
              label="Show Top Banner"
              checked={form.showBanner}
              onChange={(val) => setForm((f) => ({ ...f, showBanner: val }))}
            />
            <Switch
              label="Pin Announcement"
              checked={form.isPinned}
              onChange={(val) => setForm((f) => ({ ...f, isPinned: val }))}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setOpenCreate(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={busy} data-testid="announcement-submit-btn">
              Publish Broadcast
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
