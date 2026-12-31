export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { clientIp } from '@/lib/security/client-ip'
import { ipGroup, spend } from '@/lib/security/shared-limiter'
import { EntryForm, stateOf } from '@/lib/giveaway/core'
import { answer, currentGiveaway, enter, entryFor, publicView, spin } from '@/lib/giveaway/store'

const NO_STORE = { headers: { 'Cache-Control': 'private, no-store' } }
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, ...NO_STORE })
const cookieName = (id: string) => `giveaway_${id}`

/** The current giveaway and how far this browser has got in it. */
export async function GET(req: NextRequest) {
  const g = await currentGiveaway()
  if (!g) return NextResponse.json({ giveaway: null }, NO_STORE)
  return NextResponse.json({ giveaway: await publicView(g, await entryFor(g.id, req.cookies.get(cookieName(g.id))?.value)) }, NO_STORE)
}

const id = z.string().max(40)
const Action = z.discriminatedUnion('action', [
  z.object({ action: z.literal('enter'), id, form: z.unknown() }),
  z.object({ action: z.literal('answer'), id, answers: z.array(z.number().int().min(0).max(9)).max(10) }),
  z.object({ action: z.literal('spin'), id }),
])

export async function POST(req: NextRequest) {
  const body = Action.safeParse(await req.json().catch(() => null))
  if (!body.success) return fail('Something went wrong. Refresh the page and try again.', 400)
  const a = body.data
  const g = await currentGiveaway()
  if (!g || g.id !== a.id) return fail('This giveaway has changed. Refresh the page.', 409)
  if (stateOf(g) !== 'open') return fail(stateOf(g) === 'soon' ? 'This giveaway has not started yet.' : 'This giveaway has ended.', 409)

  if (a.action === 'enter') {
    const form = EntryForm.safeParse(a.form)
    if (!form.success) return NextResponse.json({ error: form.error.issues[0].message, field: form.error.issues[0].path[0] }, { status: 400, ...NO_STORE })
    // Generous, because one mobile network or campus can put hundreds of people behind one address
    if (!(await spend([{ name: 'giveaway-enter', key: ipGroup(clientIp(req.headers)), points: 100, seconds: 3600 }]))) return fail('Too many people are joining from your network. Try again in an hour.', 429)
    const r = await enter(g.id, form.data)
    if ('error' in r) return fail(r.error, 409)
    const res = NextResponse.json({ giveaway: await publicView(g, await entryFor(g.id, r.token)) }, NO_STORE)
    res.cookies.set(cookieName(g.id), r.token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/api/giveaway', expires: new Date(g.endsAt.getTime() + 90 * 864e5) })
    return res
  }

  const token = req.cookies.get(cookieName(g.id))?.value
  const me = await entryFor(g.id, token)
  if (!me) return fail('Enter your details first.', 401)
  if (a.action === 'answer') {
    if (a.answers.length !== (g.questions as unknown[]).length) return fail('Answer every question first.', 400)
    await answer(g, me, a.answers)
  } else {
    if (!me.passed) return fail('Answer the questions first.', 403)
    await spin(g, me)
  }
  return NextResponse.json({ giveaway: await publicView(g, await entryFor(g.id, token)) }, NO_STORE)
}
