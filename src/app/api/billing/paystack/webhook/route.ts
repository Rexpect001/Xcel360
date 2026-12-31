export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { fulfilPayment, validSignature } from '@/lib/paystack'
import { reversePayment } from '@/lib/payment-reversals'

/**
 * Paystack webhook. Set this URL in the Paystack dashboard:
 *   https://thexcel360.com/api/billing/paystack/webhook
 * Credits are added only after fulfilPayment re-verifies the payment with Paystack.
 */
export async function POST(req: NextRequest) {
  const raw = await req.text()
  if (!validSignature(raw, req.headers.get('x-paystack-signature'))) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
  }

  let event: { event?: string; data?: { reference?: string; transaction_reference?: string; status?: string } }
  try {
    event = JSON.parse(raw)
  } catch {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 })
  }

  if (event.event === 'charge.success' && typeof event.data?.reference === 'string') {
    try {
      const result = await fulfilPayment(event.data.reference)
      console.log('[paystack webhook]', event.data.reference, result)
      // Paystack says it was paid but could not confirm it just now: a 500 makes it call again later
      if (result === 'pending') return NextResponse.json({ error: 'Retry' }, { status: 500 })
    } catch (error) {
      console.error('[paystack webhook] fulfil failed', error)
      // A 500 makes Paystack retry later
      return NextResponse.json({ error: 'Retry' }, { status: 500 })
    }
  }
  // A refund we (or Paystack) processed: take the credits back. The signature check above
  // proves the event came from Paystack.
  if (event.event === 'refund.processed' && typeof event.data?.transaction_reference === 'string') {
    try {
      const result = await reversePayment(event.data.transaction_reference, 'Paystack refund')
      console.log('[paystack webhook] refund', event.data.transaction_reference, result)
    } catch (error) {
      console.error('[paystack webhook] refund reversal failed', error)
      return NextResponse.json({ error: 'Retry' }, { status: 500 })
    }
  }
  // Disputes are only logged: most are settled in our favour, and a lost one ends in a refund event
  if (event.event?.startsWith('charge.dispute.')) console.warn('[paystack webhook] dispute', event.event, JSON.stringify(event.data ?? {}).slice(0, 500))

  return NextResponse.json({ received: true })
}
