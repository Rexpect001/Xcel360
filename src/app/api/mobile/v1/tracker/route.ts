export const dynamic = 'force-dynamic'
import { ApplicationStatus } from '@prisma/client'
import { fail, ok, preflight, readJson, withUser } from '@/lib/mobile/http'
import { STATUSES, setStage, trackerItem, trackerItems, validId } from '@/lib/tracker'
import { trackActivity } from '@/lib/activity-logger'

export const OPTIONS = preflight

/** GET the student's application tracker: saved + applications, by stage (same data as the website). */
export async function GET(req: Request) {
  return withUser(req, async (user) => ok(await trackerItems(user.id)))
}

/** POST { opportunityId, status? = PREPARING } -> starts tracking it (with a document checklist). */
export async function POST(req: Request) {
  return withUser(req, async (user) => {
    const body = await readJson(req)
    if (!validId(body?.opportunityId)) return fail('Choose an opportunity to track.')
    const status = (body?.status ?? 'PREPARING') as ApplicationStatus
    if (!STATUSES.includes(status)) return fail('Choose a stage.')
    const o = await setStage(user.id, body.opportunityId, status)
    if (!o) return fail('This opportunity is no longer listed.', 404)
    trackActivity({ userId: user.id, userEmail: user.email, userRole: user.role, action: 'APPLY', resource: 'opportunity', resourceId: o.id, resourceName: o.title, details: `Started tracking an application (${status.toLowerCase()}) in the app`, req })
    return ok(await trackerItem(user.id, o.id))
  })
}
