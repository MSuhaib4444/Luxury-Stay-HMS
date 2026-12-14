import { Check, Circle } from 'lucide-react';
import { cn } from '../../../shared/utils/cn.js';

const RULES = [
  { label: '8+ characters', test: (v) => v.length >= 8 },
  { label: 'Uppercase letter', test: (v) => /[A-Z]/.test(v) },
  { label: 'Lowercase letter', test: (v) => /[a-z]/.test(v) },
  { label: 'Number', test: (v) => /[0-9]/.test(v) },
  { label: 'Special character', test: (v) => /[^A-Za-z0-9]/.test(v) },
];

export function PasswordStrengthMeter({ password = '' }) {
  const passedCount = RULES.filter((r) => r.test(password)).length;
  const barColor =
    passedCount <= 2
      ? 'bg-danger'
      : passedCount === 3
        ? 'bg-warning'
        : passedCount === 4
          ? 'bg-gold'
          : 'bg-success';

  return (
    <div className="space-y-2 rounded-[var(--radius-control)] border border-line bg-sand/40 p-3">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-ink">Password strength</span>
        <span className="tabular-nums text-muted">{passedCount}/5</span>
      </div>
      <div className="grid grid-cols-5 gap-1">
        {RULES.map((rule, idx) => (
          <div
            key={rule.label}
            className={cn(
              'h-1.5 rounded-full transition-colors duration-200',
              idx < passedCount ? barColor : 'bg-line'
            )}
          />
        ))}
      </div>
      <ul className="grid grid-cols-2 gap-1 pt-1 text-[11px] text-slate">
        {RULES.map((rule) => {
          const ok = rule.test(password);
          return (
            <li
              key={rule.label}
              className={cn('flex items-center gap-1', ok ? 'text-success' : 'text-muted')}
            >
              {ok ? (
                <Check className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
              ) : (
                <Circle className="h-2.5 w-2.5" strokeWidth={1.5} aria-hidden="true" />
              )}
              <span>{rule.label}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
