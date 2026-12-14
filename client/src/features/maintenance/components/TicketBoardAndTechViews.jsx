import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Pause,
  Play,
  Plus,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  Input,
  Modal,
  StatusPill,
  toast,
} from '../../../shared/components/index.js';
import { maintenanceApi } from '../api/maintenanceApi.js';
import { ReportIssueForm } from './ReportIssueForm.jsx';
import { SlaCountdownChip } from './SlaCountdownChip.jsx';

const KANBAN_LANES = [
  { id: 'New', label: 'New & Reopened', statuses: ['New', 'Open', 'Reopened'] },
  { id: 'Assigned', label: 'Assigned', statuses: ['Assigned'] },
  { id: 'In Progress', label: 'In Progress', statuses: ['In Progress'] },
  {
    id: 'Waiting for Parts',
    label: 'Waiting for Parts',
    statuses: ['Waiting for Parts', 'Waiting Parts'],
  },
  { id: 'Resolved', label: 'Resolved (Awaiting Verify)', statuses: ['Resolved'] },
  { id: 'Verified', label: 'Verified & Closed', statuses: ['Verified', 'Closed'] },
];

export function TicketBoardView({
  tickets = [],
  rooms = [],
  branchId,
  canVerify = false,
  canWrite = false,
  onSelectTicket,
  onRefresh,
  isLoading = false,
}) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [breachedOnly, setBreachedOnly] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [busyScan, setBusyScan] = useState(false);

  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      if (categoryFilter && t.category !== categoryFilter) return false;
      if (priorityFilter && t.priority !== priorityFilter) return false;
      if (breachedOnly && !t.slaResolutionBreached) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay =
          `${t.ticketNumber} ${t.title} ${t.room?.roomNumber || ''} ${t.location || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [breachedOnly, categoryFilter, priorityFilter, search, tickets]);

  const handleSlaScan = async () => {
    setBusyScan(true);
    try {
      const res = await maintenanceApi.runSlaScan({ branchId });
      toast.info(
        `SLA Scan: ${res.resolutionEscalations} escalation(s), ${res.responseBreaches} response breach(es)`
      );
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'SLA scan failed');
    } finally {
      setBusyScan(false);
    }
  };

  return (
    <div className="space-y-4" data-testid="maintenance-kanban-board">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-line bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            placeholder="Search ticket, room, issue..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-52"
          />
          <select
            aria-label="Filter category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-10 rounded-[var(--radius-input)] border border-line bg-white px-3 text-sm text-ink"
          >
            <option value="">All Categories</option>
            {['Plumbing', 'Electrical', 'HVAC', 'Carpentry', 'IT', 'Safety', 'General'].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="h-10 rounded-[var(--radius-input)] border border-line bg-white px-3 text-sm text-ink"
          >
            <option value="">All Priorities</option>
            {['Urgent', 'High', 'Medium', 'Low'].map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setBreachedOnly((v) => !v)}
            className={`h-10 rounded-[var(--radius-input)] border px-3 text-xs font-medium ${
              breachedOnly ? 'border-danger bg-danger text-ivory' : 'border-line bg-ivory text-ink'
            }`}
          >
            SLA Breached Only
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canVerify && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              loading={busyScan}
              onClick={handleSlaScan}
              data-testid="maint-sla-scan-btn"
            >
              <AlertTriangle className="h-3.5 w-3.5" /> Run SLA Escalation
            </Button>
          )}
          {canWrite && (
            <Button
              type="button"
              size="sm"
              onClick={() => setReportOpen(true)}
              data-testid="maint-report-btn"
            >
              <Plus className="h-3.5 w-3.5" /> Report Issue
            </Button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-56 animate-pulse rounded-[var(--radius-card)] bg-sand/60" />
          ))}
        </div>
      ) : filteredTickets.length === 0 ? (
        <EmptyState
          icon={Wrench}
          title="No maintenance tickets match your filters"
          description="Submit a new engineering ticket or clear active filters."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-6">
          {KANBAN_LANES.map((lane) => {
            const laneTickets = filteredTickets.filter((t) => lane.statuses.includes(t.status));
            return (
              <div
                key={lane.id}
                data-testid={`maint-lane-${lane.id}`}
                className="flex flex-col gap-2.5 rounded-[var(--radius-card)] border border-line bg-ivory/70 p-3"
              >
                <div className="flex items-center justify-between border-b border-line pb-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-ink">
                    {lane.label}
                  </h3>
                  <Badge variant="neutral">{laneTickets.length}</Badge>
                </div>

                <div className="space-y-2.5">
                  {laneTickets.length === 0 ? (
                    <p className="py-5 text-center text-xs text-muted">Empty</p>
                  ) : (
                    laneTickets.map((t) => (
                      <button
                        key={t._id}
                        type="button"
                        onClick={() => onSelectTicket?.(t)}
                        data-testid={`maint-card-${t.ticketNumber}`}
                        className="w-full rounded-[var(--radius-input)] border border-line bg-white p-3 text-left text-sm transition-colors hover:border-gold"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-semibold text-gold">{t.ticketNumber}</span>
                          <Badge variant={t.priority === 'Urgent' ? 'danger' : 'neutral'}>
                            {t.priority}
                          </Badge>
                        </div>
                        <p className="mt-1 font-medium text-ink line-clamp-2">{t.title}</p>
                        <p className="mt-1 text-xs text-slate">
                          {t.room?.roomNumber
                            ? `Room ${t.room.roomNumber}`
                            : t.location || 'Common'}{' '}
                          • {t.category}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <SlaCountdownChip ticket={t} />
                          {t.roomOutOfOrder && <Badge variant="danger">OOO</Badge>}
                          {t.conflictingBookingsSnapshot?.length > 0 && (
                            <Badge variant="danger">
                              <ShieldAlert className="h-3 w-3" /> Conflict
                            </Badge>
                          )}
                        </div>
                        <p className="mt-2 text-xs text-muted">
                          {t.assignedTo
                            ? `${t.assignedTo.firstName} ${t.assignedTo.lastName || ''}`
                            : 'Unassigned'}
                        </p>
                      </button>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        title="Report Maintenance Issue"
      >
        <ReportIssueForm
          mode="staff"
          branchId={branchId}
          rooms={rooms}
          onCancel={() => setReportOpen(false)}
          onSuccess={async () => {
            setReportOpen(false);
            await onRefresh?.();
          }}
        />
      </Modal>
    </div>
  );
}

export function TechnicianMobileView({
  tickets = [],
  onSelectTicket,
  onRefresh,
  isLoading = false,
}) {
  const [busyId, setBusyId] = useState(null);

  const handleQuickTransition = async (ticket, toStatus) => {
    setBusyId(ticket._id);
    try {
      await maintenanceApi.transitionTicket(ticket._id, {
        toStatus,
        reason: `Technician updated status to ${toStatus}`,
      });
      toast.success(`${ticket.ticketNumber} moved to ${toStatus}`);
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Status update failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickPhoto = async (ticket, fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    setBusyId(ticket._id);
    try {
      await maintenanceApi.uploadPhotos(ticket._id, files);
      toast.success('Photo uploaded');
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Photo upload failed');
    } finally {
      setBusyId(null);
    }
  };

  if (isLoading) {
    return <div className="h-44 animate-pulse rounded-[var(--radius-card)] bg-sand/60" />;
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4" data-testid="technician-mobile-view">
      {tickets.length === 0 ? (
        <EmptyState
          icon={Wrench}
          title="No tickets assigned to you"
          description="Assigned maintenance work orders appear here immediately."
        />
      ) : (
        tickets.map((t) => {
          const isBusy = busyId === t._id;
          return (
            <Card key={t._id} data-testid={`tech-ticket-${t.ticketNumber}`}>
              <CardBody className="space-y-3 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-gold">{t.ticketNumber}</p>
                    <h4 className="font-serif text-xl font-medium text-ink">{t.title}</h4>
                    <p className="text-xs text-slate">
                      {t.room?.roomNumber ? `Room ${t.room.roomNumber}` : t.location || 'Facility'}{' '}
                      • {t.category}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusPill status={t.status} />
                    <SlaCountdownChip ticket={t} />
                  </div>
                </div>

                <p className="text-sm text-slate">{t.description}</p>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {['Assigned', 'New', 'Reopened', 'Waiting for Parts', 'Waiting Parts'].includes(
                    t.status
                  ) && (
                    <Button
                      type="button"
                      loading={isBusy}
                      onClick={() => handleQuickTransition(t, 'In Progress')}
                      data-testid={`tech-start-${t.ticketNumber}`}
                      className="min-h-[48px] justify-center"
                    >
                      <Play className="h-4 w-4" /> Start Work
                    </Button>
                  )}

                  {t.status === 'In Progress' && (
                    <>
                      <Button
                        type="button"
                        variant="secondary"
                        loading={isBusy}
                        onClick={() => handleQuickTransition(t, 'Waiting for Parts')}
                        data-testid={`tech-parts-${t.ticketNumber}`}
                        className="min-h-[48px] justify-center"
                      >
                        <Pause className="h-4 w-4" /> Waiting for Parts
                      </Button>
                      <Button
                        type="button"
                        loading={isBusy}
                        onClick={() => handleQuickTransition(t, 'Resolved')}
                        data-testid={`tech-resolve-${t.ticketNumber}`}
                        className="min-h-[48px] justify-center"
                      >
                        <CheckCircle2 className="h-4 w-4" /> Mark Resolved
                      </Button>
                    </>
                  )}

                  <label className="flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-input)] border border-line bg-ivory px-4 text-sm font-medium text-ink hover:bg-sand">
                    <Camera className="h-4 w-4 text-gold" /> Add Photo
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      multiple
                      className="sr-only"
                      onChange={(e) => handleQuickPhoto(t, e.target.files)}
                    />
                  </label>

                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => onSelectTicket?.(t)}
                    data-testid={`tech-detail-${t.ticketNumber}`}
                    className="min-h-[48px] justify-center border border-line"
                  >
                    <Wrench className="h-4 w-4 text-gold" /> Log Work &amp; Details
                  </Button>
                </div>
              </CardBody>
            </Card>
          );
        })
      )}
    </div>
  );
}
