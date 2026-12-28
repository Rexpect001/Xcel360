export const dynamic = 'force-dynamic'
import { fail, ok, preflight, withUser } from '@/lib/mobile/http'
import { deleteComment } from '@/lib/comments-service'

export const OPTIONS = preflight

/** DELETE - your own comment (moderators: any). */
export async function DELETE(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  return withUser(req, async (user) => {
    const r = await deleteComment({ id: user.id, role: user.role }, params.id)
    return r.ok ? ok(null) : fail(r.error, r.status)
  })
}
