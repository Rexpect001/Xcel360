export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validUnsubscribeToken } from '@/lib/email-utils'

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const email = searchParams.get('email')?.toLowerCase().trim() ?? ''
  const token = searchParams.get('token') ?? ''

  if (!email || !token) {
    return NextResponse.redirect(new URL('/unsubscribe?status=invalid', req.url))
  }

  if (!validUnsubscribeToken(email, token)) {
    return NextResponse.redirect(new URL('/unsubscribe?status=invalid', req.url))
  }

  const db = prisma as any
  await db.emailUnsubscribe.upsert({
    where: { email },
    update: {},
    create: { email },
  })

  return NextResponse.redirect(new URL('/unsubscribe?status=success', req.url))
}

/**
 * One-click unsubscribe (RFC 8058): Gmail and other mail apps POST to the List-Unsubscribe
 * URL in our bulk emails, with the address and token in the query string.
 */
export async function POST(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const email = searchParams.get('email')?.toLowerCase().trim() ?? ''
  const token = searchParams.get('token') ?? ''
  if (!email || !token || !validUnsubscribeToken(email, token)) {
    return NextResponse.json({ error: 'Invalid unsubscribe link' }, { status: 400 })
  }
  const db = prisma as any // eslint-disable-line @typescript-eslint/no-explicit-any
  await db.emailUnsubscribe.upsert({ where: { email }, update: {}, create: { email } })
  return NextResponse.json({ ok: true })
}
