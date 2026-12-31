export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAdmin } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { logActivity } from '@/lib/activity-logger'
import { GiveawayForm } from '@/lib/giveaway/core'
import { readGiveaways } from '@/lib/giveaway/admin'

const staff = () => requireAdmin('/giveaway').catch(() => null)
const fail = (error: string, status: number) => NextResponse.json({ error }, { status })

export async function GET(req: NextRequest) {
  if (!(await staff())) return fail('You do not have access to giveaways', 403)
  return NextResponse.json(await readGiveaways(req.nextUrl.searchParams.get('id')))
}

const id = z.string().min(1).max(40)
const Action = z.discriminatedUnion('action', [
  z.object({ action: z.literal('save'), id: id.optional(), form: z.unknown() }),
  z.object({ action: z.literal('publish'), id, on: z.boolean() }),
  z.object({ action: z.literal('delete'), id }),
  z.object({ action: z.literal('sent'), id, on: z.boolean() }), // id of the entry
  z.object({ action: z.literal('remove'), id }), // id of the entry
])

export async function POST(req: NextRequest) {
  const session = await staff()
  if (!session) return fail('You do not have access to giveaways', 403)
  const body = Action.safeParse(await req.json().catch(() => null))
  if (!body.success) return fail('Invalid request', 400)
  const a = body.data
  let show: string | null = 'id' in a && a.id ? a.id : null
  const log = (action: 'CREATE' | 'UPDATE' | 'DELETE' | 'PUBLISH' | 'UNPUBLISH', resourceName: string) => logActivity({
    userId: session.user.id, userEmail: session.user.email ?? undefined, userRole: session.user.role, action, resource: 'giveaway', resourceName, req,
  })

  if (a.action === 'save') {
    const f = GiveawayForm.safeParse(a.form)
    if (!f.success) return fail(f.error.issues[0].message, 400)
    const { prizes, ...g } = f.data
    const data = { ...g, startsAt: new Date(g.startsAt), endsAt: new Date(g.endsAt) }
    const before = a.id ? await prisma.giveawayPrize.findMany({ where: { giveawayId: a.id } }) : []
    const kept = new Set(prizes.map((p) => p.id))
    const lost = before.find((p) => p.won > 0 && !kept.has(p.id))
    if (lost) return fail(`${lost.label} has been won already, so it cannot be removed`, 409)
    const short = before.find((p) => { const now = prizes.find((x) => x.id === p.id); return now && now.quantity < p.won })
    if (short) return fail(`${short.won} of ${short.label} have been won already, so there cannot be fewer`, 409)
    show = await prisma.$transaction(async (tx) => {
      const saved = a.id ? await tx.giveaway.update({ where: { id: a.id }, data }) : await tx.giveaway.create({ data })
      // won: 0 again, in case someone wins one while this is being saved: the database then refuses the delete
      await tx.giveawayPrize.deleteMany({ where: { giveawayId: saved.id, won: 0, id: { notIn: prizes.flatMap((p) => (p.id ? [p.id] : [])) } } })
      for (const [position, p] of prizes.entries()) {
        const known = before.some((b) => b.id === p.id)
        const row = { label: p.label, quantity: p.quantity, position }
        if (known) await tx.giveawayPrize.update({ where: { id: p.id }, data: row })
        else await tx.giveawayPrize.create({ data: { ...row, giveawayId: saved.id } })
      }
      return saved.id
    }, { timeout: 20_000 })
    log(a.id ? 'UPDATE' : 'CREATE', g.title)
  } else if (a.action === 'publish') {
    const g = await prisma.giveaway.findUnique({ where: { id: a.id } })
    if (!g) return fail('Giveaway not found', 404)
    if (a.on) {
      if (g.endsAt <= new Date()) return fail('The end date has passed. Change it first.', 409)
      const clash = await prisma.giveaway.findFirst({ where: { id: { not: g.id }, published: true, endsAt: { gt: new Date() } } })
      if (clash) return fail(`“${clash.title}” is still running. End it or take it off the site first.`, 409)
    }
    await prisma.giveaway.update({ where: { id: g.id }, data: { published: a.on } })
    log(a.on ? 'PUBLISH' : 'UNPUBLISH', g.title)
  } else if (a.action === 'delete') {
    if (await prisma.giveawayEntry.count({ where: { giveawayId: a.id } })) return fail('People have joined this one, so it cannot be deleted. Take it off the site instead.', 409)
    const g = await prisma.giveaway.delete({ where: { id: a.id } }).catch(() => null)
    if (g) log('DELETE', g.title)
    show = null
  } else {
    const e = await prisma.giveawayEntry.findUnique({ where: { id: a.id } })
    if (!e) return fail('Entry not found', 404)
    show = e.giveawayId
    if (a.action === 'sent') {
      await prisma.giveawayEntry.updateMany({ where: { id: e.id, prizeId: { not: null }, status: { not: 'REMOVED' } }, data: { status: a.on ? 'SENT' : 'OPEN' } })
      log('UPDATE', `${e.fullName}: gift card ${a.on ? 'sent' : 'not sent'}`)
    } else {
      if (e.status === 'SENT') return fail('The gift card was already sent to this person', 409)
      await prisma.$transaction(async (tx) => {
        const mine = await tx.giveawayEntry.updateMany({ where: { id: e.id, status: 'OPEN' }, data: { status: 'REMOVED' } })
        // Read again: they may have won a moment ago
        const now = mine.count ? await tx.giveawayEntry.findUnique({ where: { id: e.id }, select: { prizeId: true } }) : null
        if (now?.prizeId) await tx.giveawayPrize.update({ where: { id: now.prizeId }, data: { won: { decrement: 1 } } })
      })
      log('DELETE', `${e.fullName} removed from the giveaway`)
    }
  }
  return NextResponse.json(await readGiveaways(show))
}
