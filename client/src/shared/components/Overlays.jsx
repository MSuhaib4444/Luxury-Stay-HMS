import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { cn } from '../utils/cn.js';
import { Button } from './Button.jsx';

export function Card({ children, interactive = false, className, ...props }) {
  return (
    <div
      className={cn(
        'rounded-[var(--radius-card)] border border-line bg-white shadow-[var(--shadow-soft)]',
        interactive &&
          'transition-all duration-[var(--duration-ui)] ease-[var(--ease-entrance)] hover:-translate-y-1 hover:border-gold-light',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ title, subtitle, action, className }) {
  return (
    <div
      className={cn(
        'flex items-start justify-between gap-4 border-b border-line px-6 py-4',
        className
      )}
    >
      <div>
        {title && <h3 className="font-serif text-xl font-medium text-ink">{title}</h3>}
        {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function CardBody({ children, className }) {
  return <div className={cn('px-6 py-5', className)}>{children}</div>;
}

export function CardFooter({ children, className }) {
  return (
    <div className={cn('border-t border-line bg-ivory/50 px-6 py-3.5', className)}>{children}</div>
  );
}

function useFocusTrap(open, containerRef, onClose) {
  useEffect(() => {
    if (!open) return undefined;

    const previousFocus = document.activeElement;
    const container = containerRef.current;

    const getFocusable = () =>
      container
        ? Array.from(
            container.querySelectorAll(
              'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
            )
          )
        : [];

    const focusables = getFocusable();
    if (focusables.length > 0) {
      focusables[0].focus();
    }

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose?.();
        return;
      }

      if (e.key === 'Tab') {
        const items = getFocusable();
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];

        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (previousFocus && typeof previousFocus.focus === 'function') {
        previousFocus.focus();
      }
    };
  }, [open, containerRef, onClose]);
}

const MODAL_SIZES = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
};

export function Modal({ open, onClose, title, subtitle, size = 'md', footer, children }) {
  const titleId = useId();
  const panelRef = useRef(null);

  useFocusTrap(open, panelRef, onClose);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        className={cn(
          'w-full overflow-hidden rounded-[var(--radius-card)] border border-line bg-ivory shadow-[var(--shadow-soft)]',
          MODAL_SIZES[size] || MODAL_SIZES.md
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line bg-white px-6 py-4">
          <div>
            {title && (
              <h2 id={titleId} className="font-serif text-2xl font-medium text-ink">
                {title}
              </h2>
            )}
            {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-[var(--radius-control)] p-1.5 text-muted hover:bg-sand hover:text-ink"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-6 py-5">{children}</div>
        {footer && (
          <div className="flex items-center justify-end gap-3 border-t border-line bg-white px-6 py-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

const DRAWER_SIZES = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-xl',
  xl: 'max-w-2xl',
};

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  side = 'right',
  size = 'md',
  footer,
  children,
}) {
  const titleId = useId();
  const panelRef = useRef(null);

  useFocusTrap(open, panelRef, onClose);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex bg-ink/45"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        className={cn(
          'flex h-full w-full flex-col border-line bg-ivory shadow-[var(--shadow-soft)]',
          DRAWER_SIZES[size] || DRAWER_SIZES.md,
          side === 'right' ? 'ml-auto border-l' : 'mr-auto border-r'
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line bg-white px-6 py-4">
          <div>
            {title && (
              <h2 id={titleId} className="font-serif text-2xl font-medium text-ink">
                {title}
              </h2>
            )}
            {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="rounded-[var(--radius-control)] p-1.5 text-muted hover:bg-sand hover:text-ink"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && (
          <div className="flex items-center justify-end gap-3 border-t border-line bg-white px-6 py-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title = 'Confirm action',
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  loading = false,
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button variant={variant} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {description && <p className="text-sm leading-relaxed text-slate">{description}</p>}
    </Modal>
  );
}
