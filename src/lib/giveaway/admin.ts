import prisma from '@/lib/prisma'
import { stateOf, type Question } from './core'

const MAX_ROWS = 1000

/** Every giveaway, and the entries of the one that is open on the admin page. */
export async function readGiveaways(id: string | null) {
  const list = await prisma.giveaway.findMany({ orderBy: { createdAt: 'desc' }, include: { prizes: { orderBy: { position: 'asc' } }, _count: { select: { entries: true } } } })
  const chosen = list.find((g) => g.id === id) ?? null
  const [entries, spun] = chosen ? await Promise.all([
    prisma.giveawayEntry.findMany({
      where: { giveawayId: chosen.id }, orderBy: [{ prizeId: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }], take: MAX_ROWS,
      select: { id: true, fullName: true, email: true, phone: true, score: true, passed: true, spunAt: true, status: true, createdAt: true, prize: { select: { label: true } } },
    }),
    prisma.giveawayEntry.count({ where: { giveawayId: chosen.id, spunAt: { not: null } } }),
  ]) : [[], 0]
  return {
    list: list.map((g) => ({
      id: g.id, title: g.title, intro: g.intro, startsAt: g.startsAt.toISOString(), endsAt: g.endsAt.toISOString(), published: g.published, state: stateOf(g),
      winChance: g.winChance, passMark: g.passMark, questions: g.questions as unknown as Question[], entries: g._count.entries,
      prizes: g.prizes.map((p) => ({ id: p.id, label: p.label, quantity: p.quantity, won: p.won })),
    })),
    openId: chosen?.id ?? null, spun,
    entries: entries.map((e) => ({ ...e, prize: e.prize?.label ?? null, code: e.id.slice(-6).toUpperCase(), spunAt: e.spunAt?.toISOString() ?? null, createdAt: e.createdAt.toISOString() })),
  }
}
export type GiveawayAdmin = Awaited<ReturnType<typeof readGiveaways>>
