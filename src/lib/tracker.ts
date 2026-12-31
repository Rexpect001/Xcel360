import { ApplicationStatus, type Prisma } from '@prisma/client'
import prisma from '@/lib/prisma'
import { listingSelect, toCard } from '@/lib/mobile/listings'
import { DEFAULT_CHECKLIST_ITEMS } from '@/types'
import { applyEmail, applyHref } from '@/lib/apply-link'
import { isClosed } from '@/lib/opportunity-display'

/**
 * Application tracker, shared by the app (and usable by the website): the saved list and
 * the applications table merged into one pipeline, the same way the website's SavedPipeline
 * shows them. Stages: SAVED -> PREPARING -> SUBMITTED -> INTERVIEW -> RESULT.
 */

export type Stage = 'SAVED' | 'PREPARING' | 'SUBMITTED' | 'INTERVIEW' | 'RESULT'
export const STATUSES = Object.values(ApplicationStatus) as ApplicationStatus[]
export const OUTCOMES = ['Accepted', 'Waitlisted', 'Not selected', 'Withdrawn'] as const
export const MAX_CHECKLIST = 30

const oppSelect = { ...listingSelect, status: true, requiredDocs: true } as const

/** Outcome stored by the website and the app as a line "Outcome: Accepted - note". */
export function outcomeOf(notes: string | null): string | null {
  const m = notes?.match(/Outcome:\s*([^\n]+)\s*$/)
  return m ? m[1].trim() : null
}

/** Closed listings never sent: kept, but below everything still actionable. */
const stale = (i: { closed: boolean; stage: Stage }) => i.closed && (i.stage === 'SAVED' || i.stage === 'PREPARING')

export async function trackerItems(userId: string) {
  const [saved, apps] = await Promise.all([
    prisma.savedOpportunity.findMany({ where: { userId }, select: { savedAt: true, opportunity: { select: oppSelect } } }),
    prisma.application.findMany({
      where: { userId },
      select: {
        id: true, status: true, notes: true, createdAt: true, updatedAt: true,
        checklist: { select: { id: true, item: true, completed: true }, orderBy: { createdAt: 'asc' } },
        opportunity: { select: oppSelect },
      },
    }),
  ])

  const byOpp = new Map<string, ReturnType<typeof toItem>>()
  for (const s of saved) byOpp.set(s.opportunity.id, toItem(s.opportunity, null, true, s.savedAt))
  for (const a of apps) byOpp.set(a.opportunity.id, toItem(a.opportunity, a, byOpp.has(a.opportunity.id), a.createdAt))

  // Things that need action first: preparing (soonest deadline), then saved, submitted, interview, result
  const rank: Record<Stage, number> = { PREPARING: 0, INTERVIEW: 1, SAVED: 2, SUBMITTED: 3, RESULT: 4 }
  return Array.from(byOpp.values()).sort((a, b) =>
    Number(stale(a)) - Number(stale(b)) ||
    rank[a.stage] - rank[b.stage] ||
    (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999'),
  )
}

type OppRow = Prisma.OpportunityGetPayload<{ select: typeof oppSelect }>
type AppRow = { id: string; status: ApplicationStatus; notes: string | null; updatedAt: Date; checklist: { id: string; item: string; completed: boolean }[] }

function toItem(o: OppRow, a: AppRow | null, saved: boolean, since: Date) {
  const stage: Stage = !a || a.status === 'INTERESTED' ? 'SAVED' : a.status
  const done = a?.checklist.filter((c) => c.completed).length ?? 0
  return {
    ...toCard(o),
    // Apps up to 15.4 can only open web pages from here, so email has its own field
    applicationLink: applyEmail(o.applicationLink) ? null : applyHref(o.applicationLink),
    applicationEmail: applyEmail(o.applicationLink),
    closed: isClosed(o),
    saved,
    since: since.toISOString(),
    stage,
    application: a && {
      id: a.id,
      status: a.status,
      notes: stripOutcome(a.notes),
      outcome: outcomeOf(a.notes),
      updatedAt: a.updatedAt.toISOString(),
      checklist: a.checklist,
      done,
      total: a.checklist.length,
    },
  }
}

export type TrackerItem = ReturnType<typeof toItem>

export async function trackerItem(userId: string, opportunityId: string): Promise<TrackerItem | null> {
  const items = await trackerItems(userId)
  return items.find((i) => i.id === opportunityId) ?? null
}

/** Start tracking (or move) an opportunity. Creates the application with a document checklist. */
export async function setStage(userId: string, opportunityId: string, status: ApplicationStatus, outcome?: string) {
  const o = await prisma.opportunity.findUnique({ where: { id: opportunityId }, select: { id: true, title: true, requiredDocs: true } })
  if (!o) return null
  const existing = await prisma.application.findUnique({ where: { userId_opportunityId: { userId, opportunityId } }, select: { id: true, notes: true } })
  // A result is recorded with an outcome; moving back out of Result drops the old outcome line
  const notes = outcome
    ? appendOutcome(existing?.notes ?? null, outcome)
    : status !== 'RESULT' && existing?.notes && outcomeOf(existing.notes) ? stripOutcome(existing.notes) : undefined
  const docs = Array.from(new Set(o.requiredDocs.map((d) => d.trim()).filter(Boolean))).slice(0, 20)
  const doneAlready = status === 'SUBMITTED' || status === 'INTERVIEW' || status === 'RESULT'
  // upsert, so a double tap can't fail on the unique (user, opportunity) pair
  await prisma.application.upsert({
    where: { userId_opportunityId: { userId, opportunityId } },
    update: { status, ...(notes !== undefined && { notes }) },
    create: {
      userId, opportunityId, status, notes,
      checklist: { create: (docs.length ? docs : DEFAULT_CHECKLIST_ITEMS).map((item) => ({ item, completed: doneAlready })) },
    },
  })
  // Anything tracked from the app also sits in the saved list, so the bookmark shows on listings
  await prisma.savedOpportunity.upsert({ where: { userId_opportunityId: { userId, opportunityId } }, update: {}, create: { userId, opportunityId } })
  return o
}

const stripOutcome = (notes: string | null) => (notes ?? '').replace(/\n?Outcome:[^\n]*\s*$/, '').trim()

function appendOutcome(notes: string | null, outcome: string) {
  const kept = stripOutcome(notes)
  return `${kept ? `${kept}\n` : ''}Outcome: ${outcome.trim().slice(0, 200)}`.slice(0, 3000)
}

/** Notes without the trailing outcome line (the app edits them separately). */
export function setNotesKeepingOutcome(current: string | null, notes: string) {
  const outcome = outcomeOf(current)
  const text = notes.trim().slice(0, 2700)
  return outcome ? `${text ? `${text}\n` : ''}Outcome: ${outcome}` : text
}

export const validId = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9]{10,40}$/i.test(v)
