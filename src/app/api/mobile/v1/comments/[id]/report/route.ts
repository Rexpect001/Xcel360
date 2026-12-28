export const dynamic = 'force-dynamic'
import { fail, ok, preflight, readJson, withUser } from '@/lib/mobile/http'
import { reportComment } from '@/lib/comments-service'

export const OPTIONS = preflight

/** POST { reason } - report someone else's comment. */
export async function POST(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  return withUser(req, async (user) => {
    const body = await readJson(req)
    try {
      const r = await reportComment(user.id, params.id, body?.reason)
      return r.ok ? ok(null) : fail(r.error, r.status)
    } catch (e) {
      console.error('[MOBILE COMMENT REPORT]', e)
      return fail('Could not send the report.', 500)
    }
  })
}
