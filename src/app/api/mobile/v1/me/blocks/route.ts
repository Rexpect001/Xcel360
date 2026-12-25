export const dynamic = 'force-dynamic'
import { fail, ok, preflight, readJson, withUser } from '@/lib/mobile/http'
import { listBlocks, unblock } from '@/lib/comments-service'

export const OPTIONS = preflight

/** GET the people the signed-in student blocked in comments. */
export async function GET(req: Request) {
  return withUser(req, async (user) => ok(await listBlocks(user.id)))
}

/** DELETE { id } - unblock. `id` comes from the list above. */
export async function DELETE(req: Request) {
  return withUser(req, async (user) => {
    const body = await readJson(req)
    if (typeof body?.id !== 'string') return fail('Bad request')
    await unblock(user.id, body.id)
    return ok(null)
  })
}
