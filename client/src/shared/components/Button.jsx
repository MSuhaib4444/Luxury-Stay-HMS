import { forwardRef } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../utils/cn.js';

const VARIANTS = {
  primary:
    'bg-gold text-ink border border-gold hover:bg-gold-light hover:border-gold-light active:translate-y-px',
  secondary:
    'bg-transparent text-ink border border-line hover:border-gold hover:bg-sand/50 active:translate-y-px',
  ghost: 'bg-transparent text-ink border border-transparent hover:bg-sand/70 active:translate-y-px',
  danger: 'bg-danger text-ivory border border-danger hover:bg-danger/90 active:translate-y-px',
};

const SIZES = {
  sm: 'h-9 px-3.5 text-sm',
  md: 'h-10 px-5 text-sm',
  lg: 'h-12 px-6 text-base',
};

export const Button = forwardRef(function Button(
  {
    variant = 'primary',
    size = 'md',
    loading = false,
    disabled = false,
    type = 'button',
    leftIcon,
    rightIcon,
    className,
    children,
    ...props
  },
  ref
) {
  const isDisabled = disabled || loading;

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] font-medium transition-all duration-[var(--duration-micro)] ease-[var(--ease-state)]',
        'disabled:pointer-events-none disabled:opacity-50',
        VARIANTS[variant] || VARIANTS.primary,
        SIZES[size] || SIZES.md,
        className
      )}
      {...props}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} aria-hidden="true" />
      ) : (
        leftIcon
      )}
      <span className="inline-flex items-center justify-center gap-2 whitespace-nowrap">
        {children}
      </span>
      {!loading && rightIcon}
    </button>
  );
});
