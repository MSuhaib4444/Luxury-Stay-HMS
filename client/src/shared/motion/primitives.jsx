import { Fragment, useEffect, useRef, useState } from 'react';
import {
  motion,
  useInView,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'framer-motion';
import { cn } from '../utils/cn.js';
import { ENTRANCE_EASE } from './constants.js';

export function Reveal({ children, className, delay = 0, y = 24 }) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-40px' }}
      transition={{ duration: 0.7, delay, ease: ENTRANCE_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function RevealStagger({ children, className, stagger = 0.08 }) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, margin: '-40px' }}
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: stagger,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function RevealItem({ children, className }) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 20 },
        visible: {
          opacity: 1,
          y: 0,
          transition: { duration: 0.65, ease: ENTRANCE_EASE },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function ImageReveal({
  src,
  srcSet,
  sizes,
  alt,
  className,
  imgClassName,
  loading = 'lazy',
}) {
  const prefersReduced = useReducedMotion();

  return (
    <div className={cn('overflow-hidden rounded-[var(--radius-card)]', className)}>
      {prefersReduced ? (
        <img
          src={src}
          srcSet={srcSet}
          sizes={sizes}
          alt={alt}
          loading={loading}
          className={cn('h-full w-full object-cover', imgClassName)}
        />
      ) : (
        <motion.img
          src={src}
          srcSet={srcSet}
          sizes={sizes}
          alt={alt}
          loading={loading}
          initial={{ opacity: 0, scale: 1.08, clipPath: 'inset(8% 0% 0% 0%)' }}
          whileInView={{ opacity: 1, scale: 1, clipPath: 'inset(0% 0% 0% 0%)' }}
          viewport={{ once: true, margin: '-40px' }}
          transition={{ duration: 0.85, ease: ENTRANCE_EASE }}
          className={cn('h-full w-full object-cover', imgClassName)}
        />
      )}
    </div>
  );
}

export function Parallax({ children, className, offset = 32 }) {
  const ref = useRef(null);
  const prefersReduced = useReducedMotion();
  const clamped = Math.min(Math.abs(offset), 40);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start end', 'end start'],
  });
  const y = useTransform(scrollYProgress, [0, 1], [-clamped / 2, clamped / 2]);

  return (
    <div ref={ref} className={cn('overflow-hidden', className)}>
      {prefersReduced ? (
        children
      ) : (
        <motion.div className="h-full w-full" style={{ y }}>
          {children}
        </motion.div>
      )}
    </div>
  );
}

export function CountUp({ value, duration = 1200, formatter, className }) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, margin: '-20px' });
  const prefersReduced = useReducedMotion();
  const isStaticText = prefersReduced || typeof value !== 'number' || Number.isNaN(value);
  const [display, setDisplay] = useState(isStaticText ? value : 0);

  useEffect(() => {
    if (isStaticText) {
      setDisplay(value);
      return;
    }
    if (!inView) return;

    let frameId;
    const start = performance.now();

    const step = (now) => {
      const elapsed = now - start;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - (1 - progress) ** 3;
      setDisplay(Math.round(value * eased));

      if (progress < 1) {
        frameId = requestAnimationFrame(step);
      } else {
        setDisplay(value);
      }
    };

    frameId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frameId);
  }, [value, duration, inView, isStaticText]);

  return (
    <span ref={ref} className={cn('tabular-nums', className)}>
      {formatter ? formatter(display) : display.toLocaleString('en-US')}
    </span>
  );
}

export function ScrollProgress({ className }) {
  const prefersReduced = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 200, damping: 30, restDelta: 0.001 });

  if (prefersReduced) return null;

  return (
    <motion.div
      aria-hidden="true"
      style={{ scaleX, transformOrigin: '0% 50%' }}
      className={cn('fixed inset-x-0 top-0 z-50 h-[2px] bg-gold', className)}
    />
  );
}

export function SplitHeading({ text, as: Tag = 'h2', immediate = false, className }) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <Tag className={className}>{text}</Tag>;
  }

  const words = String(text).split(' ');

  return (
    <Tag className={className}>
      {words.map((word, idx) => (
        <Fragment key={`${word}-${idx}`}>
          <span className="inline-block overflow-hidden align-bottom">
            <motion.span
              className="inline-block"
              initial={immediate ? { y: '25%', opacity: 1 } : { y: '100%', opacity: 0 }}
              {...(immediate
                ? { animate: { y: '0%', opacity: 1 } }
                : {
                    whileInView: { y: '0%', opacity: 1 },
                    viewport: { once: true, margin: '-30px' },
                  })}
              transition={{
                duration: immediate ? 0.45 : 0.65,
                delay: idx * (immediate ? 0.03 : 0.05),
                ease: ENTRANCE_EASE,
              }}
            >
              {word}
            </motion.span>
          </span>
          {idx < words.length - 1 ? ' ' : ''}
        </Fragment>
      ))}
    </Tag>
  );
}

export function AnimatedNumber({ value, formatter, duration = 400, className }) {
  const prefersReduced = useReducedMotion();
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    if (prefersReduced) {
      prevRef.current = value;
      setDisplay(value);
      return undefined;
    }

    const from = prevRef.current;
    const to = value;
    if (from === to) return undefined;

    let frameId;
    const start = performance.now();

    const step = (now) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - (1 - progress) ** 3;
      const next = Math.round(from + (to - from) * eased);
      setDisplay(next);
      if (progress < 1) {
        frameId = requestAnimationFrame(step);
      } else {
        prevRef.current = to;
        setDisplay(to);
      }
    };

    frameId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frameId);
  }, [value, duration, prefersReduced]);

  return (
    <span className={cn('tabular-nums', className)}>
      {formatter ? formatter(display) : display.toLocaleString('en-US')}
    </span>
  );
}

export function PageTransition({ children, className }) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.35, ease: ENTRANCE_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
