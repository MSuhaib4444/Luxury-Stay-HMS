import { cn } from '../utils/cn.js';

export function Container({ children, fluid = false, className }) {
  return (
    <div className={cn('mx-auto w-full px-6', !fluid && 'max-w-[1200px]', className)}>
      {children}
    </div>
  );
}

const SECTION_VARIANTS = {
  ivory: 'bg-ivory text-slate',
  sand: 'bg-sand text-slate',
  navy: 'bg-navy text-ivory',
};

export function Section({
  children,
  eyebrow,
  title,
  subtitle,
  variant = 'ivory',
  className,
  containerClassName,
  id,
}) {
  const isDark = variant === 'navy';

  return (
    <section id={id} className={cn('py-16 md:py-28', SECTION_VARIANTS[variant], className)}>
      <Container className={containerClassName}>
        {(eyebrow || title || subtitle) && (
          <header className="mb-10 max-w-2xl md:mb-14">
            {eyebrow && (
              <div className="mb-3 flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className={cn('h-px w-6', isDark ? 'bg-gold-light' : 'bg-gold')}
                />
                <p className={cn('eyebrow', isDark ? 'text-gold-light' : 'text-ink')}>{eyebrow}</p>
              </div>
            )}
            {title && (
              <h2
                className={cn(
                  'font-serif text-3xl font-medium tracking-tight md:text-5xl',
                  isDark ? 'text-ivory' : 'text-ink'
                )}
              >
                {title}
              </h2>
            )}
            {subtitle && (
              <p
                className={cn(
                  'mt-3 text-base leading-relaxed',
                  isDark ? 'text-sand/85' : 'text-slate'
                )}
              >
                {subtitle}
              </p>
            )}
          </header>
        )}
        {children}
      </Container>
    </section>
  );
}

const GRID_COLS = {
  1: 'grid-cols-1',
  2: 'grid-cols-1 md:grid-cols-2',
  3: 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3',
  4: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4',
};

export function Grid({ children, cols = 3, gap = 'gap-6', className }) {
  return (
    <div className={cn('grid', GRID_COLS[cols] || GRID_COLS[3], gap, className)}>{children}</div>
  );
}
