import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { Badge } from '../../../shared/components/index.js';

function formatCountdown(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function HoldCountdownBadge({ expiresAt, onExpire }) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!expiresAt) return undefined;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [expiresAt]);

  const remainingMs = expiresAt ? new Date(expiresAt).getTime() - nowMs : null;
  const expired = remainingMs !== null && remainingMs <= 0;

  useEffect(() => {
    if (expired) onExpire?.();
  }, [expired, onExpire]);

  if (!expiresAt) return null;

  const variant = expired ? 'danger' : remainingMs < 180_000 ? 'warning' : 'gold';

  return (
    <Badge variant={variant} data-testid="hold-countdown-badge">
      <Clock className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
      <span className="tabular-nums">
        {expired ? 'Hold expired' : `Suite held for ${formatCountdown(remainingMs)}`}
      </span>
    </Badge>
  );
}
