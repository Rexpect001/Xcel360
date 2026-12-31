import { z } from 'zod'
import prisma from '@/lib/prisma'
import { notifyMatchingUsers } from '@/lib/notifications'
import { generateAndStoreOpImage } from '@/lib/generateOpImage'
import { revalidateOpportunityPages } from '@/lib/revalidate-opportunities'
import { ensureSources, getSettings, isRunning, lagosDay } from './run'
import { realDate, type Evidence, type FoundListing, type Warning } from './checks'

/** What staff see and decide. Only approve() puts anything on the site. */

const list = (max: number, len: number) => z.array(z.string().trim().min(1).max(len)).max(max)
export const Listing = z.object({
  kind: z.enum(['SCHOLARSHIP', 'FELLOWSHIP', 'INTERNSHIP', 'JOB']),
  title: z.string().trim().min(2, 'Add a title').max(300),
  hostOrg: z.string().trim().min(2, 'Add who offers it').max(200),
  country: z.string().trim().min(2, 'Add the country').max(100),
  fundingType: z.string().trim().min(2).max(100).refine((v) => v !== 'Not stated', 'Choose the funding'),
  field: z.string().trim().min(2).max(100),
  fieldTags: list(20, 100), programLevel: list(10, 100), requiredDocs: list(50, 200),
  deadline: z.string().nullable().refine((v) => v === null || realDate(v) !== null, 'The deadline is not a real date').refine((v) => v === null || v >= lagosDay(), 'The deadline has passed'),
  eligibility: z.string().trim().min(2, 'Add who can apply').max(10_000),
  description: z.string().trim().max(10_000),
  applicationLink: z.string().trim().max(2000).refine((v) => { try { return /^https?:$/.test(new URL(v).protocol) } catch { return false } }, 'The application link must be a full web address'),
  salary: z.string().trim().max(100).nullable(),
})

/** When to look at a decided page again: a month after its round is over, so next year's round is found too. */
export const afterRound = (deadline: string | null | undefined) => new Date((deadline ? Date.parse(`${deadline}T00:00:00Z`) : Date.now() + 150 * 864e5) + 30 * 864e5)

export async function readFinder() {
  await ensureSources()
  const [items, skipped, sources, day, settings, waiting] = await Promise.all([
    prisma.finderItem.findMany({ where: { status: 'PENDING' }, include: { source: { select: { name: true } } }, orderBy: { updatedAt: 'desc' }, take: 100 }),
    prisma.finderItem.findMany({ where: { status: { in: ['SKIPPED', 'REJECTED'] } }, select: { id: true, label: true, url: true, status: true, reason: true, updatedAt: true }, orderBy: { updatedAt: 'desc' }, take: 60 }),
    prisma.finderSource.findMany({ select: { id: true, name: true, url: true, type: true, active: true, checkedAt: true, result: true }, orderBy: { name: 'asc' } }),
    prisma.finderDay.findFirst({ orderBy: { day: 'desc' } }),
    getSettings(),
    prisma.finderItem.count({ where: { status: 'FOUND' } }),
  ])
  return {
    items: items.map((i) => ({
      id: i.id, url: i.url, source: i.source?.name ?? null, foundAt: i.updatedAt,
      data: i.data as unknown as FoundListing, evidence: i.evidence as unknown as Evidence[], warnings: i.warnings as unknown as Warning[],
    })),
    skipped, sources, settings, waiting,
    last: day && { day: day.day, running: isRunning(day), status: day.status, at: day.startedAt, queued: day.queued, pages: day.pages, note: day.note },
    spentToday: day?.day === lagosDay() ? day.costUsd : 0,
  }
}
export type FinderState = Awaited<ReturnType<typeof readFinder>>

const TYPE = { SCHOLARSHIP: 'scholarship', FELLOWSHIP: 'scholarship', INTERNSHIP: 'internship', JOB: 'job' } as const

/** Publish one item. Only the first of two people pressing the button at once gets through. */
export async function approve(id: string, d: z.infer<typeof Listing>, by: string) {
  const job = d.kind === 'JOB' || d.kind === 'INTERNSHIP'
  const deadline = d.deadline ? new Date(`${d.deadline}T00:00:00Z`) : null
  const opp = await prisma.$transaction(async (tx) => {
    const mine = await tx.finderItem.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: 'APPROVED', reviewedBy: by, reviewedAt: new Date(), data: { ...d }, label: d.title, recheckAt: afterRound(d.deadline) },
    })
    if (!mine.count) return null
    const made = await tx.opportunity.create({
      data: {
        title: d.title, category: job ? (d.kind as 'JOB' | 'INTERNSHIP') : 'SCHOLARSHIP', fellowship: d.kind === 'FELLOWSHIP',
        hostOrg: d.hostOrg, country: d.country, fundingType: d.fundingType, field: d.field, fieldTags: d.fieldTags, programLevel: d.programLevel,
        deadline, eligibility: d.eligibility, description: d.description || null, requiredDocs: d.requiredDocs, applicationLink: d.applicationLink,
        ...(job ? { company: d.hostOrg, salary: d.salary || null, remote: /^remote$/i.test(d.country), experienceLevel: d.kind === 'INTERNSHIP' ? 'Internship' : null } : {}),
        postedBy: by,
      },
    })
    await tx.finderItem.update({ where: { id }, data: { opportunityId: made.id } })
    return made
  })
  if (!opp) return null
  revalidateOpportunityPages()
  // Picture and student alerts take a while, so nobody waits for them
  void (async () => {
    const app = process.env.NEXTAUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? 'https://thexcel360.com'
    const imageUrl = await generateAndStoreOpImage(opp.id, TYPE[d.kind], app)
    if (imageUrl) await prisma.opportunity.update({ where: { id: opp.id }, data: { imageUrl } })
    await notifyMatchingUsers(opp.id)
  })().catch((e) => console.error('[finder] after approving', opp.id, e))
  return opp
}
