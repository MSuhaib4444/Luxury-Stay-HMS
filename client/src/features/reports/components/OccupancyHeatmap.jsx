import { useState } from 'react';
import { Calendar } from 'lucide-react';
import { Card, CardBody, CardHeader, EmptyState } from '../../../shared/components/index.js';
import { formatMoney } from '../../../shared/utils/format.js';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function getIntensityStyle(occ) {
  if (occ >= 90) return 'border-navy bg-navy text-ivory';
  if (occ >= 75) return 'border-gold bg-gold text-ink font-semibold';
  if (occ >= 50) return 'border-gold/60 bg-gold-light/70 text-ink';
  if (occ >= 25) return 'border-line bg-sand text-ink';
  return 'border-line/80 bg-ivory text-slate';
}

export function OccupancyHeatmap({ dailySeries = [], currency = 'USD' }) {
  const [hoveredDay, setHoveredDay] = useState(null);

  if (!dailySeries.length) {
    return (
      <Card>
        <CardHeader title="Occupancy Calendar Heatmap" subtitle="Daily room utilization density" />
        <CardBody>
          <EmptyState
            icon={Calendar}
            title="No occupancy dates in range"
            description="Adjust the reporting window to inspect daily occupancy intensity."
          />
        </CardBody>
      </Card>
    );
  }

  const firstWeekday = new Date(`${dailySeries[0].date}T00:00:00.000Z`).getUTCDay();
  const leadingBlanks = Array.from({ length: firstWeekday });

  return (
    <Card data-testid="occupancy-heatmap-card">
      <CardHeader
        title="Occupancy Calendar Heatmap"
        subtitle="Daily sold-room utilization across selected window"
        action={
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm border border-line bg-ivory" /> &lt;25%
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-sand" /> 25–49%
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-gold-light/70" /> 50–74%
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-gold" /> 75–89%
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-navy" /> 90%+
            </span>
          </div>
        }
      />
      <CardBody className="space-y-3">
        <div className="grid grid-cols-7 gap-1.5 text-center">
          {WEEKDAYS.map((wd) => (
            <div
              key={wd}
              className="pb-1 text-[11px] font-medium uppercase tracking-wider text-muted"
            >
              {wd}
            </div>
          ))}
          {leadingBlanks.map((_, idx) => (
            <div
              key={`blank-${idx}`}
              className="h-12 rounded-[var(--radius-input)] bg-transparent"
            />
          ))}
          {dailySeries.map((day) => {
            const occ = Math.round(day.occupancyPercent || 0);
            const active = hoveredDay?.date === day.date;
            return (
              <button
                key={day.date}
                type="button"
                onMouseEnter={() => setHoveredDay(day)}
                onFocus={() => setHoveredDay(day)}
                data-testid={`heatmap-cell-${day.date}`}
                className={`flex h-12 flex-col items-center justify-center rounded-[var(--radius-input)] border px-1 transition ${getIntensityStyle(
                  day.occupancyPercent || 0
                )} ${active ? 'ring-2 ring-gold ring-offset-1' : 'hover:border-gold'}`}
                aria-label={`${day.date}: ${day.occupancyPercent}% occupancy (${day.occupiedRooms} of ${day.availableRooms} rooms)`}
              >
                <span className="tabular-nums text-[10px] opacity-80">{day.date.slice(8, 10)}</span>
                <span className="tabular-nums text-xs font-medium">{occ}%</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-input)] border border-line bg-ivory px-3.5 py-2 text-xs text-slate">
          {hoveredDay ? (
            <>
              <span className="font-medium text-ink">{hoveredDay.date}</span>
              <span className="tabular-nums">
                Occupied: <strong>{hoveredDay.occupiedRooms}</strong> / {hoveredDay.availableRooms}{' '}
                ({hoveredDay.occupancyPercent}%) &middot; RevPAR:{' '}
                <strong>{formatMoney(hoveredDay.revparMinor || 0, currency)}</strong>
              </span>
            </>
          ) : (
            <span>Hover or focus any day tile to inspect room count and RevPAR.</span>
          )}
        </div>
      </CardBody>
    </Card>
  );
}
