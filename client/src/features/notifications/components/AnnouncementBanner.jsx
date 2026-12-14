import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Megaphone, X } from 'lucide-react';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { Badge } from '../../../shared/components/index.js';
import { notificationsApi } from '../api/notificationsApi.js';

const STORAGE_KEY = 'ls_dismissed_announcements';

function readDismissed() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function AnnouncementBanner() {
  const accessToken = useAuthStore((s) => s.accessToken);
  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  const [dismissedIds, setDismissedIds] = useState(readDismissed);

  const { data } = useQuery({
    queryKey: ['announcements-active', selectedBranchId],
    queryFn: () =>
      notificationsApi.listActiveAnnouncements({
        ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
      }),
    enabled: Boolean(accessToken),
    retry: false,
  });

  const announcements = (data?.items || []).filter(
    (a) => a.showBanner !== false && !dismissedIds.includes(a._id)
  );

  if (announcements.length === 0) return null;

  const dismiss = (id) => {
    const next = [...new Set([...dismissedIds, id])];
    setDismissedIds(next);
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  return (
    <div className="mb-4 space-y-2" data-testid="announcement-banner-list">
      {announcements.map((a) => {
        const isCritical = a.severity === 'Critical';
        const isWarning = a.severity === 'Warning';
        return (
          <div
            key={a._id}
            role={isCritical ? 'alert' : 'status'}
            data-testid={`announcement-banner-${a._id}`}
            className={`flex items-start justify-between gap-3 rounded-[var(--radius-card)] border px-4 py-3 text-sm ${
              isCritical
                ? 'border-danger/50 bg-navy text-ivory'
                : isWarning
                  ? 'border-warning/45 bg-warning/10 text-ink'
                  : 'border-gold/40 bg-sand/70 text-ink'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {isCritical ? (
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-gold-light"
                  strokeWidth={1.5}
                />
              ) : (
                <Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-gold" strokeWidth={1.5} />
              )}
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{a.title}</span>
                  <Badge variant={isCritical ? 'danger' : isWarning ? 'warning' : 'gold'}>
                    {a.severity}
                  </Badge>
                  {a.branch?.name && (
                    <span className={`text-xs ${isCritical ? 'text-gold-light' : 'text-muted'}`}>
                      {a.branch.name}
                    </span>
                  )}
                </div>
                <p className={`mt-0.5 text-xs ${isCritical ? 'text-ivory/85' : 'text-slate'}`}>
                  {a.message}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => dismiss(a._id)}
              aria-label={`Dismiss announcement ${a.title}`}
              className={`rounded p-1 transition ${
                isCritical ? 'text-ivory/75 hover:text-ivory' : 'text-muted hover:text-ink'
              }`}
            >
              <X className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
