export const dynamic = 'force-dynamic'
import { ApplicationStatus } from '@prisma/client'
import prisma from '@/lib/prisma'
import { fail, ok, preflight, readJson, withUser } from '@/lib/mobile/http'
import { STATUSES, setNotesKeepingOutcome, setStage, trackerItem, validId } from '@/lib/tracker'
import { trackActivity } from '@/lib/activity-logger'

export const OPTIONS = preflight

/** GET one tracked opportunity (by opportunity id). */
export async function GET(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  return withUser(req, async (user) => {
    if (!validId(params.id)) return fail('Not found.', 404)
    const item = await trackerItem(user.id, params.id)
    return item ? ok(item) : fail('This is not in your tracker.', 404)
  })
}

/** PATCH { status?, outcome?, notes? } -> moves the stage, records a result, or saves notes. */
export async function PATCH(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  return withUser(req, async (user) => {
    if (!validId(params.id)) return fail('Not found.', 404)
    const body = await readJson(req)
    const status = body?.status as ApplicationStatus | undefined
    const outcome = typeof body?.outcome === 'string' ? body.outcome.trim().slice(0, 200) : undefined
    const notes = body?.notes
    if (status !== undefined && !STATUSES.includes(status)) return fail('Choose a stage.')
    if (notes !== undefined && (typeof notes !== 'string' || notes.length > 2700)) return fail('Notes are too long.')
    if (status === 'RESULT' && !outcome) return fail('Choose the result first.')

    let title: string | undefined
    if (status) {
      const o = await setStage(user.id, params.id, status, outcome)
      if (!o) return fail('This opportunity is no longer listed.', 404)
      title = o.title
    }
    if (notes !== undefined) {
      const app = await prisma.application.findUnique({ where: { userId_opportunityId: { userId: user.id, opportunityId: params.id } }, select: { id: true, notes: true } })
      if (!app) return fail('Start tracking this first.', 404)
      await prisma.application.update({ where: { id: app.id }, data: { notes: setNotesKeepingOutcome(app.notes, notes) } })
    }
    trackActivity({
      userId: user.id, userEmail: user.email, userRole: user.role, action: 'APPLICATION_STATUS', resource: 'opportunity', resourceId: params.id, resourceName: title,
      details: [status && `Status: ${status}`, outcome && `Outcome: ${outcome}`, notes !== undefined && 'Notes updated'].filter(Boolean).join(' · ') || undefined, req,
    })
    return ok(await trackerItem(user.id, params.id))
  })
}

/** DELETE ?unsave=1 -> stops tracking; with unsave it also leaves the saved list. */
export async function DELETE(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  return withUser(req, async (user) => {
    if (!validId(params.id)) return fail('Not found.', 404)
    const unsave = new URL(req.url).searchParams.get('unsave') === '1'
    await prisma.application.deleteMany({ where: { userId: user.id, opportunityId: params.id } })
    if (unsave) await prisma.savedOpportunity.deleteMany({ where: { userId: user.id, opportunityId: params.id } })
    trackActivity({ userId: user.id, userEmail: user.email, userRole: user.role, action: 'APPLICATION_STATUS', resource: 'opportunity', resourceId: params.id, details: unsave ? 'Removed from tracker and saved list' : 'Stopped tracking this application', req })
    return ok({ removed: true })
  })
}
