import { forwardRef, useId, useState } from 'react';
import { ChevronDown, Eye, EyeOff } from 'lucide-react';
import { cn } from '../utils/cn.js';

function FieldWrapper({ id, label, hint, error, required, children, className }) {
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label && (
        <label htmlFor={id} className="text-sm font-medium text-ink">
          {label}
          {required && (
            <span className="ml-1 text-danger" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}
      {children(describedBy || undefined)}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-xs text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

const baseInputClass =
  'w-full rounded-[var(--radius-control)] border bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/80 transition-colors duration-[var(--duration-micro)] disabled:cursor-not-allowed disabled:bg-sand/60 disabled:opacity-65';

export const Input = forwardRef(function Input(
  { id: idProp, label, hint, error, required, className, inputClassName, ...props },
  ref
) {
  const autoId = useId();
  const id = idProp || autoId;

  return (
    <FieldWrapper
      id={id}
      label={label}
      hint={hint}
      error={error}
      required={required}
      className={className}
    >
      {(describedBy) => (
        <input
          ref={ref}
          id={id}
          required={required}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy}
          className={cn(
            baseInputClass,
            error
              ? 'border-danger focus:border-danger'
              : 'border-line hover:border-gold/70 focus:border-gold',
            inputClassName
          )}
          {...props}
        />
      )}
    </FieldWrapper>
  );
});

export const PasswordInput = forwardRef(function PasswordInput(
  { id: idProp, label, hint, error, required, className, ...props },
  ref
) {
  const autoId = useId();
  const id = idProp || autoId;
  const [visible, setVisible] = useState(false);

  return (
    <FieldWrapper
      id={id}
      label={label}
      hint={hint}
      error={error}
      required={required}
      className={className}
    >
      {(describedBy) => (
        <div className="relative">
          <input
            ref={ref}
            id={id}
            type={visible ? 'text' : 'password'}
            required={required}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={describedBy}
            className={cn(
              baseInputClass,
              'pr-10',
              error
                ? 'border-danger focus:border-danger'
                : 'border-line hover:border-gold/70 focus:border-gold'
            )}
            {...props}
          />
          <button
            type="button"
            onClick={() => setVisible((prev) => !prev)}
            aria-label={visible ? 'Hide password' : 'Show password'}
            className="absolute inset-y-0 right-0 flex items-center px-3 text-muted hover:text-ink"
          >
            {visible ? (
              <EyeOff className="h-4 w-4" strokeWidth={1.5} />
            ) : (
              <Eye className="h-4 w-4" strokeWidth={1.5} />
            )}
          </button>
        </div>
      )}
    </FieldWrapper>
  );
});

export const Select = forwardRef(function Select(
  {
    id: idProp,
    label,
    hint,
    error,
    required,
    options = [],
    placeholder,
    className,
    children,
    ...props
  },
  ref
) {
  const autoId = useId();
  const id = idProp || autoId;

  return (
    <FieldWrapper
      id={id}
      label={label}
      hint={hint}
      error={error}
      required={required}
      className={className}
    >
      {(describedBy) => (
        <div className="relative">
          <select
            ref={ref}
            id={id}
            required={required}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={describedBy}
            className={cn(
              baseInputClass,
              'appearance-none truncate pr-10',
              error
                ? 'border-danger focus:border-danger'
                : 'border-line hover:border-gold/70 focus:border-gold'
            )}
            {...props}
          >
            {placeholder && <option value="">{placeholder}</option>}
            {options.map((opt) => (
              <option key={opt.value} value={opt.value} disabled={opt.disabled}>
                {opt.label}
              </option>
            ))}
            {children}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            strokeWidth={1.5}
            aria-hidden="true"
          />
        </div>
      )}
    </FieldWrapper>
  );
});

export const Textarea = forwardRef(function Textarea(
  { id: idProp, label, hint, error, required, rows = 4, className, ...props },
  ref
) {
  const autoId = useId();
  const id = idProp || autoId;

  return (
    <FieldWrapper
      id={id}
      label={label}
      hint={hint}
      error={error}
      required={required}
      className={className}
    >
      {(describedBy) => (
        <textarea
          ref={ref}
          id={id}
          rows={rows}
          required={required}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy}
          className={cn(
            baseInputClass,
            'resize-y',
            error
              ? 'border-danger focus:border-danger'
              : 'border-line hover:border-gold/70 focus:border-gold'
          )}
          {...props}
        />
      )}
    </FieldWrapper>
  );
});

export const Checkbox = forwardRef(function Checkbox(
  { id: idProp, label, description, error, className, ...props },
  ref
) {
  const autoId = useId();
  const id = idProp || autoId;

  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <label htmlFor={id} className="inline-flex cursor-pointer items-start gap-2.5">
        <input
          ref={ref}
          id={id}
          type="checkbox"
          aria-invalid={Boolean(error) || undefined}
          className="mt-0.5 h-4 w-4 rounded-[4px] border-line accent-gold focus:ring-gold disabled:cursor-not-allowed disabled:opacity-50"
          {...props}
        />
        <span className="text-sm text-ink">
          <span className="font-medium">{label}</span>
          {description && <span className="block text-xs text-muted">{description}</span>}
        </span>
      </label>
      {error && (
        <p role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
});

export function Switch({
  id: idProp,
  label,
  description,
  checked = false,
  onChange,
  disabled = false,
  className,
  ...props
}) {
  const autoId = useId();
  const id = idProp || autoId;

  return (
    <div className={cn('flex items-center justify-between gap-3', className)}>
      {(label || description) && (
        <label htmlFor={id} className="cursor-pointer text-sm">
          {label && <span className="block font-medium text-ink">{label}</span>}
          {description && <span className="block text-xs text-muted">{description}</span>}
        </label>
      )}
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange?.(!checked)}
        {...props}
        className={cn(
          'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-[var(--duration-micro)]',
          checked ? 'border-gold bg-gold' : 'border-line bg-sand',
          disabled && 'cursor-not-allowed opacity-50'
        )}
      >
        <span
          className={cn(
            'inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-[var(--duration-micro)]',
            checked ? 'translate-x-5.5' : 'translate-x-1'
          )}
        />
      </button>
    </div>
  );
}

export function RadioGroup({ label, name, options = [], value, onChange, error, className }) {
  const groupId = useId();
  const fieldName = name || groupId;

  return (
    <fieldset className={cn('flex flex-col gap-2', className)}>
      {label && <legend className="mb-1 text-sm font-medium text-ink">{label}</legend>}
      <div className="flex flex-col gap-2">
        {options.map((opt) => (
          <label
            key={opt.value}
            className={cn(
              'flex cursor-pointer items-start gap-2.5 rounded-[var(--radius-control)] border px-3.5 py-2.5 text-sm transition-colors',
              value === opt.value
                ? 'border-gold bg-sand/50'
                : 'border-line bg-white hover:border-gold/60',
              opt.disabled && 'cursor-not-allowed opacity-50'
            )}
          >
            <input
              type="radio"
              name={fieldName}
              value={opt.value}
              checked={value === opt.value}
              disabled={opt.disabled}
              onChange={(e) => onChange?.(e.target.value)}
              className="mt-0.5 h-4 w-4 accent-gold"
            />
            <span>
              <span className="block font-medium text-ink">{opt.label}</span>
              {opt.description && (
                <span className="block text-xs text-muted">{opt.description}</span>
              )}
            </span>
          </label>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
