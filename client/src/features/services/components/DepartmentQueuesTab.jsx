import { useMemo, useState } from 'react';
import {
  Car,
  Check,
  ChefHat,
  Clock,
  Play,
  Plus,
  Sparkles,
  Volume2,
  VolumeX,
  XCircle,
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
  toast,
} from '../../../shared/components/index.js';
import { servicesApi } from '../api/servicesApi.js';
import { ServiceRatingPrompt } from './ServiceMenuCart.jsx';

const DEPARTMENTS = [
  { id: 'All', label: 'All Queues' },
  { id: 'Kitchen', label: 'Kitchen' },
  { id: 'Laundry', label: 'Laundry' },
  { id: 'Spa', label: 'Spa' },
  { id: 'Transport', label: 'Transport' },
  { id: 'FrontDesk', label: 'Front Desk' },
];

function formatPrice(minor = 0) {
  return `$${(Number(minor || 0) / 100).toFixed(2)}`;
}

function SlaBadge({ slaDueAt, status }) {
  if (!slaDueAt || ['Delivered', 'Cancelled'].includes(status)) return null;
  const diffMin = Math.round((new Date(slaDueAt).getTime() - Date.now()) / 60_000);
  if (diffMin < 0) {
    return (
      <Badge variant="danger">
        <Clock className="h-3 w-3" /> Overdue {Math.abs(diffMin)}m
      </Badge>
    );
  }
  return (
    <Badge variant={diffMin <= 10 ? 'warning' : 'info'}>
      <Clock className="h-3 w-3" /> {diffMin}m SLA
    </Badge>
  );
}

