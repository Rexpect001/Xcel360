export const dynamic = 'force-dynamic'
import { fail, ok, preflight, readJson, withUser } from '@/lib/mobile/http'
import { getBalance } from '@/lib/credits'
import { getCreditSettings } from '@/lib/credit-settings'
import { grantAdReward, readRewardTicket, requireAdmobSsv } from '@/lib/monetization'

export const OPTIONS = preflight

/**
 * POST { ticket } after the ad's EARNED_REWARD event -> adds the reward credits (amount and daily cap set in admin credit settings).
 * With ADMOB_REQUIRE_SSV=true only AdMob's server callback grants; this just reports the balance.
 */
export async function POST(req: Request) {
  return withUser(req, async (user) => {
    const body = await readJson(req)
    const nonce = typeof body?.ticket === 'string' ? await readRewardTicket(body.ticket, user.id) : null
    if (!nonce) return fail('This reward has expired. Please watch another ad.', 400)
    if (requireAdmobSsv()) return ok({ credits: (await getCreditSettings()).adRewardCredits, balance: await getBalance(user.id), pending: true })
    const r = await grantAdReward(user.id, nonce, 'app')
    if (!r.ok) return fail(r.error, 429)
    return ok({ credits: r.credits, balance: r.balance })
  })
}
