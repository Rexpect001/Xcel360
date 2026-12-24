export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validUnsubscribeToken } from '@/lib/email-utils'

// Relative on purpose: behind the container proxy req.url is 0.0.0.0:3000, which sent people to a browser error.
function toPage(status: 'success' | 'invalid') {
  return new NextResponse(null, { status: 307, headers: { Location: `/unsubscribe?status=${status}` } })
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const email = searchParams.get('email')?.toLowerCase().trim() ?? ''
  const token = searchParams.get('token') ?? ''

  if (!email || !token) {
    return toPage('invalid')
  }

  if (!validUnsubscribeToken(email, token)) {
    return toPage('invalid')
  }

  const db = prisma as any
  await db.emailUnsubscribe.upsert({
    where: { email },
    update: {},
    create: { email },
  })

  return toPage('success')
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