export function DepartmentQueuesTab({
  requests = [],
  soundEnabled = true,
  onToggleSound,
  onOpenNewRequest,
  onRefresh,
  isLoading = false,
}) {
  const [department, setDepartment] = useState('All');
  const [search, setSearch] = useState('');
  const [transportModal, setTransportModal] = useState(null);
  const [dispatchForm, setDispatchForm] = useState({
    driverName: '',
    driverPhone: '',
    vehicleType: '',
    transportStatus: 'DriverAssigned',
  });
  const [busyId, setBusyId] = useState(null);

  const deptActiveCounts = useMemo(() => {
    const counts = { All: 0, Kitchen: 0, Laundry: 0, Spa: 0, Transport: 0, FrontDesk: 0 };
    for (const r of requests) {
      if (['Delivered', 'Cancelled'].includes(r.status)) continue;
      counts.All += 1;
      if (counts[r.department] !== undefined) counts[r.department] += 1;
    }
    return counts;
  }, [requests]);

  const filtered = useMemo(() => {
    return requests.filter((r) => {
      if (department !== 'All' && r.department !== department) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay =
          `${r.requestNumber} ${r.room?.roomNumber || ''} ${r.guest?.firstName || ''} ${r.guest?.lastName || ''} ${(r.items || []).map((i) => i.name).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [department, requests, search]);

  const handleTransition = async (reqDoc, toStatus) => {
    setBusyId(reqDoc._id);
    try {
      const updated = await servicesApi.transitionRequest(reqDoc._id, {
        toStatus,
        reason: `Department updated order to ${toStatus}`,
      });
      toast.success(
        toStatus === 'Delivered' && updated.chargePosted
          ? `${reqDoc.requestNumber} delivered & charged to Folio ${updated.folio?.folioNumber || ''}`
          : `${reqDoc.requestNumber} moved to ${toStatus}`
      );
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Status update failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveDispatch = async (e) => {
    e.preventDefault();
    if (!transportModal) return;
    setBusyId(transportModal._id);
    try {
      await servicesApi.updateTransport(transportModal._id, dispatchForm);
      toast.success(`Transport dispatch updated for ${transportModal.requestNumber}`);
      setTransportModal(null);
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Dispatch update failed');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4" data-testid="department-queues-tab">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-line bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          {DEPARTMENTS.map((dept) => {
            const count = deptActiveCounts[dept.id] || 0;
            return (
              <button
                key={dept.id}
                type="button"
                onClick={() => setDepartment(dept.id)}
                data-testid={`dept-tab-${dept.id}`}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  department === dept.id
                    ? 'border-navy bg-navy text-ivory'
                    : 'border-line bg-ivory text-ink hover:border-gold'
                }`}
              >
                <span>{dept.label}</span>
                {count > 0 && (
                  <span className="rounded-full bg-gold px-1.5 py-0.5 text-[10px] font-semibold text-ink">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Input
            placeholder="Search order #, room, guest..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-52"
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={onToggleSound}
            title="Toggle chime on new orders"
          >
            {soundEnabled ? (
              <Volume2 className="h-3.5 w-3.5" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
            {soundEnabled ? 'Chime On' : 'Muted'}
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={onOpenNewRequest}
            data-testid="svc-new-request-btn"
          >
            <Plus className="h-3.5 w-3.5" /> New Request
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="h-44 animate-pulse rounded-[var(--radius-card)] bg-sand/60" />
          <div className="h-44 animate-pulse rounded-[var(--radius-card)] bg-sand/60" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={ChefHat}
          title="No orders in this department queue"
          description="Incoming guest orders, transport bookings, and occasion amenities appear live."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {filtered.map((reqDoc) => {
            const isBusy = busyId === reqDoc._id;
            return (
              <Card key={reqDoc._id} data-testid={`svc-card-${reqDoc.requestNumber}`}>
                <CardBody className="space-y-3 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-gold">
                          {reqDoc.requestNumber}
                        </span>
                        <Badge variant="neutral">{reqDoc.department}</Badge>
                        {reqDoc.occasionTag && (
                          <Badge variant="gold">
                            <Sparkles className="h-3 w-3" /> {reqDoc.occasionTag}
                          </Badge>
                        )}
                      </div>
                      <h4 className="mt-1 font-serif text-xl font-medium text-ink">
                        {reqDoc.room?.roomNumber ? `Room ${reqDoc.room.roomNumber}` : 'Pre-Arrival'}{' '}
                        •{' '}
                        {reqDoc.guest
                          ? `${reqDoc.guest.firstName} ${reqDoc.guest.lastName || ''}`
                          : 'Guest'}
                      </h4>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusPill status={reqDoc.status} />
                      <SlaBadge slaDueAt={reqDoc.slaDueAt} status={reqDoc.status} />
                    </div>
                  </div>

                  <ul className="space-y-1 rounded-[var(--radius-input)] border border-line bg-ivory/70 p-2.5 text-sm">
                    {(reqDoc.items || []).map((it, idx) => (
                      <li key={idx} className="flex items-center justify-between">
                        <span className="text-ink">
                          {it.name} <strong className="text-slate">×{it.quantity}</strong>
                        </span>
                        <span className="tabular-nums text-xs font-medium text-ink">
                          {it.lineTotalMinor === 0
                            ? 'Complimentary'
                            : formatPrice(it.lineTotalMinor)}
                        </span>
                      </li>
                    ))}
                  </ul>

                  {reqDoc.notes && (
                    <p className="text-xs italic text-slate">Note: &ldquo;{reqDoc.notes}&rdquo;</p>
                  )}

                  {reqDoc.transportDetails?.pickupLocation ||
                  reqDoc.transportDetails?.flightNumber ||
                  reqDoc.category === 'Transport' ? (
                    <div className="rounded border border-info/30 bg-info/10 p-2.5 text-xs text-ink">
                      <p className="font-semibold flex items-center gap-1.5">
                        <Car className="h-3.5 w-3.5 text-info" />
                        Transport: {reqDoc.transportDetails?.transportStatus || 'Requested'}
                        {reqDoc.transportDetails?.flightNumber
                          ? ` • Flight ${reqDoc.transportDetails.flightNumber}`
                          : ''}
                      </p>
                      <p className="mt-0.5 text-slate">
                        {reqDoc.transportDetails?.vehicleType || 'Vehicle TBD'} • Driver:{' '}
                        {reqDoc.transportDetails?.driverName || 'Unassigned'}
                      </p>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                    <div className="flex items-center gap-2">
                      <span className="tabular-nums font-serif text-lg font-semibold text-ink">
                        {reqDoc.totalMinor === 0 ? '$0.00' : formatPrice(reqDoc.totalMinor)}
                      </span>
                      {reqDoc.chargePosted && (
                        <Badge variant="success" data-testid={`svc-billed-${reqDoc.requestNumber}`}>
                          Posted to Folio
                        </Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {['Requested', 'Pending'].includes(reqDoc.status) && (
                        <Button
                          type="button"
                          size="sm"
                          loading={isBusy}
                          onClick={() => handleTransition(reqDoc, 'Accepted')}
                          data-testid={`svc-accept-${reqDoc.requestNumber}`}
                        >
                          <Check className="h-3.5 w-3.5" /> Accept
                        </Button>
                      )}
                      {reqDoc.status === 'Accepted' && (
                        <Button
                          type="button"
                          size="sm"
                          loading={isBusy}
                          onClick={() => handleTransition(reqDoc, 'In Progress')}
                          data-testid={`svc-start-${reqDoc.requestNumber}`}
                        >
                          <Play className="h-3.5 w-3.5" /> Start
                        </Button>
                      )}
                      {['Accepted', 'In Progress', 'Preparing'].includes(reqDoc.status) && (
                        <Button
                          type="button"
                          size="sm"
                          loading={isBusy}
                          onClick={() => handleTransition(reqDoc, 'Delivered')}
                          data-testid={`svc-deliver-${reqDoc.requestNumber}`}
                        >
                          Deliver
                        </Button>
                      )}
                      {reqDoc.category === 'Transport' &&
                        !['Delivered', 'Cancelled'].includes(reqDoc.status) && (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setTransportModal(reqDoc);
                              setDispatchForm({
                                driverName: reqDoc.transportDetails?.driverName || '',
                                driverPhone: reqDoc.transportDetails?.driverPhone || '',
                                vehicleType:
                                  reqDoc.transportDetails?.vehicleType || 'Mercedes S-Class',
                                transportStatus:
                                  reqDoc.transportDetails?.transportStatus || 'DriverAssigned',
                              });
                            }}
                          >
                            <Car className="h-3.5 w-3.5" /> Dispatch
                          </Button>
                        )}
                      {['Requested', 'Pending', 'Accepted', 'In Progress'].includes(
                        reqDoc.status
                      ) && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={isBusy}
                          onClick={() => handleTransition(reqDoc, 'Cancelled')}
                        >
                          <XCircle className="h-3.5 w-3.5 text-danger" />
                        </Button>
                      )}
                    </div>
                  </div>

                  {reqDoc.status === 'Delivered' && (
                    <ServiceRatingPrompt request={reqDoc} onRated={onRefresh} />
                  )}
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(transportModal)}
        onClose={() => setTransportModal(null)}
        title={`Dispatch Chauffeur - ${transportModal?.requestNumber || ''}`}
      >
        <form onSubmit={handleSaveDispatch} className="space-y-4">
          <Input
            label="Driver Name"
            required
            placeholder="e.g. Tariq Mahmood"
            value={dispatchForm.driverName}
            onChange={(e) => setDispatchForm((f) => ({ ...f, driverName: e.target.value }))}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Driver Phone"
              placeholder="+971 50 555 0144"
              value={dispatchForm.driverPhone}
              onChange={(e) => setDispatchForm((f) => ({ ...f, driverPhone: e.target.value }))}
            />
            <Input
              label="Vehicle Type"
              value={dispatchForm.vehicleType}
              onChange={(e) => setDispatchForm((f) => ({ ...f, vehicleType: e.target.value }))}
            />
          </div>
          <Select
            label="Transport Status"
            value={dispatchForm.transportStatus}
            onChange={(e) => setDispatchForm((f) => ({ ...f, transportStatus: e.target.value }))}
            options={[
              { value: 'Confirmed', label: 'Confirmed' },
              { value: 'DriverAssigned', label: 'Driver Assigned' },
              { value: 'EnRoute', label: 'En Route' },
              { value: 'Completed', label: 'Completed & Delivered' },
            ]}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setTransportModal(null)}>
              Cancel
            </Button>
            <Button type="submit">Save Dispatch</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
