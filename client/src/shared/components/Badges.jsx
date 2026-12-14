import { cn } from '../utils/cn.js';

const BADGE_VARIANTS = {
  neutral: 'bg-sand text-ink border-line',
  gold: 'bg-gold/15 text-ink border-gold/40',
  navy: 'bg-navy text-ivory border-gold/60',
  success: 'bg-success/12 text-success border-success/30',
  warning: 'bg-warning/15 text-warning border-warning/35',
  danger: 'bg-danger/12 text-danger border-danger/30',
  info: 'bg-info/12 text-info border-info/30',
};

export function Badge({ variant = 'neutral', className, children, ...props }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium',
        BADGE_VARIANTS[variant] || BADGE_VARIANTS.neutral,
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
}

const STATUS_STYLES = {
  available: 'bg-success text-ivory border-success',
  reserved: 'bg-info text-ivory border-info',
  occupied: 'bg-navy text-ivory border-gold',
  dirty: 'bg-warning text-ivory border-warning',
  cleaning: 'bg-gold-light text-ink border-gold-light',
  ready: 'bg-transparent text-success border-success',
  maintenance: 'bg-muted text-ivory border-muted',
  'out of order': 'bg-danger text-ivory border-danger',
  out_of_order: 'bg-danger text-ivory border-danger',

  pending: 'bg-warning/15 text-warning border-warning/35',
  confirmed: 'bg-success/12 text-success border-success/30',
  'checked-in': 'bg-navy text-ivory border-gold',
  checked_in: 'bg-navy text-ivory border-gold',
  'checked-out': 'bg-sand text-slate border-line',
  checked_out: 'bg-sand text-slate border-line',
  cancelled: 'bg-danger/12 text-danger border-danger/30',
  'no-show': 'bg-muted/15 text-muted border-muted/35',
  no_show: 'bg-muted/15 text-muted border-muted/35',

  paid: 'bg-success/12 text-success border-success/30',
  new: 'bg-info/12 text-info border-info/30',
  open: 'bg-info/12 text-info border-info/30',
  assigned: 'bg-info/12 text-info border-info/30',
  'in progress': 'bg-gold-light/40 text-ink border-gold',
  in_progress: 'bg-gold-light/40 text-ink border-gold',
  'waiting for parts': 'bg-warning/15 text-warning border-warning/35',
  'waiting parts': 'bg-warning/15 text-warning border-warning/35',
  resolved: 'bg-success/12 text-success border-success/30',
  reviewed: 'bg-info/12 text-info border-info/30',
  approved: 'bg-success/12 text-success border-success/30',
  actionrequired: 'bg-danger/15 text-danger border-danger/35',
  inprogress: 'bg-gold-light/40 text-ink border-gold',
  urgent: 'bg-danger text-ivory border-danger',
  featured: 'bg-gold/15 text-ink border-gold/50',
  completed: 'bg-success/12 text-success border-success/30',
  delivered: 'bg-success/12 text-success border-success/30',
  requested: 'bg-warning/15 text-warning border-warning/35',
  accepted: 'bg-info/12 text-info border-info/30',
  preparing: 'bg-gold-light/40 text-ink border-gold',
  due: 'bg-danger/15 text-danger border-danger/35',
  missed: 'bg-danger/12 text-danger border-danger/30',
  scheduled: 'bg-info/12 text-info border-info/30',
  verified: 'bg-navy text-ivory border-gold',
  reopened: 'bg-danger/15 text-danger border-danger/35',
  inspected: 'bg-navy text-ivory border-gold',
  rejected: 'bg-danger/15 text-danger border-danger/35',
  rework: 'bg-danger/15 text-danger border-danger/35',
  logged: 'bg-warning/15 text-warning border-warning/35',
  claimed: 'bg-success/12 text-success border-success/30',
  disposed: 'bg-sand text-muted border-line',
  closed: 'bg-sand text-muted border-line',
  overdue: 'bg-danger/12 text-danger border-danger/30',
};

export function StatusPill({ status, label, className, ...props }) {
  const key = String(status || '')
    .trim()
    .toLowerCase();
  const display = label || status || 'Unknown';
  const style = STATUS_STYLES[key] || 'bg-sand text-ink border-line';

  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium tracking-wide',
        style,
        className
      )}
      {...props}
    >
      {display}
    </span>
  );
}
