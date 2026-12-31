export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAdmin } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { logActivity } from '@/lib/activity-logger'
import { afterRound, approve, Listing, readFinder } from '@/lib/finder/review'
import { saveSettings, SCHEDULES, startFinder } from '@/lib/finder/run'

async function staff() {
  try { return await requireAdmin('/discover') } catch { return null }
}
const fail = (error: string, status: number) => NextResponse.json({ error }, { status })
const denied = () => fail('You do not have access to the Opportunity Finder', 403)

export async function GET() {
  if (!(await staff())) return denied()
  return NextResponse.json(await readFinder())
}

const id = z.string().min(1).max(40)
const Action = z.discriminatedUnion('action', [
  z.object({ action: z.literal('run') }),
  z.object({ action: z.literal('approve'), id, data: Listing }),
  z.object({ action: z.literal('reject'), id, reason: z.string().trim().max(200) }),
  z.object({ action: z.literal('again'), id }),
  z.object({ action: z.literal('add-source'), name: z.string().trim().min(2, 'Give the page a name').max(120), url: z.string().trim().url('Enter a full web address').max(1000).regex(/^https?:\/\//i, 'Enter a full web address'), type: z.enum(['LIST', 'PAGE']) }),
  z.object({ action: z.literal('set-source'), id, active: z.boolean() }),
  z.object({ action: z.literal('remove-source'), id }),
  z.object({ action: z.literal('settings'), schedule: z.enum(SCHEDULES), dailyUsd: z.number().min(0).max(20) }),
])

const NOT_STARTED = {
  busy: 'The finder is already looking.',
  limit: 'The finder has run as often as it can today. It can run again tomorrow.',
  no_budget: 'Today’s spending limit has been reached. An admin can raise it under Settings.',
}

export async function POST(req: NextRequest) {
  const session = await staff()
  if (!session) return denied()
  const parsed = Action.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Invalid request', 400)
  const a = parsed.data
  const by = session.user.name ?? session.user.email ?? 'Staff'
  const log = (entry: Pick<Parameters<typeof logActivity>[0], 'action' | 'resource' | 'resourceId' | 'resourceName' | 'details'>) =>
    void logActivity({ userId: session.user.id, userEmail: session.user.email ?? undefined, userRole: session.user.role, req, ...entry })

  switch (a.action) {
    case 'run': {
      const { started } = await startFinder()
      if (started !== 'ok') return fail(NOT_STARTED[started], started === 'busy' ? 409 : 429)
      log({ action: 'CREATE', resource: 'finder run' })
      break
    }
    case 'approve': {
      const opp = await approve(a.id, a.data, by)
      if (!opp) return fail('Someone else has already dealt with this one.', 409)
      log({ action: 'PUBLISH', resource: 'opportunity', resourceId: opp.id, resourceName: opp.title, details: 'Approved in the Opportunity Finder' })
      break
    }
    case 'reject': {
      const found = await prisma.finderItem.findUnique({ where: { id: a.id }, select: { data: true } })
      const r = await prisma.finderItem.updateMany({ where: { id: a.id, status: 'PENDING' }, data: { status: 'REJECTED', reason: a.reason || 'Rejected', reviewedBy: by, reviewedAt: new Date(), recheckAt: afterRound((found?.data as { deadline?: string | null } | null)?.deadline) } })
      if (!r.count) return fail('Someone else has already dealt with this one.', 409)
      break
    }
    // Read a skipped or rejected page again in the next run, even if it has not changed
    case 'again': {
      const item = await prisma.finderItem.findUnique({ where: { id: a.id }, select: { status: true, data: true } })
      if (!item || !['SKIPPED', 'REJECTED'].includes(item.status)) return fail('This one has already moved.', 409)
      await prisma.finderItem.update({ where: { id: a.id }, data: item.status === 'REJECTED' && item.data ? { status: 'PENDING', reason: null, recheckAt: null } : { status: 'FOUND', reason: null, contentHash: null, recheckAt: null } })
      break
    }
    case 'add-source': {
      const made = await prisma.finderSource.createMany({ data: { name: a.name, url: a.url, type: a.type }, skipDuplicates: true })
      if (!made.count) return fail('That page is already on the list.', 409)
      log({ action: 'CREATE', resource: 'finder source', resourceName: a.name, details: a.url })
      break
    }
    case 'set-source':
      await prisma.finderSource.updateMany({ where: { id: a.id }, data: { active: a.active } })
      break
    case 'remove-source': {
      const gone = await prisma.finderSource.findUnique({ where: { id: a.id } })
      if (gone) {
        // Unread pages from it go too; anything already read or decided stays
        await prisma.$transaction([prisma.finderItem.deleteMany({ where: { sourceId: a.id, status: 'FOUND' } }), prisma.finderSource.delete({ where: { id: a.id } })])
        log({ action: 'DELETE', resource: 'finder source', resourceName: gone.name, details: gone.url })
      }
      break
    }
    case 'settings':
      if (session.user.role !== 'ADMIN') return fail('Only an admin can change these settings.', 403)
      await saveSettings({ schedule: a.schedule, dailyUsd: a.dailyUsd })
      log({ action: 'UPDATE', resource: 'finder settings', details: `${{ off: 'Off', daily: 'Every day', monday: 'Every Monday' }[a.schedule]}, up to $${a.dailyUsd} a day` })
      break
  }
  return NextResponse.json(await readFinder())
}
