export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { getAuth } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { confirmWithLink, sendConfirmLink } from '@/lib/email-confirm'
import { getBalance } from '@/lib/credits'
import { clientIp } from '@/lib/security/client-ip'
import { ipGroup, spend } from '@/lib/security/shared-limiter'

/** POST { token } from the page behind the emailed link. */
export async function POST(req: NextRequest) {
  if (!(await spend([{ name: 'confirm-link', key: ipGroup(clientIp(req.headers)), points: 120, seconds: 3600 }]))) {
    return NextResponse.json({ error: 'Too many tries from your network. Please wait a while and open the link again.' }, { status: 429 })
  }
  const body = await req.json().catch(() => null)
  try {
    const done = typeof body?.token === 'string' && body.token.length < 200 ? await confirmWithLink(body.token) : null
    if (!done) return NextResponse.json({ error: 'This link has expired or is not complete.' }, { status: 400 })
    const [user, credits] = await Promise.all([prisma.user.findUnique({ where: { id: done.userId }, select: { name: true } }), getBalance(done.userId)])
    return NextResponse.json({ name: user?.name?.split(' ')[0] ?? null, credits })
  } catch (e) {
    console.error('[verify-email]', e)
    return NextResponse.json({ error: 'We could not confirm your email just now. Please try again.' }, { status: 500 })
  }
}

/** PUT: send the signed-in person a new link. */
export async function PUT() {
  const session = await getAuth()
  if (!session?.user?.id) return NextResponse.json({ error: 'Please sign in first.' }, { status: 401 })
  try {
    return NextResponse.json({ state: await sendConfirmLink(session.user.id, 1) })
  } catch (e) {
    console.error('[verify-email] could not send', e)
    return NextResponse.json({ error: 'We could not send the email. Please try again later.' }, { status: 502 })
  }
}
