export const dynamic = 'force-dynamic'
import { ok, preflight, withUser } from '@/lib/mobile/http'
import { formatNaira, usesFor } from '@/lib/billing'
import { getCreditSettings, packOffers } from '@/lib/credit-settings'
import { paystackConfigured } from '@/lib/paystack'
import { adFreeUntil, playAccountId, suggestPack } from '@/lib/monetization'

export const OPTIONS = preflight

/** GET -> credit packs (with their Play product ids), a suggested pack, and ad-free status. */
export async function GET(req: Request) {
  return withUser(req, async (user) => {
    const [suggestion, freeUntil, packs, settings] = await Promise.all([suggestPack(user.id), adFreeUntil(user.id), packOffers(), getCreditSettings()])
    return ok({
      // price/was are the website (Paystack) prices; the Play Store build shows Google's own price
      packs: packs.map((p) => ({
        id: p.id, name: p.name, credits: p.credits, drafts: usesFor(p.credits), price: formatNaira(p.priceNaira),
        was: p.wasPriceNaira ? formatNaira(p.wasPriceNaira) : null, bonusCredits: p.bonusCredits, promo: p.promoLabel,
        blurb: p.blurb, featured: !!p.featured, playProductId: p.playProductId,
      })),
      suggestion,
      adFreeUntil: freeUntil?.toISOString() ?? null,
      adFreeDays: settings.adFreeDays,
      paystack: paystackConfigured(),
      playAccountId: playAccountId(user.id),
    })
  })
}
