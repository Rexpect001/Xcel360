export const dynamic = 'force-dynamic'
import { fail, ok, preflight, readJson } from '@/lib/mobile/http'
import { getMobileUser } from '@/lib/mobile/auth'
import { eventBatchSchema, linkAnonymousEvents, recordEvents } from '@/lib/recommender/events'

export const OPTIONS = preflight

/**
 * POST a batch of what the student did in the app. Works signed out too: the app
 * sends a random install id (`deviceId`), and those events join the account at sign-in.
 */
export async function POST(req: Request) {
  const body = await readJson(req)
  const parsed = eventBatchSchema.safeParse(body)
  if (!parsed.success) return fail('Invalid events.')
  const deviceId = typeof body?.deviceId === 'string' && /^[0-9a-z-]{8,64}$/i.test(body.deviceId) ? `app:${body.deviceId}` : null
  const user = await getMobileUser(req).catch(() => null)
  try {
    const saved = await recordEvents(parsed.data.events, { userId: user?.id ?? null, anonId: deviceId, source: 'app' })
    if (user && deviceId) await linkAnonymousEvents(deviceId, user.id)
    return ok({ saved })
  } catch (e) {
    console.error('[mobile events] record failed', e)
    return ok({ saved: 0 })
  }
}
