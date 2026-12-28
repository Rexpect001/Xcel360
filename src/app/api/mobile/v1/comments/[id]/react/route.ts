export const dynamic = 'force-dynamic'
import { fail, ok, preflight, readJson, withUser } from '@/lib/mobile/http'
import { reactToComment } from '@/lib/comments-service'

export const OPTIONS = preflight

/** POST { type: "LIKE" | "LOVE" | null } - react to a comment, change it, or (null) take it back. */
export async function POST(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  return withUser(req, async (user) => {
    const body = await readJson(req)
    try {
      const r = await reactToComment(user.id, params.id, body?.type)
      return r.ok ? ok(r.data) : fail(r.error, r.status)
    } catch (e) {
      console.error('[MOBILE COMMENT REACT]', e)
      return fail('Could not save your reaction. Try again.', 500)
    }
  })
}
