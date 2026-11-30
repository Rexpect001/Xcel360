export const dynamic = 'force-dynamic'
import { fail, ok, preflight, readJson, withUser } from '@/lib/mobile/http'
import { respondToReminder } from '@/lib/reminders'

export const OPTIONS = preflight

/**
 * POST { id, response } -> stores the student's answer to a reminder, from a
 * push-notification button or the in-app list. response: APPLIED | GATHERING_DOCS |
 * REMIND_LATER | COMPLETE_PROFILE.
 */
export async function POST(req: Request) {
  return withUser(req, async (user) => {
    const body = await readJson(req)
    if (typeof body?.id !== 'string' || typeof body?.response !== 'string') return fail('Choose an answer.')
    const result = await respondToReminder({
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      notificationId: body.id,
      response: body.response,
      source: 'app',
      req,
    })
    if (!result.ok) return fail(result.error, result.status)
    return ok({ message: result.message, response: result.response })
  })
}
