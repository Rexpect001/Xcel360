export const dynamic = 'force-dynamic'
import { fail, ok, preflight, readJson, withUser } from '@/lib/mobile/http'
import { removeAvatar, saveAvatar } from '@/lib/avatar'

export const OPTIONS = preflight

/** POST { image: base64 } -> stores the signed-in student's profile picture and returns its URL. */
export async function POST(req: Request) {
  return withUser(req, async (user) => {
    const body = await readJson(req)
    const r = await saveAvatar(user.id, body?.image)
    return r.ok ? ok({ image: r.image }) : fail(r.error)
  })
}

/** DELETE -> removes the profile picture; the app falls back to the initial. */
export async function DELETE(req: Request) {
  return withUser(req, async (user) => {
    await removeAvatar(user.id)
    return ok({ image: null })
  })
}
