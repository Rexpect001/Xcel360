import { createHash, randomBytes, randomInt } from 'crypto'
import type { Giveaway, GiveawayEntry, GiveawayPrize } from '@prisma/client'
import prisma from '@/lib/prisma'
import { sendMail } from '@/lib/mailer'
import { escapeHtml } from '@/lib/security/escape-html'
import { MAX_TRIES, emailKey, grade, phoneKey, pickPrize, stateOf, type Question } from './core'

type Full = Giveaway & { prizes: GiveawayPrize[] }
type Entry = GiveawayEntry & { prize: GiveawayPrize | null }

export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex')
const withPrizes = { prizes: { orderBy: { position: 'asc' as const } } }

/** The one to show: open now, or the next to open, or the last one that ended. */
export async function currentGiveaway(now = new Date()): Promise<Full | null> {
  return await prisma.giveaway.findFirst({ where: { published: true, endsAt: { gt: now } }, orderBy: { startsAt: 'asc' }, include: withPrizes }) ??
    await prisma.giveaway.findFirst({ where: { published: true }, orderBy: { endsAt: 'desc' }, include: withPrizes })
}

export const entryFor = (giveawayId: string, token: string | undefined): Promise<Entry | null> =>
  token ? prisma.giveawayEntry.findFirst({ where: { giveawayId, tokenHash: hashToken(token) }, include: { prize: true } }) : Promise.resolve(null)

/** Everything the public page may know. Never the right answers, contact details or how many cards are left. */
export async function publicView(g: Full, me: Entry | null) {
  const [players, winners] = await Promise.all([
    prisma.giveawayEntry.count({ where: { giveawayId: g.id, spunAt: { not: null }, status: { not: 'REMOVED' } } }),
    prisma.giveawayEntry.findMany({
      where: { giveawayId: g.id, prizeId: { not: null }, status: { not: 'REMOVED' } }, orderBy: { spunAt: 'desc' }, take: 100,
      select: { id: true, fullName: true, prize: { select: { label: true } } },
    }),
  ])
  return {
    id: g.id, title: g.title, intro: g.intro, startsAt: g.startsAt.toISOString(), endsAt: g.endsAt.toISOString(), state: stateOf(g),
    questions: (g.questions as unknown as Question[]).map(({ q, options }) => ({ q, options })),
    passMark: g.passMark, winChance: g.winChance,
    prizes: g.prizes.map((p) => ({ id: p.id, label: p.label })), allWon: g.prizes.every((p) => p.won >= p.quantity),
    players, winners: winners.map((w) => ({ id: w.id, name: w.fullName, prize: w.prize?.label ?? '' })),
    me: me && {
      firstName: me.fullName.split(' ')[0], passed: me.passed, score: me.score, triesLeft: Math.max(0, MAX_TRIES - me.tries),
      spun: !!me.spunAt, removed: me.status === 'REMOVED', prize: me.prize && me.status !== 'REMOVED' ? { id: me.prize.id, label: me.prize.label } : null, code: me.id.slice(-6).toUpperCase(),
    },
  }
}
export type GiveawayView = Awaited<ReturnType<typeof publicView>>

/** Register. Someone who comes back on another device with the same email and number carries on where they were. */
export async function enter(giveawayId: string, f: { fullName: string; email: string; phone: string }): Promise<{ token: string } | { error: string }> {
  const token = randomBytes(24).toString('base64url')
  const keys = { emailKey: emailKey(f.email), phoneKey: phoneKey(f.phone)! }
  try {
    await prisma.giveawayEntry.create({ data: { giveawayId, fullName: f.fullName, email: f.email, phone: f.phone, ...keys, tokenHash: hashToken(token) } })
    return { token }
  } catch (e) {
    if ((e as { code?: string }).code !== 'P2002') throw e
    const back = await prisma.giveawayEntry.updateMany({ where: { giveawayId, ...keys }, data: { tokenHash: hashToken(token) } })
    return back.count ? { token } : { error: 'This email or phone number has already been used. Each person can play once.' }
  }
}

export async function answer(g: Full, me: Entry, answers: number[]): Promise<void> {
  const score = grade(g.questions as unknown as Question[], answers)
  await prisma.giveawayEntry.updateMany({
    where: { id: me.id, passed: false, tries: { lt: MAX_TRIES } },
    data: { tries: { increment: 1 }, score, passed: score >= g.passMark },
  })
}

/** One spin, decided here. Spinning again gives the same result, and the cards given out can never pass the number there are. */
export async function spin(g: Full, me: Entry): Promise<void> {
  const prize = await prisma.$transaction(async (tx) => {
    const mine = await tx.giveawayEntry.updateMany({ where: { id: me.id, passed: true, spunAt: null, status: 'OPEN' }, data: { spunAt: new Date() } })
    if (!mine.count || randomInt(1_000_000) >= g.winChance * 10_000) return null
    for (;;) {
      const prizes = await tx.giveawayPrize.findMany({ where: { giveawayId: g.id } })
      const left = prizes.reduce((n, p) => n + Math.max(0, p.quantity - p.won), 0)
      const pick = left ? pickPrize(prizes, randomInt(left)) : null
      if (!pick) return null
      // Someone else may take the last one between reading and here; then choose again from what is left
      const got = await tx.giveawayPrize.updateMany({ where: { id: pick.id, won: { lt: pick.quantity } }, data: { won: { increment: 1 } } })
      if (!got.count) continue
      await tx.giveawayEntry.update({ where: { id: me.id }, data: { prizeId: pick.id } })
      return pick
    }
  }, { timeout: 20_000, maxWait: 10_000 })
  if (prize) void tellWinner(g, me, prize).catch((e) => console.error('[giveaway] could not tell the winner', me.id, e))
}

async function tellWinner(g: Giveaway, me: Entry, prize: GiveawayPrize) {
  const code = me.id.slice(-6).toUpperCase()
  const admins = await prisma.user.findMany({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true } })
  await prisma.notification.createMany({
    data: admins.map((a) => ({ userId: a.id, type: 'GENERAL' as const, title: 'Giveaway winner', message: `${me.fullName} won ${prize.label}. Check the entry, then send the gift card.`, link: '/admin/giveaway' })),
  })
  await sendMail({
    to: me.email, subject: `You won ${prize.label} in the Xcel360 giveaway`,
    html: `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#eef5fc;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<div style="max-width:560px;margin:24px auto;background:#ffffff;border-radius:18px;overflow:hidden;">
  <div style="background:#163b67;padding:26px 28px;"><img src="https://thexcel360.com/brand/xcel-white.png" alt="Xcel360" height="26" style="display:block;height:26px;width:auto;color:#ffffff;"></div>
  <div style="padding:28px;color:#253144;font-size:16px;line-height:25px;">
    <h1 style="margin:0 0 12px;font-size:24px;line-height:31px;color:#131c2b;">${escapeHtml(me.fullName.split(' ')[0])}, you won ${escapeHtml(prize.label)}</h1>
    <p style="margin:0 0 14px;">Congratulations! We check every winner first, then contact you by email or on ${escapeHtml(me.phone)}.</p>
    <p style="margin:0 0 14px;">Your winner code is <strong>${code}</strong>. Keep it.</p>
    <p style="margin:0;padding:14px 16px;background:#eef5fc;border-radius:10px;">We will never ask you to pay, or for your bank PIN or password, to receive your prize.</p>
  </div>
</div></body></html>`,
  }, { keepHours: 72 })
}
