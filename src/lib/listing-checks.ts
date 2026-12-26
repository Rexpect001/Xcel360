import type { Prisma } from '@prisma/client'

/** Scholarship lists behind the admin to-do items, so each count and the list it opens always agree. */
export type ListingCheck = 'closing' | 'nohost' | 'baddate'

export function listingCheckWhere(check: string | null): Prisma.OpportunityWhereInput | null {
  const today = new Date()
  today.setUTCHours(0, 0, 0, 0)
  const live: Prisma.OpportunityWhereInput = { category: 'SCHOLARSHIP', status: 'OPEN', OR: [{ deadline: null }, { deadline: { gte: today } }] }
  switch (check) {
    case 'closing': return { category: 'SCHOLARSHIP', status: 'OPEN', deadline: { gte: today, lte: new Date(today.getTime() + 7 * 864e5) } }
    case 'nohost': return { ...live, hostOrg: { in: ['Unknown', 'unknown', ''] } }
    case 'baddate': return { category: 'SCHOLARSHIP', deadline: { lt: new Date('2025-01-01') } }
    default: return null
  }
}
