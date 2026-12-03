export const dynamic = 'force-dynamic'
import { randomUUID } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { getAuth } from '@/lib/auth'
import { rateLimitMiddleware } from '@/lib/security/rate-limiter'
import { eventBatchSchema, linkAnonymousEvents, recordEvents } from '@/lib/recommender/events'

const ANON = 'x360_aid'
const LINKED = 'x360_aid_user'

/**
 * POST a batch of what a visitor did on the website (views, time on page, Apply clicks,
 * searches, "Not for me"). Sent with navigator.sendBeacon, so the body may arrive as text.
 * Never fails loudly: tracking must not affect the page.
 */
export async function POST(req: NextRequest) {
  const limited = await rateLimitMiddleware('api')(req)
  if (limited) return limited

  let body: unknown
  try {
    body = JSON.parse(await req.text())
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 })
  }
  const parsed = eventBatchSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ ok: false }, { status: 400 })

  const session = await getAuth().catch(() => null)
  const userId = session?.user?.id ?? null
  const existing = req.cookies.get(ANON)?.value
  const anonId = existing && /^[0-9a-f-]{36}$/.test(existing) ? existing : randomUUID()

  const res = NextResponse.json({ ok: true })
  try {
    await recordEvents(parsed.data.events, { userId, anonId, source: 'web' })
    if (userId && req.cookies.get(LINKED)?.value !== userId) {
      await linkAnonymousEvents(anonId, userId)
      res.cookies.set(LINKED, userId, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 365 * 864e2, path: '/' })
    }
  } catch (e) {
    console.error('[events] record failed', e)
  }
  if (!existing || existing !== anonId) {
    res.cookies.set(ANON, anonId, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 365 * 864e2, path: '/' })
  }
  return res
}
