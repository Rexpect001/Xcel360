export const dynamic = 'force-dynamic'
import { fail, ok, preflight, withUser } from '@/lib/mobile/http'
import { sendConfirmLink } from '@/lib/email-confirm'

export const OPTIONS = preflight

/** POST -> send the signed-in student a new link to confirm their email. { state: 'sent' | 'recent' | 'confirmed' | 'limit' } */
export async function POST(req: Request) {
  return withUser(req, async (user) => {
    try {
      return ok({ state: await sendConfirmLink(user.id, 1) })
    } catch (e) {
      console.error('[mobile/confirm-email]', e)
      return fail('We could not send the email. Please try again later.', 502)
    }
  })
}
