import { Fragment, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronRight, Upload } from 'lucide-react';
import { cn } from '../utils/cn.js';
import { CountUp } from '../motion/index.js';

export function Tabs({ tabs = [], activeId, onChange, className }) {
  const handleKeyDown = (e, idx) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = tabs[(idx + 1) % tabs.length];
      if (next) onChange?.(next.id);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = tabs[(idx - 1 + tabs.length) % tabs.length];
      if (prev) onChange?.(prev.id);
    }
  };

  return (
    <div className={cn('flex flex-col gap-4', className)}>
      <div role="tablist" className="flex flex-wrap gap-1 border-b border-line">
        {tabs.map((tab, idx) => {
          const active = tab.id === activeId;
          return (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              disabled={tab.disabled}
              onClick={() => onChange?.(tab.id)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              className={cn(
                '-mb-px border-b-2 px-4 py-2.5 text-sm font-medium transition-colors',
                active
                  ? 'border-gold text-ink'
                  : 'border-transparent text-muted hover:border-line hover:text-ink',
                tab.disabled && 'pointer-events-none opacity-45'
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      <div>
        {tabs.map((tab) =>
          tab.id === activeId ? (
            <div key={tab.id} role="tabpanel">
              {tab.content}
            </div>
          ) : null
        )}
      </div>
    </div>
  );
}

export function Dropdown({ trigger, items = [], align = 'right', className }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onOutside = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    };
    const onEsc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={cn('relative inline-block', className)}>
      <div onClick={() => setOpen((prev) => !prev)}>{trigger}</div>
      {open && (
        <div
          role="menu"
          className={cn(
            'absolute z-40 mt-1.5 min-w-44 rounded-[var(--radius-card)] border border-line bg-white py-1.5 shadow-[var(--shadow-soft)]',
            align === 'right' ? 'right-0' : 'left-0'
          )}
        >
          {items.map((item, idx) => (
            <button
              key={item.id || idx}
              role="menuitem"
              type="button"
              disabled={item.disabled}
              onClick={() => {
                setOpen(false);
                item.onClick?.();
              }}
              className={cn(
                'flex w-full items-center gap-2 px-3.5 py-2 text-left text-sm transition-colors hover:bg-sand/70',
                item.danger ? 'text-danger' : 'text-ink',
                item.disabled && 'pointer-events-none opacity-45'
              )}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Tooltip({ content, children, className }) {
  const [visible, setVisible] = useState(false);

  return (
    <span
      className={cn('relative inline-flex', className)}
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
      onFocus={() => setVisible(true)}
      onBlur={() => setVisible(false)}
    >
      {children}
      {visible && content && (
        <span
          role="tooltip"
          className="pointer-events-none absolute bottom-full left-1/2 z-40 mb-2 -translate-x-1/2 whitespace-nowrap rounded-[var(--radius-control)] bg-ink px-2.5 py-1 text-xs text-ivory shadow-sm"
        >
          {content}
        </span>
      )}
    </span>
  );
}

const AVATAR_SIZES = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-12 w-12 text-base',
};

export function Avatar({ src, name = '', size = 'md', className }) {
  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0].toUpperCase())
    .join('');

  if (src) {
    return (
      <img
        src={src}
        alt={name || 'Avatar'}
        className={cn(
          'rounded-full border border-line object-cover',
          AVATAR_SIZES[size],
          className
        )}
      />
    );
  }

  return (
    <span
      aria-label={name || 'Avatar'}
      className={cn(
        'inline-flex items-center justify-center rounded-full border border-gold/40 bg-navy font-medium text-ivory',
        AVATAR_SIZES[size],
        className
      )}
    >
      {initials || 'LS'}
    </span>
  );
}

export function Breadcrumbs({ items = [], className }) {
  return (
    <nav
      aria-label="Breadcrumb"
      className={cn('flex items-center gap-1.5 text-xs text-muted', className)}
    >
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <Fragment key={item.label}>
            {idx > 0 && (
              <ChevronRight
                className="h-3.5 w-3.5 text-muted/70"
                strokeWidth={1.5}
                aria-hidden="true"
              />
            )}
            {item.to && !isLast ? (
              <Link to={item.to} className="hover:text-ink hover:underline">
                {item.label}
              </Link>
            ) : (
              <span className={isLast ? 'font-medium text-ink' : undefined}>{item.label}</span>
            )}
          </Fragment>
        );
      })}
    </nav>
  );
}

export function PageHeader({ eyebrow, title, subtitle, breadcrumbs, actions, className }) {
  return (
    <header
      className={cn(
        'mb-8 flex flex-col gap-4 border-b border-line pb-6 md:flex-row md:items-end md:justify-between',
        className
      )}
    >
      <div>
        {breadcrumbs && <Breadcrumbs items={breadcrumbs} className="mb-2" />}
        {eyebrow && <p className="eyebrow mb-1.5">{eyebrow}</p>}
        <h1 className="font-serif text-3xl font-medium tracking-tight text-ink md:text-4xl">
          {title}
        </h1>
        {subtitle && <p className="mt-1.5 max-w-2xl text-sm text-slate">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
    </header>
  );
}

export function StatTile({
  label,
  value,
  formatter,
  delta,
  trend = 'neutral',
  icon: Icon,
  className,
}) {
  const trendColor =
    trend === 'up' ? 'text-success' : trend === 'down' ? 'text-danger' : 'text-muted';

  return (
    <div
      className={cn(
        'min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-line bg-white p-5 shadow-[var(--shadow-soft)]',
        className
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 text-xs font-medium uppercase tracking-wider text-muted">
          {label}
        </span>
        {Icon && (
          <Icon className="h-4 w-4 shrink-0 text-gold" strokeWidth={1.5} aria-hidden="true" />
        )}
      </div>
      <div className="tabular-nums mt-2.5 break-words font-serif text-2xl font-semibold leading-tight text-ink sm:text-[1.65rem]">
        <CountUp value={value} formatter={formatter} />
      </div>
      {delta && <p className={cn('mt-1 text-xs font-medium', trendColor)}>{delta}</p>}
    </div>
  );
}

export function Stepper({ steps = [], currentStep = 0, showProgressBar = false, className }) {
  const maxIdx = Math.max(1, steps.length - 1);
  const progressPct = Math.min(100, Math.max(0, Math.round((currentStep / maxIdx) * 100)));

  return (
    <div className={cn('space-y-3', className)}>
      <ol className="flex flex-wrap items-center gap-3 md:gap-6">
        {steps.map((step, idx) => {
          const done = idx < currentStep;
          const active = idx === currentStep;
          return (
            <li
              key={step.label || step}
              aria-current={active ? 'step' : undefined}
              className="flex items-center gap-2.5"
            >
              <span
                className={cn(
                  'tabular-nums flex h-7 w-7 items-center justify-center rounded-full border text-xs font-semibold transition-colors duration-300',
                  done && 'border-success bg-success text-ivory',
                  active && 'border-gold bg-gold text-ink',
                  !done && !active && 'border-line bg-white text-slate'
                )}
              >
                {done ? (
                  <Check className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                ) : (
                  idx + 1
                )}
              </span>
              <span
                className={cn(
                  'text-sm transition-colors duration-300',
                  active ? 'font-semibold text-ink' : done ? 'text-ink' : 'text-slate'
                )}
              >
                {step.label || step}
              </span>
            </li>
          );
        })}
      </ol>
      {showProgressBar && (
        <div aria-hidden="true" className="h-1 w-full overflow-hidden rounded-full bg-sand">
          <div
            className="h-full rounded-full bg-gold transition-all duration-500 ease-[var(--ease-entrance)]"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      )}
    </div>
  );
}

export function FileDropzone({
  label = 'Upload files',
  hint = 'PNG, JPG, or PDF up to 5MB',
  accept,
  multiple = false,
  onFiles,
  error,
  className,
}) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);

  const handleFiles = (fileList) => {
    if (!fileList || fileList.length === 0) return;
    onFiles?.(Array.from(fileList));
  };

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label && <span className="text-sm font-medium text-ink">{label}</span>}
      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={cn(
          'flex cursor-pointer flex-col items-center justify-center rounded-[var(--radius-card)] border border-dashed px-6 py-8 text-center transition-colors',
          dragging ? 'border-gold bg-gold/10' : 'border-line bg-ivory/60 hover:border-gold/70',
          error && 'border-danger'
        )}
      >
        <Upload className="mb-2 h-6 w-6 text-gold" strokeWidth={1.5} aria-hidden="true" />
        <p className="text-sm font-medium text-ink">Click to browse or drag and drop</p>
        <p className="mt-1 text-xs text-muted">{hint}</p>
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          onChange={(e) => handleFiles(e.target.files)}
          className="sr-only"
        />
      </div>
      {error && (
        <p role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
