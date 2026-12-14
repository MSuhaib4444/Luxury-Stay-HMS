import { useState } from 'react';
import { CalendarClock, CheckCircle2, Clock, DollarSign, Wrench } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  Input,
  LuxuryBarChart,
  Modal,
  Select,
  StatTile,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { maintenanceApi } from '../api/maintenanceApi.js';

export function PreventiveSchedulesTab({
  schedules = [],
  rooms = [],
  branchId,
  canVerify = false,
  onRefresh,
}) {
  const [openAdd, setOpenAdd] = useState(false);
  const [form, setForm] = useState({
    title: '',
    category: 'HVAC',
    priority: 'Medium',
    frequencyDays: 30,
    roomId: '',
    location: '',
    description: '',
  });
  const [busy, setBusy] = useState(false);

  const handleCreate = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await maintenanceApi.createSchedule({
        branchId,
        ...form,
        roomId: form.roomId || null,
      });
      toast.success('Preventive schedule saved');
      setOpenAdd(false);
      setForm({
        title: '',
        category: 'HVAC',
        priority: 'Medium',
        frequencyDays: 30,
        roomId: '',
        location: '',
        description: '',
      });
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to save schedule');
    } finally {
      setBusy(false);
    }
  };

  const handleRunDue = async () => {
    setBusy(true);
    try {
      const res = await maintenanceApi.runDueSchedules({ branchId });
      toast.success(`Generated ${res.generatedCount} preventive maintenance ticket(s)`);
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Run failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4" data-testid="maint-schedules-tab">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate">
          Recurring engineering inspections (HVAC coil cleaning, fire extinguishers, elevator
          checks) generate tickets automatically on schedule.
        </p>
        {canVerify && (
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              loading={busy}
              onClick={handleRunDue}
              data-testid="maint-run-pm-btn"
            >
              Run Due Now
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => setOpenAdd(true)}
              data-testid="maint-add-pm-btn"
            >
              New Schedule
            </Button>
          </div>
        )}
      </div>

      {schedules.length === 0 ? (
        <Card>
          <CardBody className="py-10 text-center text-sm text-muted">
            No preventive maintenance schedules configured yet.
          </CardBody>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {schedules.map((s) => (
            <Card key={s._id}>
              <CardBody className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="font-medium text-ink flex items-center gap-1.5">
                      <CalendarClock className="h-4 w-4 text-gold" />
                      {s.title}
                    </h4>
                    <p className="text-xs text-slate">
                      {s.category} • Every {s.frequencyDays} day(s) •{' '}
                      {s.room?.roomNumber ? `Room ${s.room.roomNumber}` : s.location || 'Facility'}
                    </p>
                  </div>
                  <Badge variant={s.isActive ? 'gold' : 'neutral'}>
                    Next: {new Date(s.nextDueAt).toLocaleDateString()}
                  </Badge>
                </div>
                {s.description && <p className="text-sm text-slate">{s.description}</p>}
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      <Modal open={openAdd} onClose={() => setOpenAdd(false)} title="Create Preventive Schedule">
        <form onSubmit={handleCreate} className="space-y-4">
          <Input
            label="Task Title"
            required
            placeholder="e.g. Quarterly Chiller & AHU Servicing"
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            data-testid="maint-pm-title"
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Category"
              value={form.category}
              onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              options={[
                'HVAC',
                'Safety',
                'Plumbing',
                'Electrical',
                'Carpentry',
                'IT',
                'General',
              ].map((c) => ({ value: c, label: c }))}
            />
            <Input
              label="Repeat Every (days)"
              type="number"
              min="1"
              max="365"
              required
              value={form.frequencyDays}
              onChange={(e) => setForm((f) => ({ ...f, frequencyDays: Number(e.target.value) }))}
            />
          </div>
          <Select
            label="Target Room (optional)"
            placeholder="Facility-wide"
            value={form.roomId}
            onChange={(e) => setForm((f) => ({ ...f, roomId: e.target.value }))}
            options={rooms.map((r) => ({ value: r._id, label: `Room ${r.roomNumber}` }))}
          />
          <Input
            label="Location Note"
            placeholder="e.g. Roof Plant Room 2"
            value={form.location}
            onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
          />
          <Textarea
            label="Inspection Scope"
            rows={2}
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setOpenAdd(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={busy} data-testid="maint-pm-submit">
              Save Schedule
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function MaintenanceAnalyticsTab({ reports }) {
  const summary = reports?.summary || {};
  const categoryChart = (reports?.byCategory || []).map((c) => ({
    name: c.category,
    tickets: c.count,
    costDollars: Math.round((c.totalCostMinor || 0) / 100),
  }));
  const monthChart = (reports?.byMonth || []).map((m) => ({
    month: m.month,
    costDollars: Math.round((m.costMinor || 0) / 100),
    tickets: m.count,
  }));

  return (
    <div className="space-y-6" data-testid="maint-analytics-tab">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Total Tickets" value={Number(summary.totalTickets || 0)} icon={Wrench} />
        <StatTile
          label="Avg Resolution"
          value={Number(summary.avgResolutionHours || 0)}
          formatter={(v) => `${v} hrs`}
          icon={Clock}
        />
        <StatTile
          label="SLA Compliance"
          value={Number(summary.slaComplianceRate ?? 100)}
          formatter={(v) => `${v}%`}
          icon={CheckCircle2}
        />
        <StatTile
          label="Total Cost"
          value={Number(summary.totalCostMinor || 0) / 100}
          formatter={(v) => `$${Number(v).toFixed(2)}`}
          icon={DollarSign}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardBody className="space-y-3 p-5">
            <h3 className="font-serif text-xl font-medium text-ink">
              Issues &amp; Cost by Category
            </h3>
            {categoryChart.length > 0 ? (
              <LuxuryBarChart
                data={categoryChart}
                xKey="name"
                series={[
                  { key: 'tickets', label: 'Tickets' },
                  { key: 'costDollars', label: 'Cost ($)' },
                ]}
                height={240}
              />
            ) : (
              <p className="py-10 text-center text-sm text-muted">No ticket data in range</p>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-3 p-5">
            <h3 className="font-serif text-xl font-medium text-ink">Monthly Spend &amp; Volume</h3>
            {monthChart.length > 0 ? (
              <LuxuryBarChart
                data={monthChart}
                xKey="month"
                series={[
                  { key: 'costDollars', label: 'Monthly Cost ($)' },
                  { key: 'tickets', label: 'Tickets' },
                ]}
                height={240}
              />
            ) : (
              <p className="py-10 text-center text-sm text-muted">No monthly trend yet</p>
            )}
          </CardBody>
        </Card>
      </div>

      {(reports?.byRoom || []).length > 0 && (
        <Card>
          <CardBody className="overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-ivory text-xs uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-4 py-3">Room</th>
                  <th className="px-4 py-3">Floor</th>
                  <th className="px-4 py-3">Tickets</th>
                  <th className="px-4 py-3">Maintenance Spend</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {reports.byRoom.map((row) => (
                  <tr key={row.roomId}>
                    <td className="px-4 py-3 font-medium text-ink">Room {row.roomNumber}</td>
                    <td className="px-4 py-3">Floor {row.floor}</td>
                    <td className="px-4 py-3 tabular-nums">{row.count}</td>
                    <td className="px-4 py-3 tabular-nums">
                      ${(Number(row.totalCostMinor || 0) / 100).toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
