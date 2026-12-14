import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isAfter,
  isBefore,
  isSameDay,
  isSameMonth,
  isWithinInterval,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { cn } from '../utils/cn.js';

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function CalendarGrid({
  month,
  onMonthChange,
  selected,
  rangeStart,
  rangeEnd,
  onSelectDay,
  minDate,
  maxDate,
}) {
  const days = useMemo(() => {
    const start = startOfWeek(startOfMonth(month));
    const end = endOfWeek(endOfMonth(month));
    return eachDayOfInterval({ start, end });
  }, [month]);

  const isDisabled = (day) => {
    const d = startOfDay(day);
    if (minDate && isBefore(d, startOfDay(minDate))) return true;
    if (maxDate && isAfter(d, startOfDay(maxDate))) return true;
    return false;
  };

  return (
    <div className="w-72 rounded-[var(--radius-card)] border border-line bg-white p-3.5 shadow-[var(--shadow-soft)]">
      <div className="mb-3 flex items-center justify-between">
        <button
          type="button"
          onClick={() => onMonthChange(subMonths(month, 1))}
          aria-label="Previous month"
          className="rounded-[var(--radius-control)] p-1.5 text-slate hover:bg-sand hover:text-ink"
        >
          <ChevronLeft className="h-4 w-4" strokeWidth={1.5} />
        </button>
        <span className="font-serif text-lg font-medium text-ink">
          {format(month, 'MMMM yyyy')}
        </span>
        <button
          type="button"
          onClick={() => onMonthChange(addMonths(month, 1))}
          aria-label="Next month"
          className="rounded-[var(--radius-control)] p-1.5 text-slate hover:bg-sand hover:text-ink"
        >
          <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
        </button>
      </div>

      <div className="mb-1 grid grid-cols-7 text-center text-xs font-medium text-muted">
        {WEEKDAYS.map((wd) => (
          <div key={wd} className="py-1">
            {wd}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-0.5">
        {days.map((day) => {
          const disabled = isDisabled(day);
          const outside = !isSameMonth(day, month);
          const isSelected = selected && isSameDay(day, selected);
          const isStart = rangeStart && isSameDay(day, rangeStart);
          const isEnd = rangeEnd && isSameDay(day, rangeEnd);
          const inRange =
            rangeStart &&
            rangeEnd &&
            isWithinInterval(day, { start: startOfDay(rangeStart), end: startOfDay(rangeEnd) });

          return (
            <button
              key={day.toISOString()}
              type="button"
              disabled={disabled}
              onClick={() => onSelectDay(day)}
              aria-label={format(day, 'MMMM d, yyyy')}
              aria-pressed={Boolean(isSelected || isStart || isEnd)}
              className={cn(
                'tabular-nums flex h-9 w-9 items-center justify-center rounded-[var(--radius-control)] text-xs transition-colors',
                outside && 'text-muted/50',
                !outside && !isSelected && !isStart && !isEnd && 'text-ink hover:bg-sand',
                inRange && !isStart && !isEnd && 'bg-gold/15 text-ink',
                (isSelected || isStart || isEnd) && 'bg-gold font-semibold text-ink',
                disabled && 'pointer-events-none opacity-35'
              )}
            >
              {format(day, 'd')}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function DatePicker({
  id: idProp,
  label,
  value,
  onChange,
  placeholder = 'Select date',
  minDate,
  maxDate,
  error,
  disabled = false,
  className,
}) {
  const autoId = useId();
  const id = idProp || autoId;
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => (value ? new Date(value) : new Date()));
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

  const parsed = value ? new Date(value) : null;

  return (
    <div ref={rootRef} className={cn('relative flex flex-col gap-1.5', className)}>
      {label && (
        <label htmlFor={id} className="text-sm font-medium text-ink">
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        <button
          id={id}
          type="button"
          disabled={disabled}
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-invalid={Boolean(error) || undefined}
          className={cn(
            'flex w-full items-center justify-between rounded-[var(--radius-control)] border bg-white px-3.5 py-2.5 text-left text-sm transition-colors',
            error ? 'border-danger' : 'border-line hover:border-gold/70',
            disabled && 'cursor-not-allowed bg-sand/60 opacity-65'
          )}
        >
          <span className={parsed ? 'text-ink' : 'text-muted'}>
            {parsed ? format(parsed, 'MMM d, yyyy') : placeholder}
          </span>
          <Calendar className="h-4 w-4 text-muted" strokeWidth={1.5} aria-hidden="true" />
        </button>
        {parsed && !disabled && (
          <button
            type="button"
            onClick={() => onChange?.(null)}
            aria-label="Clear date"
            className="absolute right-9 rounded p-1 text-muted hover:text-ink"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      )}
      {open && (
        <div className="absolute left-0 top-full z-40 mt-1.5">
          <CalendarGrid
            month={month}
            onMonthChange={setMonth}
            selected={parsed}
            minDate={minDate}
            maxDate={maxDate}
            onSelectDay={(day) => {
              onChange?.(day);
              setOpen(false);
            }}
          />
        </div>
      )}
    </div>
  );
}

export function DateRangePicker({
  id: idProp,
  label,
  value = { from: null, to: null },
  onChange,
  placeholder = 'Check-in — Check-out',
  minDate,
  maxDate,
  error,
  disabled = false,
  className,
}) {
  const autoId = useId();
  const id = idProp || autoId;
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => (value?.from ? new Date(value.from) : new Date()));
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

  const from = value?.from ? new Date(value.from) : null;
  const to = value?.to ? new Date(value.to) : null;

  const handleSelectDay = (day) => {
    if (!from || (from && to)) {
      onChange?.({ from: day, to: null });
      return;
    }

    if (isBefore(startOfDay(day), startOfDay(from))) {
      onChange?.({ from: day, to: null });
      return;
    }

    onChange?.({ from, to: day });
    setOpen(false);
  };

  const displayValue =
    from && to
      ? `${format(from, 'MMM d, yyyy')} — ${format(to, 'MMM d, yyyy')}`
      : from
        ? `${format(from, 'MMM d, yyyy')} — Select check-out`
        : placeholder;

  return (
    <div ref={rootRef} className={cn('relative flex flex-col gap-1.5', className)}>
      {label && (
        <label htmlFor={id} className="text-sm font-medium text-ink">
          {label}
        </label>
      )}
      <button
        id={id}
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-invalid={Boolean(error) || undefined}
        className={cn(
          'flex w-full items-center justify-between rounded-[var(--radius-control)] border bg-white px-3.5 py-2.5 text-left text-sm transition-colors',
          error ? 'border-danger' : 'border-line hover:border-gold/70',
          disabled && 'cursor-not-allowed bg-sand/60 opacity-65'
        )}
      >
        <span className={from ? 'text-ink' : 'text-muted'}>{displayValue}</span>
        <Calendar className="h-4 w-4 text-muted" strokeWidth={1.5} aria-hidden="true" />
      </button>
      {error && (
        <p role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      )}
      {open && (
        <div className="absolute left-0 top-full z-40 mt-1.5">
          <CalendarGrid
            month={month}
            onMonthChange={setMonth}
            rangeStart={from}
            rangeEnd={to}
            minDate={minDate}
            maxDate={maxDate}
            onSelectDay={handleSelectDay}
          />
        </div>
      )}
    </div>
  );
}
