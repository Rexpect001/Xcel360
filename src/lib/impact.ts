import prisma from '@/lib/prisma'
import { DEFAULT_IMPACT, type ImpactContent } from '@/data/track-record'
import { impactSchema } from '@/lib/impact-schema'

export const IMPACT_SETTING_KEY = 'impact'

/**
 * The /impact page content: the copy saved in Admin > Impact, or the defaults in
 * src/data/track-record.ts when nothing has been saved yet. A stored copy that no
 * longer validates falls back to the defaults rather than breaking the page.
 * Database errors are thrown so the page can shorten its cache.
 */
export async function getImpactContent(): Promise<ImpactContent> {
  const row = await prisma.siteSetting.findUnique({ where: { key: IMPACT_SETTING_KEY } })
  if (!row) return DEFAULT_IMPACT
  try {
    const parsed = impactSchema.safeParse(JSON.parse(row.value))
    if (parsed.success) return parsed.data as ImpactContent
    console.error('[impact] stored content is invalid, using defaults:', parsed.error.errors[0]?.message)
  } catch {
    console.error('[impact] stored content is not JSON, using defaults')
  }
  return DEFAULT_IMPACT
}
