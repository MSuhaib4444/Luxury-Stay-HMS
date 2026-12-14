import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowRightLeft,
  BedDouble,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Crown,
  DoorOpen,
  FileDown,
  KeyRound,
  LogIn,
  LogOut,
  MessageSquarePlus,
  Search,
  UserPlus,
  Wrench,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  PageHeader,
  Select,
  Skeleton,
  StatTile,
  StatusPill,
  Tabs,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { formatDate, formatMoney } from '../../../shared/utils/format.js';
import { useReservationSocket } from '../../reservations/hooks/useReservationSocket.js';
import { formatIsoRange } from '../../reservations/utils/bookingStyles.js';
import { servicesApi } from '../../services/api/servicesApi.js';
import { WakeUpCallBoard } from '../../services/components/WakeUpCallBoard.jsx';
import { frontDeskApi } from '../api/frontDeskApi.js';
import { CheckInWizardModal } from '../components/CheckInWizardModal.jsx';
import { CheckOutModal } from '../components/CheckOutModal.jsx';
import { EarlyDepartureDialog } from '../components/EarlyDepartureDialog.jsx';
import { ExtendStayDialog } from '../components/ExtendStayDialog.jsx';
import { RoomChangeDialog } from '../components/RoomChangeDialog.jsx';
import { WalkInCheckInModal } from '../components/WalkInCheckInModal.jsx';

function guestDisplay(b) {
  const fn = b.contact?.firstName || b.guest?.firstName || '';
  const ln = b.contact?.lastName || b.guest?.lastName || '';
  return `${fn} ${ln}`.trim() || 'Guest';
}

function assignedRoomLabel(b) {
  const rooms = (b.lines || [])
    .flatMap((l) => l.assignedRooms || [])
    .map((r) => r.roomNumber || r)
    .filter(Boolean);
  return rooms.length ? rooms.map((n) => `Room ${n}`).join(', ') : 'Unassigned';
}

