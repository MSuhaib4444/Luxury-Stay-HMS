import { TOKEN_COLORS } from '../../../shared/constants/tokens.js';
import { Badge } from '../../../shared/components/index.js';

export function NpsGauge({
  score = 0,
  promoters = 0,
  passives = 0,
  detractors = 0,
  totalScored = 0,
}) {
  const clamped = Math.max(-100, Math.min(100, Number(score) || 0));
  const angleDeg = ((clamped + 100) / 200) * 180;
  const rad = ((180 - angleDeg) * Math.PI) / 180;
  const cx = 110;
  const cy = 105;
  const needleLen = 64;
  const nx = cx + needleLen * Math.cos(rad);
  const ny = cy - needleLen * Math.sin(rad);

  const label =
    totalScored === 0
      ? 'No NPS Scores Yet'
      : clamped >= 50
        ? 'World-Class Hospitality'
        : clamped >= 15
          ? 'Strong Advocacy'
          : clamped >= 0
            ? 'Mixed Sentiment'
            : 'Recovery Needed';

  const variant =
    totalScored === 0 ? 'neutral' : clamped >= 50 ? 'success' : clamped >= 0 ? 'gold' : 'danger';

  return (
    <div className="flex flex-col items-center justify-between gap-4" data-testid="nps-gauge">
      <div className="relative flex flex-col items-center">
        <svg
          viewBox="0 0 220 125"
          className="w-56 overflow-visible"
          role="img"
          aria-label={`NPS Score ${clamped}`}
        >
          <path
            d="M 30 105 A 80 80 0 0 1 190 105"
            fill="none"
            stroke={TOKEN_COLORS.sand}
            strokeWidth="14"
            strokeLinecap="round"
          />
          <path
            d="M 30 105 A 80 80 0 0 1 110 25"
            fill="none"
            stroke={TOKEN_COLORS.danger}
            strokeOpacity="0.35"
            strokeWidth="14"
            strokeLinecap="round"
          />
          <path
            d="M 110 25 A 80 80 0 0 1 153 38"
            fill="none"
            stroke={TOKEN_COLORS.warning}
            strokeOpacity="0.45"
            strokeWidth="14"
          />
          <path
            d="M 153 38 A 80 80 0 0 1 190 105"
            fill="none"
            stroke={TOKEN_COLORS.success}
            strokeOpacity="0.5"
            strokeWidth="14"
            strokeLinecap="round"
          />
          <line
            x1={cx}
            y1={cy}
            x2={nx}
            y2={ny}
            stroke={TOKEN_COLORS.navy}
            strokeWidth="3"
            strokeLinecap="round"
          />
          <circle
            cx={cx}
            cy={cy}
            r="6"
            fill={TOKEN_COLORS.gold}
            stroke={TOKEN_COLORS.navy}
            strokeWidth="2"
          />
          <text x="20" y="122" fontSize="10" fill={TOKEN_COLORS.muted}>
            -100
          </text>
          <text x="106" y="15" fontSize="10" fill={TOKEN_COLORS.muted} textAnchor="middle">
            0
          </text>
          <text x="195" y="122" fontSize="10" fill={TOKEN_COLORS.muted} textAnchor="end">
            +100
          </text>
        </svg>

        <div className="-mt-3 text-center">
          <div className="font-serif text-4xl font-semibold text-ink tabular-nums">
            {totalScored ? (clamped > 0 ? `+${clamped}` : clamped) : '—'}
          </div>
          <div className="mt-1">
            <Badge variant={variant}>{label}</Badge>
          </div>
        </div>
      </div>

      <div className="grid w-full grid-cols-3 gap-2 border-t border-line pt-3 text-center text-xs">
        <div className="rounded-[var(--radius-input)] bg-success/10 px-2 py-2">
          <p className="font-semibold text-success tabular-nums">{promoters}</p>
          <p className="text-muted">Promoters (9–10)</p>
        </div>
        <div className="rounded-[var(--radius-input)] bg-warning/10 px-2 py-2">
          <p className="font-semibold text-warning tabular-nums">{passives}</p>
          <p className="text-muted">Passives (7–8)</p>
        </div>
        <div className="rounded-[var(--radius-input)] bg-danger/10 px-2 py-2">
          <p className="font-semibold text-danger tabular-nums">{detractors}</p>
          <p className="text-muted">Detractors (0–6)</p>
        </div>
      </div>
    </div>
  );
}
