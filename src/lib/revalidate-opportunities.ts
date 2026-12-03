import { revalidatePath } from 'next/cache'
import { forget } from '@/lib/memo'
import { listingsCacheKey } from '@/lib/mobile/listings'

/**
 * Public listing pages are ISR-cached (revalidate = 300). Call this after any
 * opportunity create/update/delete so new posts show up immediately instead of
 * waiting up to five minutes for the cache to expire. This clears the cache
 * on the server that handled the write; other replicas catch up within 5 min.
 */
export function revalidateOpportunityPages() {
  for (const c of [undefined, 'SCHOLARSHIP', 'JOB', 'INTERNSHIP'] as const) forget(listingsCacheKey(c))
  try {
    for (const p of ['/', '/opportunities', '/scholarships', '/jobs', '/internships']) {
      revalidatePath(p)
    }
    revalidatePath('/opportunities/[id]', 'page')
    revalidatePath('/jobs/[id]', 'page')
    revalidatePath('/internships/[id]', 'page')
  } catch (err) {
    // Never fail a write because cache invalidation failed
    console.error('[revalidate-opportunities]', err)
  }
}
