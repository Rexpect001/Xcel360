import { createHash } from 'crypto'
import { Prisma } from '@prisma/client'
import prisma from '@/lib/prisma'
import { googlePlayAccessToken } from '@/lib/monetization'
import { logActivity } from '@/lib/activity-logger'

/**
 * Taking credits back when a payment is reversed (Google Play refund or chargeback, Paystack
 * refund). Before Dec 2026 a refunded buyer kept the credits.
 *
 * The whole amount that was credited comes off, even if some of it was already spent, so the
 * balance can go below zero; spending then stops until it is topped up again. Each reversal
 * is one ledger row with a unique reference, so running this twice changes nothing.
 */
export type ReversalResult = 'reversed' | 'already' | 'not-found' | 'not-paid'

const PACKAGE_NAME = 'com.thexcel360.app'

/** The ledger row that credited this payment (Play uses the payment reference, Paystack `pay:<ref>`). */
const creditReference = (payment: { provider: string; reference: string }) =>
  payment.provider === 'google_play' ? payment.reference : `pay:${payment.reference}`

export async function reversePayment(reference: string, why: string): Promise<ReversalResult> {
  const payment = await prisma.payment.findUnique({ where: { reference } })
  if (!payment) return 'not-found'
  if (payment.status === 'REFUNDED') return 'already'
  if (payment.status !== 'SUCCESS') return 'not-paid'

  // Take back what was actually credited (offers can add bonus credits), not the pack size
  const credited = await prisma.creditEntry.findUnique({ where: { reference: creditReference(payment) }, select: { delta: true } })
  const amount = credited?.delta ?? payment.credits

  try {
    await prisma.$transaction([
      prisma.creditEntry.create({
        data: {
          userId: payment.userId,
          delta: -amount,
          reason: 'PAYMENT_REVERSED',
          reference: `reversal:${payment.reference}`,
          note: `${why} - ${amount} credits removed`,
        },
      }),
      prisma.payment.update({ where: { id: payment.id }, data: { status: 'REFUNDED' } }),
    ])
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return 'already'
    throw error
  }
  await logActivity({
    userId: payment.userId,
    action: 'PURCHASE',
    resource: 'credits',
    resourceName: `${amount} credits removed`,
    details: `${why} (${payment.reference})`,
    source: payment.provider === 'google_play' ? 'app' : 'web',
  })
  return 'reversed'
}

type VoidedPurchase = { orderId?: string; purchaseToken?: string; voidedReason?: number; voidedSource?: number }

// Google's codes: https://developer.android.com/google/play/billing/voided-purchases
const VOIDED_REASON: Record<number, string> = {
  0: 'other', 1: 'remorse', 2: 'not received', 3: 'defective', 4: 'accidental purchase',
  5: 'fraud', 6: 'friendly fraud', 7: 'chargeback', 8: 'unacknowledged purchase',
}

/**
 * Daily: ask Google Play for purchases refunded, cancelled or charged back in the last 30 days
 * (the longest window it allows) and reverse any we credited.
 */
export async function syncPlayVoidedPurchases(): Promise<{ ok: boolean; checked: number; reversed: number; error?: string }> {
  const token = await googlePlayAccessToken()
  if (!token) return { ok: false, checked: 0, reversed: 0, error: 'GOOGLE_PLAY_SERVICE_ACCOUNT_JSON not set' }

  const startTime = Date.now() - 30 * 864e5
  let pageToken: string | undefined
  let checked = 0
  let reversed = 0
  do {
    const url = new URL(`https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE_NAME}/purchases/voidedpurchases`)
    url.searchParams.set('startTime', String(startTime))
    url.searchParams.set('maxResults', '1000')
    if (pageToken) url.searchParams.set('token', pageToken)
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
    if (!res.ok) {
      const text = (await res.text().catch(() => '')).slice(0, 200)
      return { ok: false, checked, reversed, error: `Google Play ${res.status}: ${text}` }
    }
    const body = (await res.json()) as { voidedPurchases?: VoidedPurchase[]; tokenPagination?: { nextPageToken?: string } }
    for (const v of body.voidedPurchases ?? []) {
      checked++
      // Same reference rule as verifyPlayPurchase: the order id, or a hash of the token without one
      const orderId = v.orderId ?? (v.purchaseToken ? createHash('sha256').update(v.purchaseToken).digest('hex').slice(0, 40) : null)
      if (!orderId) continue
      const why = `Google Play ${VOIDED_REASON[v.voidedReason ?? 0] ?? 'refund'}`
      if ((await reversePayment(`play:${orderId}`, why)) === 'reversed') reversed++
    }
    pageToken = body.tokenPagination?.nextPageToken
  } while (pageToken)
  return { ok: true, checked, reversed }
}
