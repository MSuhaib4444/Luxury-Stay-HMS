import { motion, useReducedMotion } from 'framer-motion';
import { Award, Crown, Sparkles } from 'lucide-react';
import { Badge, Card, CardBody } from '../../../shared/components/index.js';
import { ENTRANCE_EASE } from '../../../shared/motion/index.js';

const TIER_RING_ACCENT = {
  silver: 'stroke-muted',
  gold: 'stroke-gold',
  platinum: 'stroke-navy',
};

export function LoyaltyRingCard({ loyalty, compact = false }) {
  const shouldReduceMotion = useReducedMotion();

  if (!loyalty?.account) return null;

  const { account, currentTier, nextTier, progress } = loyalty;
  const pct = Math.min(100, Math.max(0, progress?.progressPercent ?? 0));
  const radius = compact ? 42 : 52;
  const strokeWidth = compact ? 6 : 7;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (pct / 100) * circumference;
  const slug = String(currentTier?.slug || 'silver').toLowerCase();

  return (
    <Card className="overflow-hidden border-line bg-white" data-testid="loyalty-ring-card">
      <CardBody className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-5">
          <div className="relative flex shrink-0 items-center justify-center">
            <svg
              width={radius * 2 + 16}
              height={radius * 2 + 16}
              viewBox={`0 0 ${radius * 2 + 16} ${radius * 2 + 16}`}
              aria-label={`Tier progress ${pct}%`}
            >
              <circle
                cx={radius + 8}
                cy={radius + 8}
                r={radius}
                fill="none"
                strokeWidth={strokeWidth}
                className="stroke-sand"
              />
              <motion.circle
                cx={radius + 8}
                cy={radius + 8}
                r={radius}
                fill="none"
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                transform={`rotate(-90 ${radius + 8} ${radius + 8})`}
                strokeDasharray={circumference}
                initial={
                  shouldReduceMotion
                    ? { strokeDashoffset: dashOffset }
                    : { strokeDashoffset: circumference }
                }
                animate={{ strokeDashoffset: dashOffset }}
                transition={{ duration: shouldReduceMotion ? 0 : 0.85, ease: ENTRANCE_EASE }}
                className={TIER_RING_ACCENT[slug] || 'stroke-gold'}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <Crown className="h-4 w-4 text-gold" strokeWidth={1.5} />
              <span className="mt-0.5 text-sm font-semibold tabular-nums text-ink">{pct}%</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-gold">
                {currentTier?.name || 'Silver'} Circle
              </span>
              <Badge variant="gold" className="text-[11px]">
                {account.accountNumber}
              </Badge>
            </div>
            <p className="font-serif text-3xl font-semibold tabular-nums text-ink">
              {Number(account.pointsBalance || 0).toLocaleString()}{' '}
              <span className="font-sans text-sm font-normal text-muted">pts available</span>
            </p>
            <p className="text-xs text-slate">
              {nextTier ? (
                <>
                  <span className="font-medium text-ink">
                    {Number(progress?.pointsToNext || 0).toLocaleString()} pts
                  </span>{' '}
                  or{' '}
                  <span className="font-medium text-ink">
                    {progress?.nightsToNext || 0} night{progress?.nightsToNext === 1 ? '' : 's'}
                  </span>{' '}
                  to <span className="font-semibold text-gold">{nextTier.name}</span>
                </>
              ) : (
                <span className="inline-flex items-center gap-1 font-medium text-gold">
                  <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Highest circle reached — full Platinum privileges active
                </span>
              )}
            </p>
          </div>
        </div>

        {!compact && (
          <div className="grid grid-cols-3 gap-3 border-t border-line pt-4 sm:border-l sm:border-t-0 sm:pl-5 sm:pt-0">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-muted">Multiplier</p>
              <p className="mt-0.5 font-serif text-xl font-semibold tabular-nums text-ink">
                {currentTier?.pointsMultiplier || 1}x
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-muted">Stay Nights</p>
              <p className="mt-0.5 font-serif text-xl font-semibold tabular-nums text-ink">
                {account.qualifiedNights || 0}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-muted">Lifetime</p>
              <p className="mt-0.5 flex items-center gap-1 font-serif text-xl font-semibold tabular-nums text-ink">
                <Award className="h-4 w-4 text-gold" strokeWidth={1.5} />
                {Number(account.lifetimePoints || 0).toLocaleString()}
              </p>
            </div>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
