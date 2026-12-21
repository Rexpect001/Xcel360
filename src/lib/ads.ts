/**
 * Google AdSense config shared by the root layout (script + meta tag) and
 * the GoogleAd component.
 *
 * The publisher id is public (it appears in page source and ads.txt), so it
 * is safe as a fallback. Ads only load in production builds, so local dev
 * clicks never count as invalid traffic. Set NEXT_PUBLIC_ADS_DISABLED=true to
 * switch them off without a code change.
 */
export const ADSENSE_CLIENT = process.env.NEXT_PUBLIC_ADSENSE_CLIENT || 'ca-pub-7270136170155691'

export const ADS_ENABLED =
  process.env.NODE_ENV === 'production' && process.env.NEXT_PUBLIC_ADS_DISABLED !== 'true'

/**
 * In-article ad breaks: one after the 3rd paragraph, a second after the 10th
 * on long articles. Short pieces get none so ads never outweigh the content.
 */
export function isArticleAdBreak(index: number, total: number) {
  return (index === 2 && total > 4) || (index === 9 && total > 13)
}

/**
 * Ad unit slot ids for each placement, read on the server when a page renders, so they can be
 * set on the container (ADSENSE_SLOT_HOME etc.) without a rebuild. The old NEXT_PUBLIC_ names
 * still work when present at build time. Server-only: call from a server component.
 */
export function adSlotsFromEnv(): Record<string, string | undefined> {
  const e = process.env
  const fallback = e.ADSENSE_SLOT_DEFAULT || e.NEXT_PUBLIC_ADSENSE_SLOT_DEFAULT
  return {
    default: fallback,
    'home-feed': e.ADSENSE_SLOT_HOME || e.NEXT_PUBLIC_ADSENSE_SLOT_HOME,
    'listing-top': e.ADSENSE_SLOT_LISTING || e.NEXT_PUBLIC_ADSENSE_SLOT_LISTING,
    'listing-infeed': e.ADSENSE_SLOT_INFEED || e.NEXT_PUBLIC_ADSENSE_SLOT_INFEED,
    'detail-top': e.ADSENSE_SLOT_DETAIL_TOP || e.NEXT_PUBLIC_ADSENSE_SLOT_DETAIL_TOP,
    'detail-inline': e.ADSENSE_SLOT_DETAIL_INLINE || e.NEXT_PUBLIC_ADSENSE_SLOT_DETAIL_INLINE,
    'detail-sidebar': e.ADSENSE_SLOT_DETAIL_SIDEBAR || e.NEXT_PUBLIC_ADSENSE_SLOT_DETAIL_SIDEBAR,
  }
}
