import { useEffect } from 'react';
import Lenis from 'lenis';
import { useReducedMotion } from 'framer-motion';

export function SmoothScrollProvider({ enabled = true, children }) {
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    if (!enabled || prefersReduced || typeof window === 'undefined') return undefined;

    let lenis = null;
    let rafId = null;
    let idleTimer = null;
    let initTimer = null;
    let destroyed = false;

    const stopRaf = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (idleTimer !== null) {
        clearTimeout(idleTimer);
        idleTimer = null;
      }
    };

    const scheduleStop = () => {
      if (idleTimer !== null) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        stopRaf();
      }, 900);
    };

    const tick = (time) => {
      if (!lenis || destroyed) return;
      lenis.raf(time);
      rafId = requestAnimationFrame(tick);
    };

    const kickRaf = () => {
      if (!lenis || destroyed) return;
      if (rafId === null) {
        rafId = requestAnimationFrame(tick);
      }
      scheduleStop();
    };

    const init = () => {
      if (destroyed || lenis) return;
      lenis = new Lenis({
        duration: 1.1,
        easing: (t) => Math.min(1, 1.001 - 2 ** (-10 * t)),
        smoothWheel: true,
      });
      window.addEventListener('wheel', kickRaf, { passive: true });
      window.addEventListener('touchmove', kickRaf, { passive: true });
    };

    if ('requestIdleCallback' in window) {
      initTimer = window.requestIdleCallback(init, { timeout: 1500 });
    } else {
      initTimer = window.setTimeout(init, 600);
    }

    return () => {
      destroyed = true;
      if ('cancelIdleCallback' in window && initTimer !== null) {
        window.cancelIdleCallback(initTimer);
      } else if (initTimer !== null) {
        clearTimeout(initTimer);
      }
      window.removeEventListener('wheel', kickRaf);
      window.removeEventListener('touchmove', kickRaf);
      stopRaf();
      if (lenis) lenis.destroy();
    };
  }, [enabled, prefersReduced]);

  return children;
}
