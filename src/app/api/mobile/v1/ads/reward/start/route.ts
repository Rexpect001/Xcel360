export const dynamic = 'force-dynamic'
import { fail, ok, preflight, withUser } from '@/lib/mobile/http'
import { startReward } from '@/lib/monetization'

export const OPTIONS = preflight

/** POST -> a ticket for one rewarded ad (sent to AdMob as custom data, claimed after the reward). */
export async function POST(req: Request) {
  return withUser(req, async (user) => {
    const r = await startReward(user.id)
    if ('error' in r) return fail(r.error, 429)
    return ok(r)
  })
}
