export const dynamic = 'force-dynamic'
import prisma from '@/lib/prisma'
import { fail, ok, preflight, readJson, withUser } from '@/lib/mobile/http'
import { getMobileUser } from '@/lib/mobile/auth'
import { trackActivity } from '@/lib/activity-logger'

export const OPTIONS = preflight

const EXPO_TOKEN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,}\]$/

/** POST { token, platform } -> this phone receives push notifications for the signed-in user. */
export async function POST(req: Request) {
  return withUser(req, async (user) => {
    const body = await readJson(req)
    const token = typeof body?.token === 'string' ? body.token.trim() : ''
    const platform = body?.platform === 'ios' || body?.platform === 'android' ? body.platform : null
    if (!EXPO_TOKEN.test(token) || !platform) return fail('Invalid push token.')
    // A phone belongs to whoever signed in on it last
    const known = await prisma.pushToken.findUnique({ where: { token }, select: { userId: true } })
    if (known?.userId !== user.id) {
      trackActivity({ userId: user.id, userEmail: user.email, userRole: user.role, action: 'PUSH_ENABLED', resource: 'device', resourceName: platform === 'ios' ? 'iPhone' : 'Android phone', details: 'Phone notifications switched on', req })
    }
    await prisma.pushToken.upsert({
      where: { token },
      update: { userId: user.id, platform, lastSeenAt: new Date() },
      create: { token, userId: user.id, platform },
    })
    return ok({ registered: true })
  })
}

/**
 * DELETE ?token= -> stop pushing to this phone (on sign-out). Works without a session too:
 * only the phone itself knows its push token, and after a forced sign-out (or a sign-out
 * whose request failed) there is no session left to send. Without this, a signed-out phone
 * kept receiving the previous person's reminders.
 */
export async function DELETE(req: Request) {
  const token = new URL(req.url).searchParams.get('token') ?? ''
  if (!EXPO_TOKEN.test(token)) return ok({ registered: false })
  const user = await getMobileUser(req)
  const { count } = await prisma.pushToken.deleteMany({ where: user ? { token, userId: user.id } : { token } })
  if (count && user) trackActivity({ userId: user.id, userEmail: user.email, userRole: user.role, action: 'PUSH_DISABLED', resource: 'device', details: 'Signed out on the phone', req })
  return ok({ registered: false })
}
