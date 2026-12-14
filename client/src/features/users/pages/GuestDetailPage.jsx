import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Eye, EyeOff, Flag, GitMerge } from 'lucide-react';
import {
  Badge,
  Button,
  Can,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  PageHeader,
  Skeleton,
  StatusPill,
  Switch,
  Tabs,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { formatDate } from '../../../shared/utils/format.js';
import { usersApi } from '../api/usersApi.js';
import { GuestFormDrawer } from '../components/GuestFormDrawer.jsx';
import { MergeGuestsModal } from '../components/MergeGuestsModal.jsx';

export default function GuestDetailPage() {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState('profile');
  const [editOpen, setEditOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);

  const [revealOpen, setRevealOpen] = useState(false);
  const [revealReason, setRevealReason] = useState('');
  const [revealing, setRevealing] = useState(false);
  const [revealedIdNumber, setRevealedIdNumber] = useState('');

  const [dnrOpen, setDnrOpen] = useState(false);
  const [dnrReason, setDnrReason] = useState('');
  const [savingDnr, setSavingDnr] = useState(false);

  const [prefs, setPrefs] = useState({
    floorPreference: '',
    bedType: '',
    pillowType: '',
    language: 'English',
    smoking: false,
    quietRoom: false,
    dietaryText: '',
    occasionsText: '',
    notes: '',
  });
  const [savingPrefs, setSavingPrefs] = useState(false);

  const [newNote, setNewNote] = useState('');
  const [addingNote, setAddingNote] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['guest-detail', id],
    queryFn: () => usersApi.getGuest(id),
  });

  const guest = data?.guest;
  const stays = data?.stays || [];

  useEffect(() => {
    if (!guest) return;
    setPrefs({
      floorPreference: guest.preferences?.floorPreference || '',
      bedType: guest.preferences?.bedType || '',
      pillowType: guest.preferences?.pillowType || '',
      language: guest.preferences?.language || 'English',
      smoking: Boolean(guest.preferences?.smoking),
      quietRoom: Boolean(guest.preferences?.quietRoom),
      dietaryText: (guest.preferences?.dietary || []).join(', '),
      occasionsText: (guest.preferences?.occasions || []).join(', '),
      notes: guest.preferences?.notes || '',
    });
  }, [guest]);

  const refreshGuest = () => {
    queryClient.invalidateQueries({ queryKey: ['guest-detail', id] });
    queryClient.invalidateQueries({ queryKey: ['guests-list'] });
  };

  const handleRevealId = async (e) => {
    e.preventDefault();
    if (revealReason.trim().length < 5) {
      toast.error('Please enter a reason of at least 5 characters.');
      return;
    }
    setRevealing(true);
    try {
      const res = await usersApi.revealGuestId(id, revealReason.trim());
      setRevealedIdNumber(res.idDocument.fullNumber || 'Unavailable');
      setRevealOpen(false);
      setRevealReason('');
      toast.success('Full ID number revealed and logged');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to reveal ID');
    } finally {
      setRevealing(false);
    }
  };

  const handleSaveDnr = async () => {
    const nextDnr = !guest.doNotRent;
    if (nextDnr && !dnrReason.trim()) {
      toast.error('Please specify a reason for the do-not-rent flag.');
      return;
    }
    setSavingDnr(true);
    try {
      await usersApi.updateGuest(id, {
        doNotRent: nextDnr,
        doNotRentReason: nextDnr ? dnrReason.trim() : '',
      });
      toast.success(nextDnr ? 'Guest flagged as Do-Not-Rent' : 'Do-Not-Rent flag cleared');
      setDnrOpen(false);
      setDnrReason('');
      refreshGuest();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to update flag');
    } finally {
      setSavingDnr(false);
    }
  };

  const handleSavePrefs = async (e) => {
    e.preventDefault();
    setSavingPrefs(true);
    try {
      await usersApi.updateGuest(id, {
        preferences: {
          floorPreference: prefs.floorPreference,
          bedType: prefs.bedType,
          pillowType: prefs.pillowType,
          language: prefs.language,
          smoking: prefs.smoking,
          quietRoom: prefs.quietRoom,
          dietary: prefs.dietaryText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          occasions: prefs.occasionsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          notes: prefs.notes,
        },
      });
      toast.success('Guest preferences saved');
      refreshGuest();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to save preferences');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleAddNote = async (e) => {
    e.preventDefault();
    if (!newNote.trim()) return;
    setAddingNote(true);
    try {
      await usersApi.addGuestNote(id, newNote.trim());
      setNewNote('');
      toast.success('Staff note recorded');
      refreshGuest();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to add note');
    } finally {
      setAddingNote(false);
    }
  };

  const handleExport = async () => {
    try {
      const exported = await usersApi.exportGuest(id);
      const blob = new Blob([JSON.stringify(exported, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `guest-${guest.firstName}-${guest.lastName}.json`.toLowerCase();
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Guest data exported');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Export failed');
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-14 w-1/2" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (isError || !guest) {
    return <ErrorState title="Unable to load guest profile" onRetry={refetch} />;
  }

  const fullName = `${guest.firstName} ${guest.lastName}`;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Guest Profile"
        title={fullName}
        subtitle={guest.email || guest.phone || 'Walk-in Guest'}
        breadcrumbs={[
          { label: 'Console', to: '/console/dashboard' },
          { label: 'Guests', to: '/console/guests' },
          { label: fullName },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {(guest.isVip || guest.vipTier !== 'None') && (
              <Badge variant="gold">{guest.vipTier !== 'None' ? guest.vipTier : 'VIP'}</Badge>
            )}
            {guest.doNotRent && <StatusPill status="Cancelled" label="Do Not Rent" />}
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Download className="h-4 w-4" strokeWidth={1.5} />}
              onClick={handleExport}
            >
              Export Data
            </Button>
            <Can permission="guests.merge">
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<GitMerge className="h-4 w-4" strokeWidth={1.5} />}
                onClick={() => setMergeOpen(true)}
              >
                Merge Duplicates
              </Button>
            </Can>
            <Can permission="guests.write">
              <Button variant="secondary" size="sm" onClick={() => setEditOpen(true)}>
                Edit Profile
              </Button>
            </Can>
            <Can permission="guests.manage_dnr">
              <Button
                variant={guest.doNotRent ? 'secondary' : 'danger'}
                size="sm"
                leftIcon={<Flag className="h-4 w-4" strokeWidth={1.5} />}
                onClick={() => setDnrOpen(true)}
              >
                {guest.doNotRent ? 'Clear DNR Flag' : 'Flag Do-Not-Rent'}
              </Button>
            </Can>
          </div>
        }
      />

      {guest.doNotRent && (
        <div
          role="alert"
          className="rounded-[var(--radius-card)] border border-danger/35 bg-danger/10 px-4 py-3 text-sm text-danger"
        >
          <strong>Do-Not-Rent Active:</strong> {guest.doNotRentReason || 'Flagged by management'}
        </div>
      )}

      <Tabs
        activeId={activeTab}
        onChange={setActiveTab}
        tabs={[
          {
            id: 'profile',
            label: 'Profile',
            content: (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader title="Personal Details" />
                  <CardBody>
                    <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                      <div>
                        <dt className="text-xs uppercase tracking-wider text-muted">Full Name</dt>
                        <dd className="mt-1 font-medium text-ink">{fullName}</dd>
                      </div>
                      <div>
                        <dt className="text-xs uppercase tracking-wider text-muted">Email</dt>
                        <dd className="mt-1 text-ink">{guest.email || '—'}</dd>
                      </div>
                      <div>
                        <dt className="text-xs uppercase tracking-wider text-muted">Phone</dt>
                        <dd className="mt-1 text-ink">{guest.phone || '—'}</dd>
                      </div>
                      <div>
                        <dt className="text-xs uppercase tracking-wider text-muted">Nationality</dt>
                        <dd className="mt-1 text-ink">{guest.nationality || '—'}</dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="text-xs uppercase tracking-wider text-muted">Tags</dt>
                        <dd className="mt-1.5 flex flex-wrap gap-1.5">
                          {guest.tags?.length
                            ? guest.tags.map((t) => <Badge key={t}>{t}</Badge>)
                            : '—'}
                        </dd>
                      </div>
                    </dl>
                  </CardBody>
                </Card>

                <Card>
                  <CardHeader
                    title="Identity Document"
                    subtitle="Masked by default for guest privacy."
                  />
                  <CardBody className="space-y-4 text-sm">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <span className="text-xs uppercase tracking-wider text-muted">Type</span>
                        <p className="mt-1 text-ink">{guest.idDocument?.type || '—'}</p>
                      </div>
                      <div>
                        <span className="text-xs uppercase tracking-wider text-muted">Country</span>
                        <p className="mt-1 text-ink">{guest.idDocument?.country || '—'}</p>
                      </div>
                      <div className="col-span-2">
                        <span className="text-xs uppercase tracking-wider text-muted">
                          Document Number
                        </span>
                        <p
                          className="tabular-nums mt-1 font-medium text-ink"
                          data-testid="guest-id-display"
                        >
                          {revealedIdNumber || guest.idDocument?.maskedNumber || '—'}
                        </p>
                      </div>
                    </div>

                    {guest.idDocument?.maskedNumber && (
                      <Can permission="guests.reveal_id">
                        {revealedIdNumber ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            leftIcon={<EyeOff className="h-4 w-4" strokeWidth={1.5} />}
                            onClick={() => setRevealedIdNumber('')}
                          >
                            Mask ID Number
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="secondary"
                            leftIcon={<Eye className="h-4 w-4" strokeWidth={1.5} />}
                            onClick={() => setRevealOpen(true)}
                            data-testid="reveal-id-btn"
                          >
                            Reveal Full ID
                          </Button>
                        )}
                      </Can>
                    )}
                  </CardBody>
                </Card>
              </div>
            ),
          },
          {
            id: 'preferences',
            label: 'Preferences',
            content: (
              <Card>
                <CardHeader title="Stay Preferences" />
                <CardBody>
                  <form onSubmit={handleSavePrefs} className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <Input
                        label="Floor Preference"
                        placeholder="e.g. High floor, quiet wing"
                        value={prefs.floorPreference}
                        onChange={(e) =>
                          setPrefs((p) => ({ ...p, floorPreference: e.target.value }))
                        }
                      />
                      <Input
                        label="Bed Configuration"
                        placeholder="e.g. California King"
                        value={prefs.bedType}
                        onChange={(e) => setPrefs((p) => ({ ...p, bedType: e.target.value }))}
                      />
                      <Input
                        label="Pillow Type"
                        placeholder="e.g. Hypoallergenic feather-free"
                        value={prefs.pillowType}
                        onChange={(e) => setPrefs((p) => ({ ...p, pillowType: e.target.value }))}
                      />
                      <Input
                        label="Preferred Language"
                        value={prefs.language}
                        onChange={(e) => setPrefs((p) => ({ ...p, language: e.target.value }))}
                      />
                      <Input
                        label="Dietary Requirements (comma-separated)"
                        placeholder="Gluten-free, Vegetarian"
                        value={prefs.dietaryText}
                        onChange={(e) => setPrefs((p) => ({ ...p, dietaryText: e.target.value }))}
                      />
                      <Input
                        label="Special Occasions (comma-separated)"
                        placeholder="Anniversary, Birthday"
                        value={prefs.occasionsText}
                        onChange={(e) => setPrefs((p) => ({ ...p, occasionsText: e.target.value }))}
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <Switch
                        label="Quiet Room Requested"
                        checked={prefs.quietRoom}
                        onChange={(v) => setPrefs((p) => ({ ...p, quietRoom: v }))}
                      />
                      <Switch
                        label="Smoking Room Requested"
                        checked={prefs.smoking}
                        onChange={(v) => setPrefs((p) => ({ ...p, smoking: v }))}
                      />
                    </div>
                    <Textarea
                      label="Additional Preference Notes"
                      rows={3}
                      value={prefs.notes}
                      onChange={(e) => setPrefs((p) => ({ ...p, notes: e.target.value }))}
                    />
                    <Can permission="guests.write">
                      <Button type="submit" loading={savingPrefs}>
                        Save Preferences
                      </Button>
                    </Can>
                  </form>
                </CardBody>
              </Card>
            ),
          },
          {
            id: 'stays',
            label: 'Stays',
            content: (
              <Card>
                <CardHeader title="Stay History" />
                <CardBody>
                  {stays.length === 0 ? (
                    <EmptyState
                      title="No stays recorded yet"
                      description="Confirmed reservations and completed stays will appear here."
                    />
                  ) : (
                    <ul className="divide-y divide-line text-sm">
                      {stays.map((s) => (
                        <li key={s._id} className="flex items-center justify-between gap-4 py-3">
                          <div>
                            <p className="font-medium text-ink">
                              {s.reference} &middot; {s.branch?.name || 'Branch'}
                            </p>
                            <p className="tabular-nums text-xs text-muted">
                              {formatDate(s.checkIn)} — {formatDate(s.checkOut)} ({s.nights} nights)
                            </p>
                          </div>
                          <StatusPill status={s.status} />
                        </li>
                      ))}
                    </ul>
                  )}
                </CardBody>
              </Card>
            ),
          },
          {
            id: 'notes',
            label: 'Notes',
            content: (
              <div className="space-y-6">
                <Can permission="guests.write">
                  <Card>
                    <CardHeader title="Add Private Staff Note" />
                    <CardBody>
                      <form onSubmit={handleAddNote} className="space-y-3">
                        <Textarea
                          label="Internal Note"
                          rows={3}
                          placeholder="Visible to hotel staff only..."
                          value={newNote}
                          onChange={(e) => setNewNote(e.target.value)}
                        />
                        <Button type="submit" loading={addingNote}>
                          Add Staff Note
                        </Button>
                      </form>
                    </CardBody>
                  </Card>
                </Can>

                <Card>
                  <CardHeader title="Staff Notes History" />
                  <CardBody>
                    {!guest.staffNotes?.length ? (
                      <EmptyState
                        title="No staff notes yet"
                        description="Concierge and front-desk observations will be listed here."
                      />
                    ) : (
                      <ul className="divide-y divide-line text-sm">
                        {[...guest.staffNotes].reverse().map((note) => (
                          <li key={note._id} className="py-3">
                            <p className="text-ink">{note.note}</p>
                            <p className="mt-1 text-xs text-muted">
                              {note.author
                                ? `${note.author.firstName} ${note.author.lastName}`
                                : 'Staff'}{' '}
                              &middot; {formatDate(note.createdAt, 'MMM d, yyyy HH:mm')}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </CardBody>
                </Card>
              </div>
            ),
          },
        ]}
      />

      <GuestFormDrawer
        open={editOpen}
        onClose={() => setEditOpen(false)}
        initialGuest={guest}
        onSaved={refreshGuest}
      />

      <MergeGuestsModal
        open={mergeOpen}
        onClose={() => setMergeOpen(false)}
        initialGuestId={id}
        onMerged={refreshGuest}
      />

      <Modal
        open={revealOpen}
        onClose={() => setRevealOpen(false)}
        title="Reveal Full ID Document"
        subtitle="Access is audited with your name, timestamp, and stated reason."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRevealOpen(false)} disabled={revealing}>
              Cancel
            </Button>
            <Button type="submit" form="reveal-id-form" loading={revealing}>
              Reveal &amp; Audit
            </Button>
          </>
        }
      >
        <form id="reveal-id-form" onSubmit={handleRevealId} className="space-y-4">
          <Input
            label="Reason for viewing unmasked ID"
            placeholder="e.g. Passport verification at front desk"
            required
            value={revealReason}
            onChange={(e) => setRevealReason(e.target.value)}
            data-testid="reveal-reason-input"
          />
        </form>
      </Modal>

      <Modal
        open={dnrOpen}
        onClose={() => setDnrOpen(false)}
        title={guest.doNotRent ? 'Clear Do-Not-Rent Flag' : 'Flag Guest as Do-Not-Rent'}
        subtitle="Restricted to management roles and recorded in the audit trail."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDnrOpen(false)} disabled={savingDnr}>
              Cancel
            </Button>
            <Button
              variant={guest.doNotRent ? 'primary' : 'danger'}
              onClick={handleSaveDnr}
              loading={savingDnr}
            >
              {guest.doNotRent ? 'Clear Flag' : 'Confirm Flag'}
            </Button>
          </>
        }
      >
        {guest.doNotRent ? (
          <p className="text-sm text-slate">
            Are you sure you want to remove the Do-Not-Rent restriction for {fullName}?
          </p>
        ) : (
          <Textarea
            label="Reason for restriction"
            required
            rows={3}
            placeholder="State incident or billing reason..."
            value={dnrReason}
            onChange={(e) => setDnrReason(e.target.value)}
          />
        )}
      </Modal>
    </div>
  );
}
