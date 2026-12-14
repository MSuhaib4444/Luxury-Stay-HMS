import { useState } from 'react';
import { CURATED_MEDIA, unsplashSrcSet } from '../constants/media.js';
import { cn } from '../utils/cn.js';

export function LuxuryImage({
  src,
  alt,
  loading = 'lazy',
  fetchPriority,
  aspectClassName = 'aspect-[4/3]',
  className,
  imgClassName,
  hoverZoom = false,
  sizes = '(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw',
  srcSet,
}) {
  const [loaded, setLoaded] = useState(false);
  const [errored, setErrored] = useState(false);

  const effectiveSrc = !errored && src ? src : CURATED_MEDIA.royalSuite.url;
  const effectiveSrcSet = srcSet || unsplashSrcSet(effectiveSrc);

  return (
    <div className={cn('relative overflow-hidden bg-sand', aspectClassName, className)}>
      <div
        aria-hidden="true"
        className={cn(
          'absolute inset-0 bg-gradient-to-br from-sand via-ivory/60 to-sand transition-opacity duration-500',
          loaded ? 'pointer-events-none opacity-0' : 'opacity-100'
        )}
      />
      <img
        src={effectiveSrc}
        srcSet={effectiveSrcSet}
        sizes={effectiveSrcSet ? sizes : undefined}
        alt={alt}
        loading={loading}
        decoding={loading === 'eager' ? 'sync' : 'async'}
        fetchPriority={fetchPriority}
        onLoad={() => setLoaded(true)}
        onError={() => {
          setErrored(true);
          setLoaded(true);
        }}
        className={cn(
          'h-full w-full object-cover transition-all duration-700 ease-[var(--ease-entrance)]',
          loaded ? 'scale-100 opacity-100 blur-0' : 'scale-[1.03] opacity-0 blur-sm',
          hoverZoom && 'group-hover:scale-[1.04]',
          imgClassName
        )}
      />
    </div>
  );
}
