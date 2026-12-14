import { useMemo, useState } from 'react';
import {
  BellOff,
  ClipboardCheck,
  GripVertical,
  LayoutGrid,
  List,
  Plus,
  Sparkles,
  UserCheck,
  UserX,
  Wand2,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  Input,
  Modal,
  Select,
  StatusPill,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { housekeepingApi } from '../api/housekeepingApi.js';
import { InspectionModal } from './InspectionModal.jsx';

const KANBAN_COLUMNS = [
  { id: 'Pending', label: 'Pending & Rework', statuses: ['Pending', 'Rejected', 'Rework'] },
  { id: 'Assigned', label: 'Assigned', statuses: ['Assigned'] },
  { id: 'In Progress', label: 'In Progress', statuses: ['In Progress'] },
  { id: 'Completed', label: 'Awaiting Inspection', statuses: ['Completed'] },
  { id: 'Inspected', label: 'Inspected Ready', statuses: ['Inspected'] },
];

export function SupervisorBoardView({
  board,
  rooms = [],
  branchId,
  canManage = false,
  onRefresh,
  isLoading = false,
}) {
  const [viewMode, setViewMode] = useState('kanban');
  const [floorFilter, setFloorFilter] = useState('');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkAssignee, setBulkAssignee] = useState('');
  const [dragTaskId, setDragTaskId] = useState(null);
  const [inspectingTask, setInspectingTask] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const [newTask, setNewTask] = useState({
    roomId: '',
    taskType: 'CheckoutClean',
    priority: 'High',
    priorityTag: 'Checkout',
    assignedTo: '',
    notes: '',
  });

  const tasks = useMemo(() => board?.tasks || [], [board?.tasks]);
  const staff = useMemo(() => board?.staff || [], [board?.staff]);

  const floors = useMemo(() => {
    const unique = [
      ...new Set(
        tasks.map((t) => t.floor ?? t.room?.floor).filter((f) => f !== null && f !== undefined)
      ),
    ];
    return unique.sort((a, b) => a - b);
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (floorFilter !== '' && String(t.floor ?? t.room?.floor) !== String(floorFilter)) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const rn = String(t.room?.roomNumber || '').toLowerCase();
        const staffName = t.assignedTo
          ? `${t.assignedTo.firstName} ${t.assignedTo.lastName || ''}`.toLowerCase()
          : '';
        if (!rn.includes(q) && !staffName.includes(q)) return false;
      }
      return true;
    });
  }, [floorFilter, search, tasks]);

  const toggleSelect = (taskId) => {
    setSelectedIds((prev) =>
      prev.includes(taskId) ? prev.filter((id) => id !== taskId) : [...prev, taskId]
    );
  };

  const handleAssign = async (taskIds, assignedTo) => {
    if (!taskIds.length) return;
    setBusyAction(true);
    try {
      await housekeepingApi.assignTasks({
        taskIds,
        assignedTo: assignedTo || null,
      });
      toast.success(assignedTo ? 'Tasks assigned' : 'Tasks unassigned');
      setSelectedIds([]);
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Assignment failed');
    } finally {
      setBusyAction(false);
    }
  };

  const handleAutoBalance = async () => {
    setBusyAction(true);
    try {
      const res = await housekeepingApi.autoBalance({ branchId });
      toast.success(`Balanced ${res.assignedCount} task(s) across present housekeepers`);
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Auto-balance failed');
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleAttendance = async (member) => {
    const nextStatus = member.attendanceStatus === 'Absent' ? 'Present' : 'Absent';
    setBusyAction(true);
    try {
      const res = await housekeepingApi.markAttendance({
        branchId,
        staffId: member._id,
        status: nextStatus,
        reason: nextStatus === 'Absent' ? 'Marked absent from supervisor board' : '',
      });
      toast.success(
        nextStatus === 'Absent'
          ? `${member.firstName} marked Absent (${res.redistributedCount || 0} tasks redistributed)`
          : `${member.firstName} marked Present`
      );
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Attendance update failed');
    } finally {
      setBusyAction(false);
    }
  };

  const handleGenerateStayovers = async () => {
    setBusyAction(true);
    try {
      const res = await housekeepingApi.runStayoverGeneration({ branchId });
      toast.success(
        `Created ${res.createdCount} stay-over task(s); skipped ${res.skippedDndCount} DND room(s)`
      );
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to generate stay-overs');
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleDnd = async (room) => {
    if (!room?._id) return;
    try {
      await housekeepingApi.toggleRoomDnd(room._id, !room.doNotDisturb);
      toast.info(`Room ${room.roomNumber} DND ${!room.doNotDisturb ? 'enabled' : 'cleared'}`);
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to update DND');
    }
  };

  const handleCreateTask = async (e) => {
    e.preventDefault();
    if (!newTask.roomId) {
      toast.error('Select a room');
      return;
    }
    setBusyAction(true);
    try {
      await housekeepingApi.createTask({
        branchId,
        roomId: newTask.roomId,
        taskType: newTask.taskType,
        priority: newTask.priority,
        priorityTag: newTask.priorityTag,
        assignedTo: newTask.assignedTo || null,
        notes: newTask.notes,
      });
      toast.success('Housekeeping task created');
      setCreateOpen(false);
      setNewTask({
        roomId: '',
        taskType: 'CheckoutClean',
        priority: 'High',
        priorityTag: 'Checkout',
        assignedTo: '',
        notes: '',
      });
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to create task');
    } finally {
      setBusyAction(false);
    }
  };

  const presentStaffOptions = staff
    .filter((s) => s.attendanceStatus !== 'Absent')
    .map((s) => ({
      value: s._id,
      label: `${s.firstName} ${s.lastName} (${s.activeWorkload})`,
    }));

  const renderTaskCard = (task) => {
    const roomNum = task.room?.roomNumber || '';
    const isSelected = selectedIds.includes(task._id);
    return (
      <div
        key={task._id}
        draggable={canManage && task.status !== 'Inspected'}
        onDragStart={() => setDragTaskId(task._id)}
        onDragEnd={() => setDragTaskId(null)}
        data-testid={`sup-task-card-${roomNum}`}
        className={`rounded-[var(--radius-input)] border p-3 text-sm transition-colors ${
          isSelected ? 'border-gold bg-gold/5' : 'border-line bg-white hover:border-gold/60'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            {canManage && task.status !== 'Inspected' && (
              <input
                type="checkbox"
                checked={isSelected}
                onChange={() => toggleSelect(task._id)}
                aria-label={`Select Room ${roomNum}`}
                className="h-4 w-4 rounded border-line accent-gold"
              />
            )}
            <GripVertical className="h-3.5 w-3.5 text-muted shrink-0" aria-hidden="true" />
            <span className="font-serif text-lg font-semibold text-ink">Room {roomNum}</span>
          </div>
          <StatusPill status={task.room?.status || 'Dirty'} />
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <Badge variant={task.priorityTag === 'VIPArrival' ? 'danger' : 'gold'}>
            {task.priorityTag}
          </Badge>
          <span className="text-xs text-slate">{task.taskType}</span>
          {task.room?.doNotDisturb && (
            <Badge variant="warning">
              <BellOff className="h-3 w-3" /> DND
            </Badge>
          )}
          {task.rejectionCount > 0 && <Badge variant="danger">Rework x{task.rejectionCount}</Badge>}
        </div>

        <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate">
          <span>
            Floor {task.floor ?? task.room?.floor ?? '-'} •{' '}
            {task.assignedTo
              ? `${task.assignedTo.firstName} ${task.assignedTo.lastName || ''}`
              : 'Unassigned'}
          </span>
          <StatusPill status={task.status} />
        </div>

        {canManage && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line pt-2">
            {task.status !== 'Inspected' && (
              <select
                aria-label={`Assign Room ${roomNum}`}
                value={task.assignedTo?._id || ''}
                onChange={(e) => handleAssign([task._id], e.target.value)}
                data-testid={`sup-assign-select-${roomNum}`}
                className="h-8 flex-1 rounded-[var(--radius-input)] border border-line bg-ivory px-2 text-xs text-ink"
              >
                <option value="">Unassigned</option>
                {presentStaffOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}

            {task.status === 'Completed' && (
              <Button
                type="button"
                size="sm"
                onClick={() => setInspectingTask(task)}
                data-testid={`sup-inspect-btn-${roomNum}`}
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                Inspect
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => handleToggleDnd(task.room)}
              title="Toggle Do Not Disturb"
            >
              <BellOff className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5" data-testid="supervisor-board-view">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Pending', count: board?.statusCounts?.Pending || 0 },
          { label: 'Assigned', count: board?.statusCounts?.Assigned || 0 },
          { label: 'In Progress', count: board?.statusCounts?.['In Progress'] || 0 },
          { label: 'Awaiting Inspect', count: board?.statusCounts?.Completed || 0 },
          { label: 'Inspected', count: board?.statusCounts?.Inspected || 0 },
          { label: 'Rework', count: board?.statusCounts?.Rejected || 0 },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-[var(--radius-card)] border border-line bg-white px-4 py-3"
          >
            <p className="text-xs font-medium uppercase tracking-wider text-muted">{stat.label}</p>
            <p className="mt-1 tabular-nums font-serif text-2xl font-semibold text-ink">
              {stat.count}
            </p>
          </div>
        ))}
      </div>

      {staff.length > 0 && (
        <Card>
          <CardBody className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                Attendant Roster (Drag a task onto a staff card to assign, or toggle Absent)
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {staff.map((member) => {
                const isAbsent = member.attendanceStatus === 'Absent';
                return (
                  <div
                    key={member._id}
                    onDragOver={(e) => {
                      if (!isAbsent && dragTaskId) e.preventDefault();
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (!isAbsent && dragTaskId) {
                        handleAssign([dragTaskId], member._id);
                        setDragTaskId(null);
                      }
                    }}
                    data-testid={`sup-staff-chip-${member.firstName.toLowerCase()}`}
                    className={`flex items-center gap-3 rounded-[var(--radius-input)] border px-3 py-2 text-sm transition-colors ${
                      isAbsent
                        ? 'border-danger/30 bg-danger/5 opacity-75'
                        : dragTaskId
                          ? 'border-gold bg-gold/10'
                          : 'border-line bg-ivory'
                    }`}
                  >
                    <div>
                      <p className="font-medium text-ink">
                        {member.firstName} {member.lastName}
                      </p>
                      <p className="text-xs text-slate">
                        Load: {member.activeWorkload}
                        {member.floors?.length ? ` • Fl ${member.floors.join(', ')}` : ''}
                      </p>
                    </div>
                    {canManage && (
                      <Button
                        type="button"
                        size="sm"
                        variant={isAbsent ? 'secondary' : 'ghost'}
                        disabled={busyAction}
                        onClick={() => handleToggleAttendance(member)}
                        data-testid={`sup-absence-btn-${member.firstName.toLowerCase()}`}
                      >
                        {isAbsent ? (
                          <>
                            <UserCheck className="h-3.5 w-3.5 text-success" />
                            Present
                          </>
                        ) : (
                          <>
                            <UserX className="h-3.5 w-3.5 text-danger" />
                            Mark Absent
                          </>
                        )}
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          </CardBody>
        </Card>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-line bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <Input
            placeholder="Search room or attendant..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-48"
          />
          <select
            aria-label="Filter by floor"
            value={floorFilter}
            onChange={(e) => setFloorFilter(e.target.value)}
            className="h-10 rounded-[var(--radius-input)] border border-line bg-white px-3 text-sm text-ink"
          >
            <option value="">All Floors</option>
            {floors.map((f) => (
              <option key={f} value={f}>
                Floor {f}
              </option>
            ))}
          </select>
          <div className="inline-flex rounded-[var(--radius-input)] border border-line bg-ivory p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1.5 text-xs font-medium ${
                viewMode === 'kanban' ? 'bg-white text-ink shadow-sm' : 'text-slate'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" /> Kanban
            </button>
            <button
              type="button"
              onClick={() => setViewMode('floor')}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1.5 text-xs font-medium ${
                viewMode === 'floor' ? 'bg-white text-ink shadow-sm' : 'text-slate'
              }`}
            >
              <List className="h-3.5 w-3.5" /> By Floor
            </button>
          </div>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            {selectedIds.length > 0 && (
              <div className="flex items-center gap-2 rounded-[var(--radius-input)] border border-gold bg-gold/10 px-2.5 py-1">
                <span className="text-xs font-semibold text-ink">
                  {selectedIds.length} selected
                </span>
                <select
                  aria-label="Bulk assign staff"
                  value={bulkAssignee}
                  onChange={(e) => setBulkAssignee(e.target.value)}
                  className="h-8 rounded border border-line bg-white px-2 text-xs text-ink"
                >
                  <option value="">Choose housekeeper...</option>
                  {presentStaffOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  size="sm"
                  disabled={!bulkAssignee || busyAction}
                  onClick={() => handleAssign(selectedIds, bulkAssignee)}
                >
                  Bulk Assign
                </Button>
              </div>
            )}

            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={busyAction}
              onClick={handleGenerateStayovers}
              data-testid="sup-stayover-btn"
            >
              Generate Stay-overs
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={busyAction}
              onClick={handleAutoBalance}
              data-testid="sup-autobalance-btn"
            >
              <Wand2 className="h-3.5 w-3.5" />
              Auto-Balance
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => setCreateOpen(true)}
              data-testid="sup-create-task-btn"
            >
              <Plus className="h-3.5 w-3.5" />
              New Task
            </Button>
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-64 animate-pulse rounded-[var(--radius-card)] bg-sand/60" />
          ))}
        </div>
      ) : filteredTasks.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title="No housekeeping tasks match your filter"
          description="Create a task, trigger daily stay-over generation, or clear search filters."
        />
      ) : viewMode === 'kanban' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
          {KANBAN_COLUMNS.map((col) => {
            const colTasks = filteredTasks.filter((t) => col.statuses.includes(t.status));
            return (
              <div
                key={col.id}
                className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-line bg-ivory/70 p-3"
                data-testid={`sup-col-${col.id}`}
              >
                <div className="flex items-center justify-between border-b border-line pb-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-ink">
                    {col.label}
                  </h3>
                  <Badge variant="neutral">{colTasks.length}</Badge>
                </div>
                <div className="space-y-2.5">
                  {colTasks.length === 0 ? (
                    <p className="py-6 text-center text-xs text-muted">No tasks</p>
                  ) : (
                    colTasks.map(renderTaskCard)
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-4">
          {floors.map((floor) => {
            const floorTasks = filteredTasks.filter((t) => (t.floor ?? t.room?.floor) === floor);
            if (!floorTasks.length) return null;
            return (
              <Card key={floor}>
                <CardBody className="space-y-3 p-4">
                  <div className="flex items-center justify-between border-b border-line pb-2">
                    <h3 className="font-serif text-xl font-medium text-ink">Floor {floor}</h3>
                    <Badge variant="neutral">{floorTasks.length} tasks</Badge>
                  </div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                    {floorTasks.map(renderTaskCard)}
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      <InspectionModal
        task={inspectingTask}
        open={Boolean(inspectingTask)}
        onClose={() => setInspectingTask(null)}
        onInspected={onRefresh}
      />

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Housekeeping Task"
      >
        <form onSubmit={handleCreateTask} className="space-y-4">
          <Select
            label="Room"
            required
            placeholder="Select a room"
            value={newTask.roomId}
            onChange={(e) => setNewTask((f) => ({ ...f, roomId: e.target.value }))}
            options={rooms.map((r) => ({
              value: r._id,
              label: `Room ${r.roomNumber} (Floor ${r.floor}) — ${r.status}`,
            }))}
            data-testid="sup-new-room"
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Task Type"
              value={newTask.taskType}
              onChange={(e) => setNewTask((f) => ({ ...f, taskType: e.target.value }))}
              options={[
                { value: 'CheckoutClean', label: 'Checkout Clean' },
                { value: 'Stayover', label: 'Stay-over Service' },
                { value: 'DeepClean', label: 'Deep Clean' },
                { value: 'Turndown', label: 'Turndown' },
                { value: 'SpecialRequest', label: 'Make Up Room / Request' },
              ]}
            />
            <Select
              label="Priority Reason"
              value={newTask.priorityTag}
              onChange={(e) => setNewTask((f) => ({ ...f, priorityTag: e.target.value }))}
              options={[
                { value: 'VIPArrival', label: 'VIP Arrival' },
                { value: 'EarlyCheckIn', label: 'Early Check-In' },
                { value: 'MakeUpRoom', label: 'Make Up Room' },
                { value: 'Checkout', label: 'Checkout Room' },
                { value: 'Standard', label: 'Standard' },
              ]}
            />
          </div>
          <Select
            label="Assign Attendant (optional)"
            placeholder="Leave unassigned for Auto-Balance"
            value={newTask.assignedTo}
            onChange={(e) => setNewTask((f) => ({ ...f, assignedTo: e.target.value }))}
            options={presentStaffOptions}
          />
          <Textarea
            label="Instructions"
            rows={2}
            value={newTask.notes}
            onChange={(e) => setNewTask((f) => ({ ...f, notes: e.target.value }))}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={busyAction} data-testid="sup-new-submit">
              Create Task
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
