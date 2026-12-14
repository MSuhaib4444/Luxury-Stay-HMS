import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import { Badge } from '../../../shared/components/index.js';

const CLOSED_STATES = ['Resolved', 'Verified', 'Closed'];

export function SlaCountdownChip({ ticket }) {
  if (!ticket) return null;
  const dueIso = ticket.resolutionSlaDueAt || ticket.slaDueAt;
  if (!dueIso) return null;

  if (CLOSED_STATES.includes(ticket.status)) {
    return (
      <Badge variant={ticket.slaResolutionBreached ? 'danger' : 'success'}>
        <CheckCircle2 className="h-3 w-3" />
        {ticket.slaResolutionBreached ? 'SLA Breached' : 'SLA Met'}
      </Badge>
    );
  }

  const diffMs = new Date(dueIso).getTime() - Date.now();
  const absMins = Math.max(1, Math.round(Math.abs(diffMs) / 60_000));
  const hrs = Math.floor(absMins / 60);
  const mins = absMins % 60;
  const durationLabel = hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;

  if (diffMs < 0 || ticket.slaResolutionBreached) {
    return (
      <Badge variant="danger" data-testid="sla-breached-chip">
        <AlertTriangle className="h-3 w-3" />
        Overdue ({durationLabel})
      </Badge>
    );
  }

  const variant = diffMs <= 2 * 3_600_000 ? 'warning' : 'info';
  return (
    <Badge variant={variant} data-testid="sla-countdown-chip">
      <Clock className="h-3 w-3" />
      {durationLabel} left
    </Badge>
  );
}
