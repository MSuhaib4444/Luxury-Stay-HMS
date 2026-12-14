import { useEffect } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

export function RoomLightboxModal({ images = [], activeIndex = 0, onIndexChange, onClose }) {
  useEffect(() => {
    if (!images.length) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
      if (e.key === 'ArrowRight') onIndexChange?.((activeIndex + 1) % images.length);
      if (e.key === 'ArrowLeft') onIndexChange?.((activeIndex - 1 + images.length) % images.length);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [images.length, activeIndex, onIndexChange, onClose]);

  if (!images.length) return null;
  const current = images[activeIndex] || images[0];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Suite image gallery"
      data-testid="room-lightbox"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-ink/90 p-4 sm:p-8"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="flex w-full max-w-5xl items-center justify-between pb-4 text-ivory">
        <p className="tabular-nums text-xs uppercase tracking-[0.16em] text-gold-light">
          {activeIndex + 1} / {images.length}
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close gallery"
          className="rounded-full border border-ivory/25 p-2 text-ivory hover:border-gold-light hover:text-gold-light"
        >
          <X className="h-5 w-5" strokeWidth={1.5} />
        </button>
      </div>

      <div className="relative flex w-full max-w-5xl items-center justify-center">
        {images.length > 1 && (
          <button
            type="button"
            onClick={() => onIndexChange?.((activeIndex - 1 + images.length) % images.length)}
            aria-label="Previous image"
            className="absolute left-2 z-10 rounded-full border border-ivory/25 bg-ink/60 p-2.5 text-ivory hover:border-gold-light"
          >
            <ChevronLeft className="h-5 w-5" strokeWidth={1.5} />
          </button>
        )}

        <img
          src={current.url}
          alt={current.alt || 'Suite interior photograph'}
          className="max-h-[72vh] w-auto rounded-[var(--radius-card)] object-contain"
        />

        {images.length > 1 && (
          <button
            type="button"
            onClick={() => onIndexChange?.((activeIndex + 1) % images.length)}
            aria-label="Next image"
            className="absolute right-2 z-10 rounded-full border border-ivory/25 bg-ink/60 p-2.5 text-ivory hover:border-gold-light"
          >
            <ChevronRight className="h-5 w-5" strokeWidth={1.5} />
          </button>
        )}
      </div>

      {current.alt && <p className="mt-3 text-center text-sm text-sand">{current.alt}</p>}

      {images.length > 1 && (
        <div className="mt-4 flex max-w-3xl gap-2 overflow-x-auto pb-1">
          {images.map((img, idx) => (
            <button
              key={`${img.url}-${idx}`}
              type="button"
              onClick={() => onIndexChange?.(idx)}
              aria-label={`View photograph ${idx + 1}`}
              className={`h-14 w-20 shrink-0 overflow-hidden rounded-[var(--radius-control)] border-2 transition-all ${
                idx === activeIndex
                  ? 'border-gold'
                  : 'border-transparent opacity-60 hover:opacity-100'
              }`}
            >
              <img src={img.url} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
