/**
 * AdSense "low value content" guard. A listing or post with too little text of
 * its own is kept out of the sitemap, marked noindex and shown without ads, so
 * reviewers and Google only judge pages that carry real content.
 */

export const MIN_LISTING_WORDS = 40
export const MIN_POST_WORDS = 150

export function wordCount(text?: string | null): number {
  return (text ?? '').trim().split(/\s+/).filter(Boolean).length
}

type ListingText = {
  description?: string | null
  eligibility?: string | null
  deadline?: Date | string | null
}

/** Fewer than MIN_LISTING_WORDS words of description + eligibility. */
export function isThinListing(o: ListingText): boolean {
  return wordCount(o.description) + wordCount(o.eligibility) < MIN_LISTING_WORDS
}

/** Deadline more than a day in the past. */
export function isExpiredListing(o: ListingText): boolean {
  if (!o.deadline) return false
  return new Date(o.deadline).getTime() < Date.now() - 864e5
}

/** No ads and noindex: thin or expired listing pages. */
export function isLowValueListing(o: ListingText): boolean {
  return isThinListing(o) || isExpiredListing(o)
}

export function isThinPost(content?: string | null): boolean {
  return wordCount(content) < MIN_POST_WORDS
}
