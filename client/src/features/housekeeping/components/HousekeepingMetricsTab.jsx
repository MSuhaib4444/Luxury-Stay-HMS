import { useState } from 'react';
import { CalendarClock, CheckCircle2, Clock, Sparkles, TrendingUp } from 'lucide-react';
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
  toast,
} from '../../../shared/components/index.js';
import { housekeepingApi } from '../api/housekeepingApi.js';

export function HousekeepingMetricsTab({
  metrics,
  schedules = [],
  rooms = [],
  branchId,
  canManage = false,
  onRefresh,
}) {
  const [schedOpen, setSchedOpen] = useState(false);
  const [schedForm, setSchedForm] = useState({
    name: '',
    frequencyDays: 30,
    roomId: '',
  });
  const [busy, setBusy] = useState(false);

  const handleCreateSchedule = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await housekeepingApi.createSchedule({
        branchId,
        name: schedForm.name,
        frequencyDays: Number(schedForm.frequencyDays),
        room: schedForm.roomId || null,
      });
      toast.success('Recurring deep-clean schedule created');
      setSchedOpen(false);
      setSchedForm({ name: '', frequencyDays: 30, roomId: '' });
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
      const res = await housekeepingApi.runDueSchedules({ branchId });
      toast.success(`Generated ${res.generatedCount} deep-clean task(s)`);
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Run failed');
    } finally {
      setBusy(false);
    }
  };

  const chartData = (metrics?.byHousekeeper || []).map((row) => ({
    name: row.name,
    rooms: row.tasksCompleted,
    avgMins: row.avgCleaningMinutes,
  }));

  return (
    <div className="space-y-6" data-testid="hk-metrics-tab">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Rooms / Staff / Shift"
          value={Number(metrics?.avgRoomsPerHousekeeperPerShift || 0)}
          icon={Sparkles}
        />
        <StatTile
          label="Avg Cleaning Time"
          value={Number(metrics?.avgCleaningMinutes || 0)}
          formatter={(v) => `${v} min`}
          icon={Clock}
        />
        <StatTile
          label="Inspection Pass Rate"
          value={Number(metrics?.inspectionPassRate ?? 100)}
          formatter={(v) => `${v}%`}
          icon={CheckCircle2}
        />
        <StatTile
          label="Completed + Inspected"
          value={Number((metrics?.completedCount || 0) + (metrics?.inspectedCount || 0))}
          icon={TrendingUp}
        />
      </div>

      {chartData.length > 0 && (
        <Card>
          <CardBody className="space-y-3 p-5">
            <h3 className="font-serif text-xl font-medium text-ink">
              Housekeeper Throughput & Cleaning Minutes
            </h3>
            <LuxuryBarChart
              data={chartData}
              xKey="name"
              series={[
                { key: 'rooms', label: 'Tasks Completed' },
                { key: 'avgMins', label: 'Avg Minutes' },
              ]}
              height={260}
            />
          </CardBody>
        </Card>
      )}

      {(metrics?.byHousekeeper || []).length > 0 && (
        <Card>
          <CardBody className="overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-ivory text-xs uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-4 py-3">Attendant</th>
                  <th className="px-4 py-3">Tasks Done</th>
                  <th className="px-4 py-3">Rooms / Shift</th>
                  <th className="px-4 py-3">Avg Mins</th>
                  <th className="px-4 py-3">Pass Rate</th>
                  <th className="px-4 py-3">Rework</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {metrics.byHousekeeper.map((row) => (
                  <tr key={row.staffId} className="hover:bg-ivory/50">
                    <td className="px-4 py-3 font-medium text-ink">{row.name}</td>
                    <td className="px-4 py-3 tabular-nums">{row.tasksCompleted}</td>
                    <td className="px-4 py-3 tabular-nums">{row.roomsPerShift}</td>
                    <td className="px-4 py-3 tabular-nums">{row.avgCleaningMinutes}m</td>
                    <td className="px-4 py-3 tabular-nums">{row.inspectionPassRate}%</td>
                    <td className="px-4 py-3 tabular-nums">{row.rejections}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardBody>
        </Card>
      )}

      <Card>
        <CardBody className="space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-serif text-xl font-medium text-ink flex items-center gap-2">
                <CalendarClock className="h-5 w-5 text-gold" />
                Recurring Deep-Clean Schedules
              </h3>
              <p className="text-xs text-slate">
                Scheduled deep-clean intervals generate Deep Clean tasks automatically when due.
              </p>
            </div>
            {canManage && (
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  loading={busy}
                  onClick={handleRunDue}
                >
                  Run Due Now
                </Button>
                <Button type="button" size="sm" onClick={() => setSchedOpen(true)}>
                  Add Schedule
                </Button>
              </div>
            )}
          </div>

          {schedules.length === 0 ? (
            <p className="text-sm text-muted">No deep-clean schedules configured yet.</p>
          ) : (
            <div className="divide-y divide-line">
              {schedules.map((s) => (
                <div key={s._id} className="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <p className="font-medium text-ink">{s.name}</p>
                    <p className="text-xs text-slate">
                      Every {s.frequencyDays} day(s) •{' '}
                      {s.room?.roomNumber
                        ? `Room ${s.room.roomNumber}`
                        : s.roomType?.name || 'All branch rooms'}
                    </p>
                  </div>
                  <Badge variant="neutral">
                    Next: {new Date(s.nextDueAt).toLocaleDateString()}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      <Modal
        open={schedOpen}
        onClose={() => setSchedOpen(false)}
        title="Create Deep-Clean Schedule"
      >
        <form onSubmit={handleCreateSchedule} className="space-y-4">
          <Input
            label="Schedule Title"
            required
            placeholder="e.g. Monthly Mattress & Drapery Rotation"
            value={schedForm.name}
            onChange={(e) => setSchedForm((f) => ({ ...f, name: e.target.value }))}
          />
          <Input
            label="Interval (days)"
            type="number"
            min="1"
            max="365"
            required
            value={schedForm.frequencyDays}
            onChange={(e) => setSchedForm((f) => ({ ...f, frequencyDays: Number(e.target.value) }))}
          />
          <Select
            label="Target Room (leave blank for entire branch)"
            placeholder="All Rooms in Branch"
            value={schedForm.roomId}
            onChange={(e) => setSchedForm((f) => ({ ...f, roomId: e.target.value }))}
            options={rooms.map((r) => ({ value: r._id, label: `Room ${r.roomNumber}` }))}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setSchedOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              Save Schedule
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
