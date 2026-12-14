import { Helmet } from 'react-helmet-async';
import { BRAND_COPY, CURATED_MEDIA } from '../constants/media.js';

export function Seo({
  title,
  description = BRAND_COPY.seoDescription,
  image = CURATED_MEDIA.heroLobby.url,
  type = 'website',
  path = '',
}) {
  const fullTitle = title ? `${title} | ${BRAND_COPY.name}` : BRAND_COPY.name;
  const canonicalUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${path || window.location.pathname}`
      : '';

  return (
    <Helmet>
      <title>{fullTitle}</title>
      <meta name="description" content={description} />
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={description} />
      <meta property="og:type" content={type} />
      {image && <meta property="og:image" content={image} />}
      {canonicalUrl && <meta property="og:url" content={canonicalUrl} />}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={fullTitle} />
      <meta name="twitter:description" content={description} />
      {image && <meta name="twitter:image" content={image} />}
    </Helmet>
  );
}
