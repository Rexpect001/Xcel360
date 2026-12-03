import prisma from '@/lib/prisma'
import { checkEligibility, type EligibilityProfile } from './eligibility'
import { cosine, listingVector } from './embed'

type Row = Parameters<typeof listingVector>[0] & Parameters<typeof checkEligibility>[1] & { id: string }

/**
 * Listings like this one: what it's about (meaning similarity) blended with what
 * other students engaged with alongside it ("also liked", rebuilt nightly).
 * Listings the student can't apply for are left out.
 */
export async function similarListings<T extends Row>(source: Row, candidates: T[], opts: { limit?: number; profile?: EligibilityProfile | null } = {}) {
  const limit = opts.limit ?? 6
  const neighbours = await prisma.itemSimilarity.findMany({ where: { opportunityId: source.id }, select: { neighborId: true, score: true } })
  const cf = new Map(neighbours.map((n) => [n.neighborId, n.score]))
  const v = listingVector(source)
  return candidates
    .filter((c) => c.id !== source.id && c.title.trim().toLowerCase() !== source.title.trim().toLowerCase())
    .filter((c) => checkEligibility(opts.profile, c).status !== 'ineligible')
    .map((c) => ({ c, s: 0.65 * cosine(v, listingVector(c)) + 0.35 * (cf.get(c.id) ?? 0) }))
    .filter((r) => r.s > 0.08)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((r) => r.c)
}
