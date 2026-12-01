export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { fulfilPayment } from '@/lib/paystack'

/** Paystack sends the buyer here after paying in the app; confirm the payment, then hand back to the app. */
export async function GET(req: Request) {
  const reference = new URL(req.url).searchParams.get('reference') ?? ''
  const result = /^x360m_[a-z0-9_]+$/i.test(reference) ? await fulfilPayment(reference).catch(() => 'pending' as const) : 'unknown'
  return NextResponse.redirect(`xcel360://billing?${new URLSearchParams({ status: result, reference })}`, 302)
}
