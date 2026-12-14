import { useState } from 'react';
import { Camera } from 'lucide-react';
import { Button, Input, Select, Textarea, toast } from '../../../shared/components/index.js';
import { maintenanceApi } from '../api/maintenanceApi.js';

const CATEGORIES = ['General', 'Plumbing', 'Electrical', 'HVAC', 'Carpentry', 'IT', 'Safety'];
const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];

export function ReportIssueForm({
  mode = 'staff',
  branchId,
  bookingId = null,
  rooms = [],
  onSuccess,
  onCancel,
}) {
  const isGuest = mode === 'guest';
  const [form, setForm] = useState({
    roomId: rooms.length === 1 ? rooms[0]._id : '',
    location: '',
    category: 'General',
    priority: 'Medium',
    title: '',
    description: '',
    roomImpact: 'None',
    expectedReturnDate: '',
    files: [],
  });
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.description.trim()) {
      toast.error('Title and description are required');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        ...(branchId && !isGuest ? { branchId } : {}),
        ...(bookingId ? { bookingId } : {}),
        ...(form.roomId ? { roomId: form.roomId } : {}),
        location: form.location,
        category: form.category,
        priority: form.priority,
        title: form.title.trim(),
        description: form.description.trim(),
        ...(isGuest
          ? {}
          : {
              roomImpact: form.roomImpact,
              ...(form.expectedReturnDate ? { expectedReturnDate: form.expectedReturnDate } : {}),
            }),
        files: form.files,
      };
      const created = await maintenanceApi.createTicket(payload);
      toast.success(`Maintenance ticket ${created.ticketNumber} submitted`);
      await onSuccess?.(created);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to submit maintenance report');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4" data-testid="report-issue-form">
      <Input
        label="Issue Title"
        required
        placeholder="e.g. Air conditioning not cooling or bathroom faucet leaking"
        value={form.title}
        onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
        data-testid="maint-issue-title"
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Select
          label="Category"
          value={form.category}
          onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
          options={CATEGORIES.map((c) => ({ value: c, label: c }))}
          data-testid="maint-issue-category"
        />
        <Select
          label="Urgency"
          value={form.priority}
          onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))}
          options={PRIORITIES.map((p) => ({ value: p, label: p }))}
          data-testid="maint-issue-priority"
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {rooms.length > 0 && (
          <Select
            label={isGuest ? 'Room' : 'Room (optional for public areas)'}
            placeholder={isGuest ? 'Select your room' : 'Common area / facility'}
            value={form.roomId}
            onChange={(e) => setForm((f) => ({ ...f, roomId: e.target.value }))}
            options={rooms.map((r) => ({
              value: r._id,
              label: `Room ${r.roomNumber}${r.floor ? ` (Floor ${r.floor})` : ''}`,
            }))}
            data-testid="maint-issue-room"
          />
        )}
        {!isGuest && (
          <Input
            label="Area / Location"
            placeholder="e.g. Lobby Mezzanine, Spa Pool"
            value={form.location}
            onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
          />
        )}
      </div>

      {!isGuest && form.roomId && (
        <div className="grid grid-cols-1 gap-3 rounded-[var(--radius-input)] border border-line bg-ivory p-3 sm:grid-cols-2">
          <Select
            label="Room Operational Impact"
            value={form.roomImpact}
            onChange={(e) => setForm((f) => ({ ...f, roomImpact: e.target.value }))}
            options={[
              { value: 'None', label: 'None (remain sellable)' },
              { value: 'Maintenance', label: 'Set Room to Maintenance' },
              { value: 'Out of Order', label: 'Out of Order (create OOO block)' },
            ]}
            data-testid="maint-issue-impact"
          />
          {form.roomImpact !== 'None' && (
            <Input
              label="Expected Return Date"
              type="date"
              value={form.expectedReturnDate}
              onChange={(e) => setForm((f) => ({ ...f, expectedReturnDate: e.target.value }))}
              data-testid="maint-issue-return-date"
            />
          )}
        </div>
      )}

      <Textarea
        label="Detailed Description"
        required
        rows={3}
        placeholder="Provide clear details so engineering arrives with the right tools and parts"
        value={form.description}
        onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
        data-testid="maint-issue-description"
      />

      <div>
        <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-ink">
          <Camera className="h-3.5 w-3.5 text-gold" />
          Attach Photos (optional)
        </label>
        <input
          type="file"
          accept="image/*"
          multiple
          onChange={(e) => setForm((f) => ({ ...f, files: Array.from(e.target.files || []) }))}
          className="block w-full text-sm text-slate"
        />
      </div>

      <div className="flex justify-end gap-2 pt-2">
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" loading={submitting} data-testid="maint-issue-submit">
          Submit Maintenance Ticket
        </Button>
      </div>
    </form>
  );
}
