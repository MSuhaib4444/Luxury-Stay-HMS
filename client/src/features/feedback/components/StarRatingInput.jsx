import { useState } from 'react';
import { Star } from 'lucide-react';
import { cn } from '../../../shared/utils/cn.js';

const RATING_WORDS = {
  1: 'Far Below Expectations',
  2: 'Below Expectations',
  3: 'Pleasant',
  4: 'Very Good',
  5: 'Exceptional',
};

export function StarRatingInput({
  value = 0,
  onChange,
  size = 'md',
  label,
  showHint = false,
  testIdPrefix = 'star',
}) {
  const [hoverVal, setHoverVal] = useState(0);
  const activeVal = hoverVal || Number(value) || 0;
  const iconCls = size === 'lg' ? 'h-8 w-8' : size === 'sm' ? 'h-4 w-4' : 'h-5 w-5';

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div
        role="radiogroup"
        aria-label={label || 'Star rating'}
        className="inline-flex items-center gap-1.5"
        onMouseLeave={() => setHoverVal(0)}
      >
        {[1, 2, 3, 4, 5].map((star) => {
          const filled = star <= activeVal;
          return (
            <button
              key={star}
              type="button"
              role="radio"
              aria-checked={Number(value) === star}
              aria-label={`${star} out of 5 stars${label ? ` for ${label}` : ''}`}
              onMouseEnter={() => setHoverVal(star)}
              onClick={() => onChange?.(star)}
              data-testid={`${testIdPrefix}-${star}`}
              className={cn(
                'rounded-full p-1 transition-transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-gold',
                filled ? 'text-gold' : 'text-line hover:text-gold-light'
              )}
            >
              <Star
                className={cn(iconCls, filled ? 'fill-gold text-gold' : 'text-line')}
                strokeWidth={1.5}
              />
            </button>
          );
        })}
      </div>
      {showHint && activeVal > 0 && (
        <span className="text-sm font-medium text-ink">
          {activeVal}/5 — {RATING_WORDS[activeVal]}
        </span>
      )}
    </div>
  );
}