export default function FrontDeskDashboardPage() {
  const queryClient = useQueryClient();
  const { can } = usePermission();
  const user = useAuthStore((s) => s.user);
  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  const activeBranchId =
    selectedBranchId || user?.branches?.[0]?._id || user?.branches?.[0] || undefined;

  const { connectionState } = useReservationSocket({ branchId: activeBranchId });

  const [activeTab, setActiveTab] = useState('arrivals');
  const [search, setSearch] = useState('');
  const [checkInBookingId, setCheckInBookingId] = useState(null);
  const [checkOutBookingId, setCheckOutBookingId] = useState(null);
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [roomChangeBooking, setRoomChangeBooking] = useState(null);
  const [extendBooking, setExtendBooking] = useState(null);
  const [earlyDepartureBooking, setEarlyDepartureBooking] = useState(null);
  const [lateRequestBooking, setLateRequestBooking] = useState(null);
  const [lateReqTime, setLateReqTime] = useState('15:00');
  const [lateReqReason, setLateReqReason] = useState('');
  const [lateSubmitting, setLateSubmitting] = useState(false);

  const [shiftName, setShiftName] = useState('Morning');
  const [openIssuesCount, setOpenIssuesCount] = useState('0');
  const [handoverNotes, setHandoverNotes] = useState('');
  const [handoverSubmitting, setHandoverSubmitting] = useState(false);
  const [ackNotesById, setAckNotesById] = useState({});

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['front-desk-dashboard', activeBranchId || 'default'],
    queryFn: () => frontDeskApi.getDashboard({ branchId: activeBranchId }),
  });

  const wakeUpQuery = useQuery({
    queryKey: ['wake-up-calls', activeBranchId || 'default'],
    queryFn: () =>
      servicesApi.listWakeUpCalls({ branchId: activeBranchId }).catch(() => ({ items: [] })),
    enabled: activeTab === 'tasks',
  });

  const branchRoomsQuery = useQuery({
    queryKey: ['front-desk-branch-rooms', activeBranchId || 'default'],
    queryFn: () =>
      frontDeskApi.listBranchRooms({ branchId: activeBranchId }).catch(() => ({ items: [] })),
    enabled: activeTab === 'tasks',
  });

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['front-desk-dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['wake-up-calls'] });
    queryClient.invalidateQueries({ queryKey: ['reservation-day-lists'] });
    queryClient.invalidateQueries({ queryKey: ['reservation-calendar'] });
  };

  const needle = search.trim().toLowerCase();
  const filterList = useMemo(
    () =>
      (list = []) => {
        if (!needle) return list;
        return list.filter((b) =>
          [b.reference, guestDisplay(b), b.contact?.email, b.guest?.email, assignedRoomLabel(b)]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
            .includes(needle)
        );
      },
    [needle]
  );

  const currency = data?.branch?.currency || 'USD';
  const kpis = data?.kpis || {
    arrivalsDue: 0,
    inHouse: 0,
    departuresDue: 0,
    readyRooms: 0,
    pendingLateCheckouts: 0,
    unacknowledgedHandovers: 0,
  };

  const handleDownloadRegCard = async (b) => {
    try {
      const blob = await frontDeskApi.downloadRegistrationCardPdf(b._id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `registration-${b.reference}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to generate registration card PDF');
    }
  };

  const handleSubmitLateRequest = async (e) => {
    e.preventDefault();
    if (!lateRequestBooking) return;
    setLateSubmitting(true);
    try {
      await frontDeskApi.requestLateCheckout(lateRequestBooking._id, {
        requestedTime: lateReqTime,
        reason: lateReqReason.trim(),
      });
      toast.success('Late check-out request logged.');
      setLateRequestBooking(null);
      setLateReqReason('');
      refreshAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to submit late check-out request');
    } finally {
      setLateSubmitting(false);
    }
  };

  const handleDecideLateCheckout = async (bookingId, decision, waiveFee = false) => {
    try {
      await frontDeskApi.decideLateCheckout(bookingId, {
        decision,
        waiveFee,
        reviewNotes:
          decision === 'Approved' ? 'Approved from front desk' : 'Declined due to arrival demand',
      });
      toast.success(`Late check-out ${decision.toLowerCase()}.`);
      refreshAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to update late check-out request');
    }
  };

  const handleCreateHandover = async (e) => {
    e.preventDefault();
    if (!handoverNotes.trim() || handoverNotes.trim().length < 3) {
      toast.error('Please enter shift handover notes.');
      return;
    }
    setHandoverSubmitting(true);
    try {
      await frontDeskApi.createHandover({
        branchId: data?.branch?._id || activeBranchId,
        shiftName,
        notes: handoverNotes.trim(),
        openIssuesCount: Number(openIssuesCount || 0),
      });
      setHandoverNotes('');
      setOpenIssuesCount('0');
      toast.success('Shift handover note logged.');
      refreshAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to create shift handover');
    } finally {
      setHandoverSubmitting(false);
    }
  };

  const handleAcknowledgeHandover = async (handoverId) => {
    try {
      await frontDeskApi.acknowledgeHandover(handoverId, {
        acknowledgementNotes: ackNotesById[handoverId] || '',
      });
      toast.success('Shift handover acknowledged.');
      refreshAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to acknowledge handover');
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-20 w-full" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <ErrorState
        title="Unable to load Front Desk"
        description="Could not retrieve arrivals, departures, or in-house records."
        onRetry={refetch}
      />
    );
  }

  const arrivalsFiltered = filterList(data.arrivalsDue);
  const inHouseFiltered = filterList(data.inHouse);
  const departuresFiltered = filterList(data.departuresDue);

  const renderStayBadges = (b) => (
    <div className="flex flex-wrap items-center gap-1.5">
      <StatusPill status={b.status} />
      {b.preCheckIn?.status === 'Ready' && (
        <Badge variant="success" data-testid={`badge-precheckedin-${b.reference}`}>
          Pre-Checked-In
          {b.preCheckIn.estimatedArrivalTime ? ` · ${b.preCheckIn.estimatedArrivalTime}` : ''}
        </Badge>
      )}
      {b.guestLoyalty?.tierName && (
        <Badge variant="gold" data-testid={`badge-loyalty-${b.reference}`}>
          <Crown className="mr-1 h-3 w-3" strokeWidth={1.5} />
          {b.guestLoyalty.tierName}
          {b.guestLoyalty.lateCheckoutHours > 0
            ? ` (+${b.guestLoyalty.lateCheckoutHours}h out)`
            : ''}
        </Badge>
      )}
      {b.upgradeRequest?.requested && (
        <Badge variant="info">Upgrade Req ({b.upgradeRequest.status})</Badge>
      )}
      {(b.guest?.isVip || (b.guest?.vipTier && b.guest.vipTier !== 'None')) &&
        !b.guestLoyalty?.tierName && (
          <Badge variant="gold">
            <Crown className="mr-1 h-3 w-3" strokeWidth={1.5} />
            VIP
          </Badge>
        )}
      {b.guest?.doNotRent && <Badge variant="danger">DNR Alert</Badge>}
      {b.lateCheckoutRequest?.status && b.lateCheckoutRequest.status !== 'None' && (
        <Badge variant={b.lateCheckoutRequest.status === 'Approved' ? 'success' : 'warning'}>
          Late Out {b.lateCheckoutRequest.requestedTime} ({b.lateCheckoutRequest.status})
        </Badge>
      )}
    </div>
  );

  const tabs = [
    {
      id: 'arrivals',
      label: `Arrivals Due (${kpis.arrivalsDue})`,
      content:
        arrivalsFiltered.length === 0 ? (
          <EmptyState
            title="No arrivals matching filter"
            description="Confirmed arrivals for today will appear here."
          />
        ) : (
          <div className="space-y-3" data-testid="front-desk-arrivals-list">
            {arrivalsFiltered.map((b) => (
              <Card key={b._id} className="p-4">
                <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink">{b.reference}</span>
                      <span className="text-sm font-medium text-ink">{guestDisplay(b)}</span>
                      {renderStayBadges(b)}
                    </div>
                    <p className="text-xs text-slate">
                      {formatIsoRange(b.checkIn, b.checkOut)} ·{' '}
                      {(b.lines || [])
                        .map((l) => `${l.quantity}× ${l.roomType?.name || 'Suite'}`)
                        .join(', ')}{' '}
                      · <strong className="text-ink">{assignedRoomLabel(b)}</strong>
                    </p>
                    {b.specialRequests && (
                      <p className="text-xs text-gold">Request: {b.specialRequests}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      leftIcon={<FileDown className="h-3.5 w-3.5" strokeWidth={1.5} />}
                      onClick={() => handleDownloadRegCard(b)}
                    >
                      Reg Card
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={b.status !== 'Confirmed'}
                      leftIcon={<LogIn className="h-3.5 w-3.5" strokeWidth={1.5} />}
                      onClick={() => setCheckInBookingId(b._id)}
                      data-testid={`front-desk-checkin-btn-${b.reference}`}
                    >
                      Check In
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        ),
    },
    {
      id: 'inhouse',
      label: `In-House (${kpis.inHouse})`,
      content:
        inHouseFiltered.length === 0 ? (
          <EmptyState
            title="No in-house guests matching filter"
            description="Checked-in guests appear here for during-stay service and departure."
          />
        ) : (
          <div className="space-y-3" data-testid="front-desk-inhouse-list">
            {inHouseFiltered.map((b) => (
              <Card key={b._id} className="p-4">
                <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink">{b.reference}</span>
                      <span className="text-sm font-medium text-ink">{guestDisplay(b)}</span>
                      {renderStayBadges(b)}
                    </div>
                    <p className="text-xs text-slate">
                      <strong className="text-ink">{assignedRoomLabel(b)}</strong> ·{' '}
                      {formatIsoRange(b.checkIn, b.checkOut)} · Folio Balance:{' '}
                      <strong
                        className={`tabular-nums ${(b.folio?.balanceMinor || 0) > 0 ? 'text-danger' : 'text-success'}`}
                      >
                        {formatMoney(b.folio?.balanceMinor ?? 0, currency)}
                      </strong>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      leftIcon={<ArrowRightLeft className="h-3.5 w-3.5" strokeWidth={1.5} />}
                      onClick={() => setRoomChangeBooking(b)}
                      data-testid={`room-change-btn-${b.reference}`}
                    >
                      Room Change
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      leftIcon={<CalendarClock className="h-3.5 w-3.5" strokeWidth={1.5} />}
                      onClick={() => setExtendBooking(b)}
                      data-testid={`extend-stay-btn-${b.reference}`}
                    >
                      Extend
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      leftIcon={<DoorOpen className="h-3.5 w-3.5" strokeWidth={1.5} />}
                      onClick={() => setEarlyDepartureBooking(b)}
                      data-testid={`early-departure-btn-${b.reference}`}
                    >
                      Early Out
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      leftIcon={<Clock className="h-3.5 w-3.5" strokeWidth={1.5} />}
                      onClick={() => setLateRequestBooking(b)}
                      data-testid={`late-checkout-req-btn-${b.reference}`}
                    >
                      Late Out
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      leftIcon={<LogOut className="h-3.5 w-3.5" strokeWidth={1.5} />}
                      onClick={() => setCheckOutBookingId(b._id)}
                      data-testid={`front-desk-checkout-btn-${b.reference}`}
                    >
                      Check Out
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        ),
    },
    {
      id: 'departures',
      label: `Departures Due (${kpis.departuresDue})`,
      content:
        departuresFiltered.length === 0 ? (
          <EmptyState
            title="No departures due today"
            description="Guests scheduled to depart today will appear here."
          />
        ) : (
          <div className="space-y-3" data-testid="front-desk-departures-list">
            {departuresFiltered.map((b) => (
              <Card key={b._id} className="p-4">
                <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink">{b.reference}</span>
                      <span className="text-sm font-medium text-ink">{guestDisplay(b)}</span>
                      {renderStayBadges(b)}
                    </div>
                    <p className="text-xs text-slate">
                      <strong className="text-ink">{assignedRoomLabel(b)}</strong> · Balance Due:{' '}
                      <strong
                        className={`tabular-nums ${(b.folio?.balanceMinor || 0) > 0 ? 'text-danger' : 'text-success'}`}
                      >
                        {formatMoney(b.folio?.balanceMinor ?? 0, currency)}
                      </strong>
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    leftIcon={<LogOut className="h-3.5 w-3.5" strokeWidth={1.5} />}
                    onClick={() => setCheckOutBookingId(b._id)}
                    data-testid={`departure-checkout-btn-${b.reference}`}
                  >
                    Open Check-Out
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        ),
    },
    {
      id: 'alerts',
      label: `VIP & Late Out (${data.vipAlerts?.length || 0}/${kpis.pendingLateCheckouts})`,
      content: (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader
              title="VIP & Special Attention Guests"
              subtitle="Arrivals & in-house guests requiring elevated care"
            />
            <CardBody className="space-y-2.5">
              {(data.vipAlerts || []).length === 0 ? (
                <p className="text-sm text-muted">No VIP or alert flags on today&apos;s roster.</p>
              ) : (
                data.vipAlerts.map((b) => (
                  <div
                    key={b._id}
                    className="flex items-center justify-between rounded border border-line bg-ivory/60 p-3 text-sm"
                  >
                    <div>
                      <p className="font-medium text-ink">
                        {guestDisplay(b)} ({b.reference})
                      </p>
                      <p className="text-xs text-slate">
                        {assignedRoomLabel(b)} · {b.specialRequests || 'VIP hospitality protocol'}
                      </p>
                    </div>
                    {renderStayBadges(b)}
                  </div>
                ))
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Pending Late Check-Out Requests"
              subtitle="Approve with fee, waive, or decline"
            />
            <CardBody className="space-y-2.5">
              {(data.pendingLateCheckoutRequests || []).length === 0 ? (
                <p className="text-sm text-muted">No pending late check-out requests.</p>
              ) : (
                data.pendingLateCheckoutRequests.map((b) => (
                  <div
                    key={b._id}
                    className="space-y-2 rounded border border-warning/40 bg-warning/5 p-3 text-sm"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-ink">
                        {b.reference} · {guestDisplay(b)} ({assignedRoomLabel(b)})
                      </span>
                      <Badge variant="warning">{b.lateCheckoutRequest?.requestedTime}</Badge>
                    </div>
                    <p className="text-xs text-slate">
                      {b.lateCheckoutRequest?.reason || 'No reason provided'} · Fee:{' '}
                      {formatMoney(b.lateCheckoutRequest?.feeMinor || 0, currency)}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => handleDecideLateCheckout(b._id, 'Approved', false)}
                        data-testid={`approve-late-checkout-${b.reference}`}
                      >
                        Approve with Fee
                      </Button>
                      {can('billing.override') && (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => handleDecideLateCheckout(b._id, 'Approved', true)}
                        >
                          Approve &amp; Waive
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => handleDecideLateCheckout(b._id, 'Declined', false)}
                      >
                        Decline
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </CardBody>
          </Card>
        </div>
      ),
    },
    {
      id: 'tasks',
      label: 'Tasks & Wake-Up Calls',
      content: (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Card>
            <CardHeader title="Room Readiness" subtitle="Current branch inventory breakdown" />
            <CardBody className="space-y-2 text-sm">
              {Object.entries(data.tasksSummary?.roomStatusCounts || {}).map(([status, count]) => (
                <div
                  key={status}
                  className="flex items-center justify-between border-b border-line/60 pb-1.5"
                >
                  <StatusPill status={status} />
                  <strong className="tabular-nums text-ink">{count}</strong>
                </div>
              ))}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Housekeeping & Engineering" subtitle="Open operational workload" />
            <CardBody className="space-y-3 text-sm">
              <div className="flex items-center justify-between rounded border border-line bg-ivory/60 p-3">
                <span className="inline-flex items-center gap-2 font-medium text-ink">
                  <ClipboardCheck className="h-4 w-4 text-gold" strokeWidth={1.5} />
                  Open Housekeeping Tasks
                </span>
                <strong className="tabular-nums text-ink">
                  {data.tasksSummary?.housekeepingOpenCount ?? 0}
                </strong>
              </div>
              <div className="flex items-center justify-between rounded border border-line bg-ivory/60 p-3">
                <span className="inline-flex items-center gap-2 font-medium text-ink">
                  <Wrench className="h-4 w-4 text-gold" strokeWidth={1.5} />
                  Open Maintenance Tickets
                </span>
                <strong className="tabular-nums text-ink">
                  {data.tasksSummary?.maintenanceOpenCount ?? 0}
                </strong>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Wake-Up Calls" subtitle="Guest Services dispatch" />
            <CardBody className="space-y-3 text-sm text-slate">
              <WakeUpCallBoard
                calls={wakeUpQuery.data?.items || []}
                rooms={branchRoomsQuery.data?.items || []}
                branchId={activeBranchId}
                canManage={can('checkin.execute') || can('services.write')}
                onRefresh={refreshAll}
                compact
              />
            </CardBody>
          </Card>
        </div>
      ),
    },
    {
      id: 'handovers',
      label: `Shift Handover (${kpis.unacknowledgedHandovers} pending)`,
      content: (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-5" data-testid="handovers-panel">
          <Card className="lg:col-span-2">
            <CardHeader
              title="Log Shift Handover"
              subtitle="Pass notes cleanly to the next receptionist"
            />
            <CardBody>
              <form onSubmit={handleCreateHandover} className="space-y-3">
                <Select
                  label="Shift"
                  value={shiftName}
                  onChange={(e) => setShiftName(e.target.value)}
                  options={[
                    { value: 'Morning', label: 'Morning Shift' },
                    { value: 'Evening', label: 'Evening Shift' },
                    { value: 'Night', label: 'Night Shift' },
                  ]}
                  data-testid="handover-shift-select"
                />
                <Input
                  label="Open Issues / Follow-Ups Count"
                  type="number"
                  min="0"
                  value={openIssuesCount}
                  onChange={(e) => setOpenIssuesCount(e.target.value)}
                />
                <Textarea
                  label="Handover Notes"
                  required
                  placeholder="Key exceptions, VIP arrivals, pending folio balances, luggage storage…"
                  value={handoverNotes}
                  onChange={(e) => setHandoverNotes(e.target.value)}
                  data-testid="handover-notes-input"
                />
                <Button
                  type="submit"
                  loading={handoverSubmitting}
                  leftIcon={<MessageSquarePlus className="h-4 w-4" strokeWidth={1.5} />}
                  data-testid="handover-submit-btn"
                >
                  Log Handover Note
                </Button>
              </form>
            </CardBody>
          </Card>

          <Card className="lg:col-span-3">
            <CardHeader
              title="Recent Shift Handovers"
              subtitle="Incoming receptionist acknowledgement log"
            />
            <CardBody className="space-y-3">
              {(data.handovers || []).length === 0 ? (
                <p className="text-sm text-muted">No shift handover notes logged yet.</p>
              ) : (
                data.handovers.map((h) => {
                  const isOwn =
                    String(h.outgoingStaff?._id || h.outgoingStaff) === String(user?.id);
                  return (
                    <div
                      key={h._id}
                      data-testid={`handover-card-${h._id}`}
                      className="space-y-2 rounded-[var(--radius-control)] border border-line bg-ivory/60 p-3.5 text-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge variant="gold">{h.shiftName}</Badge>
                          <span className="font-medium text-ink">
                            By {h.outgoingStaff?.firstName} {h.outgoingStaff?.lastName}
                          </span>
                          <span className="text-xs text-muted">
                            · {formatDate(h.handedOverAt, 'MMM d, HH:mm')}
                          </span>
                        </div>
                        <Badge variant={h.status === 'Acknowledged' ? 'success' : 'warning'}>
                          {h.status}
                        </Badge>
                      </div>
                      <p className="text-xs text-ink">{h.notes}</p>
                      <p className="text-xs text-muted">
                        Open issues: {h.openIssuesCount} · Snapshot:{' '}
                        {h.snapshot?.arrivalsPending ?? 0} arrivals, {h.snapshot?.inHouseCount ?? 0}{' '}
                        in-house
                      </p>

                      {h.status === 'Acknowledged' ? (
                        <div className="flex items-center gap-1.5 text-xs text-success">
                          <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                          <span>
                            Acknowledged by {h.acknowledgedBy?.firstName}{' '}
                            {h.acknowledgedBy?.lastName}
                            {h.acknowledgementNotes ? ` — "${h.acknowledgementNotes}"` : ''}
                          </span>
                        </div>
                      ) : isOwn ? (
                        <p className="text-xs text-muted">
                          Awaiting acknowledgement by next incoming receptionist.
                        </p>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <Input
                            placeholder="Optional acknowledgement note"
                            value={ackNotesById[h._id] || ''}
                            onChange={(e) =>
                              setAckNotesById((p) => ({ ...p, [h._id]: e.target.value }))
                            }
                            className="flex-1"
                          />
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleAcknowledgeHandover(h._id)}
                            data-testid={`acknowledge-handover-btn-${h._id}`}
                          >
                            Acknowledge Shift
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </CardBody>
          </Card>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6" data-testid="front-desk-page">
      <PageHeader
        eyebrow="Front Office Operations"
        title="Front Desk"
        subtitle={`${data.branch?.name || 'Property'} · Arrivals, departures, room readiness, and shift handover`}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <Badge variant={connectionState === 'connected' ? 'success' : 'warning'}>
              {connectionState === 'connected' ? 'Live Sync' : 'Reconnecting'}
            </Badge>
            <Button
              type="button"
              leftIcon={<UserPlus className="h-4 w-4" strokeWidth={1.5} />}
              onClick={() => setWalkInOpen(true)}
              data-testid="open-walkin-btn"
            >
              Walk-In Check-In
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
        <StatTile label="Arrivals Due" value={kpis.arrivalsDue} icon={LogIn} />
        <StatTile label="In-House" value={kpis.inHouse} icon={BedDouble} />
        <StatTile label="Departures Due" value={kpis.departuresDue} icon={LogOut} />
        <StatTile label="Ready Rooms" value={kpis.readyRooms} icon={KeyRound} />
        <StatTile label="Late Out Requests" value={kpis.pendingLateCheckouts} icon={Clock} />
        <StatTile label="Open Handovers" value={kpis.unacknowledgedHandovers} icon={AlertCircle} />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-60 max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <Input
            placeholder="Search guest name, booking ref, or room number…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            inputClassName="pl-9"
            data-testid="front-desk-search"
          />
        </div>
      </div>

      <Tabs tabs={tabs} activeId={activeTab} onChange={setActiveTab} />

      <CheckInWizardModal
        open={Boolean(checkInBookingId)}
        bookingId={checkInBookingId}
        onClose={() => setCheckInBookingId(null)}
        onCheckedIn={refreshAll}
      />

      <WalkInCheckInModal
        open={walkInOpen}
        branchId={data.branch?._id || activeBranchId}
        currency={currency}
        onClose={() => setWalkInOpen(false)}
        onCompleted={refreshAll}
      />

      <CheckOutModal
        open={Boolean(checkOutBookingId)}
        bookingId={checkOutBookingId}
        onClose={() => setCheckOutBookingId(null)}
        onCheckedOut={refreshAll}
      />

      <RoomChangeDialog
        open={Boolean(roomChangeBooking)}
        booking={roomChangeBooking}
        onClose={() => setRoomChangeBooking(null)}
        onCompleted={refreshAll}
      />

      <ExtendStayDialog
        open={Boolean(extendBooking)}
        booking={extendBooking}
        onClose={() => setExtendBooking(null)}
        onCompleted={refreshAll}
      />

      <EarlyDepartureDialog
        open={Boolean(earlyDepartureBooking)}
        booking={earlyDepartureBooking}
        onClose={() => setEarlyDepartureBooking(null)}
        onCompleted={refreshAll}
      />

      <Modal
        open={Boolean(lateRequestBooking)}
        onClose={() => setLateRequestBooking(null)}
        title="Request Late Check-Out"
        subtitle={
          lateRequestBooking
            ? `${lateRequestBooking.reference} · Standard check-out ${data.branch?.checkOutTime || '12:00'}`
            : undefined
        }
        size="sm"
      >
        <form onSubmit={handleSubmitLateRequest} className="space-y-4">
          <Input
            label="Requested Departure Time (HH:MM)"
            required
            placeholder="15:00"
            value={lateReqTime}
            onChange={(e) => setLateReqTime(e.target.value)}
          />
          <Textarea
            label="Notes / Reason"
            placeholder="e.g. Evening flight departure"
            value={lateReqReason}
            onChange={(e) => setLateReqReason(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setLateRequestBooking(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={lateSubmitting}>
              Submit Request
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
