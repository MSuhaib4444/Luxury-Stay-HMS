import { ArrowRight } from 'lucide-react';
import { Card, CardBody, CardHeader, EmptyState } from '../../../shared/components/index.js';

export function BookingFunnelCard({ funnel = [] }) {
  const coreStages = funnel.filter((f) =>
    ['Created', 'Confirmed', 'Checked-in / Stayed'].includes(f.stage)
  );
  const dropoffs = funnel.filter((f) => ['Cancelled', 'No-show'].includes(f.stage));

  if (!funnel.length || funnel[0]?.count === 0) {
    return (
      <Card data-testid="booking-funnel-card">
        <CardHeader title="Reservation Conversion Funnel" subtitle="Booking lifecycle retention" />
        <CardBody>
          <EmptyState
            title="No reservations created in window"
            description="Booking funnel ratios appear as reservations enter the selected dates."
          />
        </CardBody>
      </Card>
    );
  }

  return (
    <Card data-testid="booking-funnel-card">
      <CardHeader
        title="Reservation Conversion Funnel"
        subtitle="Progression from creation to confirmed stay & arrival"
      />
      <CardBody className="space-y-4">
        <div className="space-y-3">
          {coreStages.map((stage, idx) => {
            const width = Math.max(8, stage.ratePercent || 0);
            const barColor = idx === 0 ? 'bg-navy' : idx === 1 ? 'bg-info' : 'bg-gold';
            return (
              <div key={stage.stage} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                    {idx > 0 && <ArrowRight className="h-3 w-3 text-muted" />}
                    {stage.stage}
                  </span>
                  <span className="tabular-nums text-slate">
                    <strong>{stage.count}</strong> ({stage.ratePercent}%)
                  </span>
                </div>
                <div className="h-3 w-full overflow-hidden rounded-full bg-sand">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                    style={{ width: `${width}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-3 border-t border-line pt-3">
          {dropoffs.map((d) => (
            <div
              key={d.stage}
              className="rounded-[var(--radius-input)] border border-line bg-ivory px-3.5 py-2.5"
            >
              <p className="text-[11px] uppercase tracking-wider text-muted">{d.stage}</p>
              <p className="tabular-nums mt-0.5 font-serif text-xl font-medium text-ink">
                {d.count}{' '}
                <span className="font-sans text-xs font-normal text-danger">
                  ({d.ratePercent}%)
                </span>
              </p>
            </div>
          ))}
        </div>
      </CardBody>
    </Card>
  );
}
