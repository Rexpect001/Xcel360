export const dynamic = 'force-dynamic'
import { ok, preflight, withUser } from '@/lib/mobile/http'
import { CREDIT_PACKS, formatNaira, usesFor } from '@/lib/billing'
import { paystackConfigured } from '@/lib/paystack'
import { AD_FREE_DAYS_AFTER_PURCHASE, PLAY_PRODUCTS, adFreeUntil, playAccountId, suggestPack } from '@/lib/monetization'

export const OPTIONS = preflight

/** GET -> credit packs (with their Play product ids), a suggested pack, and ad-free status. */
export async function GET(req: Request) {
  return withUser(req, async (user) => {
    const [suggestion, freeUntil] = await Promise.all([suggestPack(user.id), adFreeUntil(user.id)])
    return ok({
      packs: CREDIT_PACKS.map((p) => ({
        id: p.id, name: p.name, credits: p.credits, drafts: usesFor(p.credits), price: formatNaira(p.priceNaira),
        blurb: p.blurb, featured: !!p.featured, playProductId: PLAY_PRODUCTS[p.id] ?? null,
      })),
      suggestion,
      adFreeUntil: freeUntil?.toISOString() ?? null,
      adFreeDays: AD_FREE_DAYS_AFTER_PURCHASE,
      paystack: paystackConfigured(),
      playAccountId: playAccountId(user.id),
    })
  })
}
