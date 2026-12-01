export const dynamic = 'force-dynamic'
import { fail, ok, preflight, readJson, withUser } from '@/lib/mobile/http'
import { verifyPlayPurchase } from '@/lib/monetization'

export const OPTIONS = preflight

/**
 * POST { productId, purchaseToken } -> checks the purchase with Google Play and adds the credits once.
 * The app finishes (consumes) the purchase only after this answers ok, so a failed check is retried
 * the next time the app opens.
 */
export async function POST(req: Request) {
  return withUser(req, async (user) => {
    const body = await readJson(req)
    const productId = typeof body?.productId === 'string' ? body.productId : ''
    const purchaseToken = typeof body?.purchaseToken === 'string' ? body.purchaseToken : ''
    if (!productId || !purchaseToken || purchaseToken.length > 4096) return fail('Invalid purchase.')
    const r = await verifyPlayPurchase(user.id, productId, purchaseToken)
    if (!r.ok) return fail(r.error, r.status === 'pending' ? 409 : r.status === 'invalid' ? 400 : 503)
    return ok(r)
  })
}
