export const dynamic = 'force-dynamic'
import crypto from 'crypto'
import prisma from '@/lib/prisma'
import { fail, ok, preflight, readJson, withUser } from '@/lib/mobile/http'
import { findOffer } from '@/lib/credit-settings'
import { initializeTransaction, paystackConfigured } from '@/lib/paystack'

export const OPTIONS = preflight

const SITE = process.env.NEXT_PUBLIC_APP_URL ?? 'https://thexcel360.com'

/**
 * POST { packId } -> Paystack checkout URL, for the side-loaded APK only (the Play Store build
 * must use Google Play Billing). Credits arrive through the existing webhook.
 */
export async function POST(req: Request) {
  return withUser(req, async (user) => {
    if (!paystackConfigured()) return fail('Payments are not available yet. Please try again later.', 503)
    const body = await readJson(req)
    const pack = await findOffer(body?.packId)
    if (!pack) return fail('Choose a credit pack.')
    const reference = `x360m_${Date.now().toString(36)}_${crypto.randomBytes(5).toString('hex')}`
    const amountKobo = pack.priceNaira * 100
    await prisma.payment.create({ data: { userId: user.id, reference, packId: pack.id, credits: pack.credits, amount: amountKobo, currency: 'NGN' } })
    try {
      const url = await initializeTransaction({
        email: user.email, amountKobo, reference,
        callbackUrl: `${SITE}/api/mobile/v1/billing/paystack/return`,
        metadata: { userId: user.id, packId: pack.id, credits: pack.credits, via: 'app' },
      })
      return ok({ url, reference })
    } catch (error) {
      console.error('[mobile billing/paystack]', error)
      await prisma.payment.update({ where: { reference }, data: { status: 'FAILED' } }).catch(() => {})
      return fail('Could not start the payment. Please try again.', 502)
    }
  })
}
