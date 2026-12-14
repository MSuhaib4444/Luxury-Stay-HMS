import { useEffect, useRef, useState } from 'react';

export function useHeaderScroll(threshold = 40) {
  const [state, setState] = useState({ isScrolled: false, isHidden: false });
  const lastY = useRef(0);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY || 0;
      const isScrolled = y > threshold;
      const scrollingDown = y > lastY.current && y > 120;
      lastY.current = y;

      setState((prev) =>
        prev.isScrolled === isScrolled && prev.isHidden === scrollingDown
          ? prev
          : { isScrolled, isHidden: scrollingDown }
      );
    };

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [threshold]);

  return state;
}
