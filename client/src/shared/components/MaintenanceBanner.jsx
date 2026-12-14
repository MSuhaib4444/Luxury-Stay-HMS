import { useQuery } from '@tanstack/react-query';
import { Wrench } from 'lucide-react';
import { governanceApi } from '../../features/governance/api/governanceApi.js';
import { cn } from '../utils/cn.js';

export function MaintenanceBanner({ overlayHero = false, className }) {
  const { data } = useQuery({
    queryKey: ['public-system-status'],
    queryFn: () => governanceApi.getPublicSystemStatus(),
    staleTime: 60_000,
    retry: false,
  });

  if (!data) return null;

  const hasFutureSchedule =
    !data.maintenanceMode && data.startAt && !Number.isNaN(Date.parse(data.startAt));
  if (!data.maintenanceMode && !hasFutureSchedule) {
    return null;
  }

  const endLabel = data.endAt ? ` Expected completion: ${data.endAt}.` : '';

  return (
    <div
      role="status"
      data-testid="maintenance-banner"
      className={cn(
        data.maintenanceMode
          ? 'border-b border-gold/40 bg-navy px-4 py-2.5 text-xs text-ivory sm:text-sm'
          : 'border-b border-warning/40 bg-warning/10 px-4 py-2 text-xs text-ink',
        overlayHero &&
          'fixed inset-x-4 top-20 z-30 mx-auto max-w-4xl rounded-[var(--radius-card)] shadow-md',
        className
      )}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-center gap-2 text-center">
        <Wrench
          className={cn(
            'h-4 w-4 shrink-0',
            data.maintenanceMode ? 'text-gold-light' : 'text-warning'
          )}
          strokeWidth={1.5}
          aria-hidden="true"
        />
        <span>
          <strong>
            {data.maintenanceMode ? 'Scheduled Maintenance:' : 'Upcoming Maintenance:'}
          </strong>{' '}
          {data.message}
          {!data.maintenanceMode && data.startAt ? ` Starts ${data.startAt}.` : ''}
          {endLabel}
        </span>
      </div>
    </div>
  );
}
