import { z } from 'zod'
import prisma from '@/lib/prisma'

/** Phase 1: the events the website and app send (in small batches). */
export const EVENT_TYPES = ['VIEW', 'DWELL', 'APPLY_CLICK', 'SEARCH', 'DISMISS', 'SHARE'] as const

const eventSchema = z.object({
  type: z.enum(EVENT_TYPES),
  opportunityId: z.string().min(5).max(40).regex(/^[a-z0-9]+$/i).optional(),
  surface: z.string().max(30).regex(/^[a-z0-9_-]+$/i).optional(),
  position: z.number().int().min(0).max(500).optional(),
  query: z.string().max(200).optional(),
  filters: z.record(z.union([z.string().max(80), z.number(), z.boolean(), z.null()])).optional(),
  dwellMs: z.number().int().min(0).max(3 * 3600e3).optional(),
})

export const eventBatchSchema = z.object({ events: z.array(eventSchema).min(1).max(25) })
export type TrackedEvent = z.infer<typeof eventSchema>

export async function recordEvents(events: TrackedEvent[], who: { userId?: string | null; anonId?: string | null; source: 'web' | 'app' }) {
  const rows = events
    // A search needs words or filters; listing events need a listing
    .filter((e) => (e.type === 'SEARCH' ? !!(e.query?.trim() || (e.filters && Object.keys(e.filters).length)) : !!e.opportunityId))
    .map((e) => ({
      userId: who.userId ?? null,
      anonId: who.anonId ?? null,
      type: e.type,
      opportunityId: e.opportunityId ?? null,
      surface: e.surface ?? null,
      position: e.position ?? null,
      query: e.query?.trim().toLowerCase().slice(0, 200) || null,
      filters: e.filters && Object.keys(e.filters).length ? e.filters : undefined,
      dwellMs: e.dwellMs ?? null,
      source: who.source,
    }))
  if (rows.length) await prisma.userEvent.createMany({ data: rows })
  return rows.length
}

/** After sign-in, give the visitor's earlier anonymous events to their account. */
export async function linkAnonymousEvents(anonId: string, userId: string) {
  await prisma.userEvent.updateMany({ where: { anonId, userId: null }, data: { userId } })
}
