export const dynamic = 'force-dynamic'
import { fail, ok, preflight, withUser } from '@/lib/mobile/http'
import { blockCommentAuthor } from '@/lib/comments-service'

export const OPTIONS = preflight

/** POST - stop seeing the author of this comment (Google Play's user-content policy requires it). */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  return withUser(req, async (user) => {
    try {
      const r = await blockCommentAuthor(user.id, params.id)
      return r.ok ? ok(null) : fail(r.error, r.status)
    } catch (e) {
      console.error('[MOBILE COMMENT BLOCK]', e)
      return fail('Could not block this person. Try again.', 500)
    }
  })
}
