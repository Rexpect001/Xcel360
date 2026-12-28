export const dynamic = 'force-dynamic'
import { fail, ok, optionalUser, preflight, readJson, withUser } from '@/lib/mobile/http'
import { createComment, listComments } from '@/lib/comments-service'

export const OPTIONS = preflight

/** GET ?before=ISO - the listing's discussion (signed out works too). */
export async function GET(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const { user, retry } = await optionalUser(req)
  if (retry) return retry
  try {
    const r = await listComments(params.id, user ? { id: user.id, role: user.role } : null, new URL(req.url).searchParams.get('before'))
    return r.ok ? ok(r.data) : fail(r.error, r.status)
  } catch (e) {
    console.error('[MOBILE COMMENTS GET]', e)
    return fail('Could not load comments.', 500)
  }
}

/** POST { body, parentId? } - post a comment or a reply. */
export async function POST(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  return withUser(req, async (user) => {
    const body = await readJson(req)
    if (!body) return fail('Bad request')
    try {
      const r = await createComment(user.id, { ...body, opportunityId: params.id })
      return r.ok ? ok(r.data, {}, 201) : fail(r.error, r.status)
    } catch (e) {
      console.error('[MOBILE COMMENTS POST]', e)
      return fail('Could not post your comment. Try again.', 500)
    }
  })
}
