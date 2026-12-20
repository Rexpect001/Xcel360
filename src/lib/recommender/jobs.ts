import prisma from '@/lib/prisma'
import { parseEligibilityBatch } from './eligibility'
import { trainRanker } from './train'
import { tagListingsBatch } from './tags'

const DAY = 864e5

/**
 * "Students who engaged with A also engaged with B", rebuilt from the last 180 days.
 * Item-to-item cosine over the students who touched each listing; keeps the 20 best
 * neighbours per listing that share at least 2 students.
 */
export async function buildItemSimilarity() {
  const since = new Date(Date.now() - 180 * DAY)
  const [events, saves, apps] = await Promise.all([
    prisma.userEvent.findMany({
      where: { createdAt: { gte: since }, userId: { not: null }, opportunityId: { not: null }, type: { in: ['VIEW', 'APPLY_CLICK', 'SHARE'] } },
      select: { userId: true, opportunityId: true, type: true },
      take: 200_000,
    }),
    prisma.savedOpportunity.findMany({ where: { savedAt: { gte: since } }, select: { userId: true, opportunityId: true } }),
    prisma.application.findMany({ where: { createdAt: { gte: since } }, select: { userId: true, opportunityId: true } }),
  ])

  // listing -> (student -> strength)
  const items = new Map<string, Map<string, number>>()
  const add = (o: string, u: string, w: number) => {
    const m = items.get(o) ?? new Map<string, number>()
    m.set(u, Math.max(m.get(u) ?? 0, w))
    items.set(o, m)
  }
  for (const e of events) add(e.opportunityId!, e.userId!, e.type === 'VIEW' ? 1 : 2)
  for (const s of saves) add(s.opportunityId, s.userId, 3)
  for (const a of apps) add(a.opportunityId, a.userId, 3)

  // student -> listings (to visit only pairs that share someone)
  const byUser = new Map<string, string[]>()
  items.forEach((users, o) => users.forEach((_, u) => byUser.set(u, [...(byUser.get(u) ?? []), o])))
  const norm = new Map<string, number>()
  items.forEach((users, o) => norm.set(o, Math.sqrt(Array.from(users.values()).reduce((s, w) => s + w * w, 0))))

  const rows: { opportunityId: string; neighborId: string; score: number }[] = []
  items.forEach((users, a) => {
    const dot = new Map<string, number>()
    const shared = new Map<string, number>()
    users.forEach((wa, u) => {
      for (const b of byUser.get(u) ?? []) {
        if (b === a) continue
        dot.set(b, (dot.get(b) ?? 0) + wa * (items.get(b)!.get(u) ?? 0))
        shared.set(b, (shared.get(b) ?? 0) + 1)
      }
    })
    const best = Array.from(dot.entries())
      .filter(([b]) => (shared.get(b) ?? 0) >= 2)
      .map(([b, d]) => ({ b, s: d / ((norm.get(a) ?? 1) * (norm.get(b) ?? 1)) }))
      .sort((x, y) => y.s - x.s)
      .slice(0, 20)
    for (const { b, s } of best) rows.push({ opportunityId: a, neighborId: b, score: Math.round(s * 10000) / 10000 })
  })

  await prisma.$transaction([
    prisma.itemSimilarity.deleteMany({}),
    ...chunks(rows, 2000).map((data) => prisma.itemSimilarity.createMany({ data })),
  ])
  return { listings: items.size, pairs: rows.length }
}

function chunks<T>(arr: T[], n: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n))
  return out
}

/** Keep the tables small: suggestions shown for 120 days, events for 400 days. */
export async function pruneRecommenderData() {
  const [imps, events] = await Promise.all([
    prisma.recImpression.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 120 * DAY) } } }),
    prisma.userEvent.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 400 * DAY) } } }),
  ])
  return { impressions: imps.count, events: events.count }
}

/** The daily recommender jobs, each isolated so one failure doesn't stop the rest. */
export async function runRecommenderJobs({ eligibilityBudgetMs = 40_000 } = {}) {
  const out: Record<string, unknown> = {}
  const run = async (name: string, fn: () => Promise<unknown>) => {
    try {
      out[name] = { ok: true, ...(await fn() as object) }
    } catch (e) {
      console.error(`[recommender] ${name} failed`, e)
      out[name] = { ok: false, error: e instanceof Error ? e.message : 'Unknown' }
    }
  }
  await run('eligibility', () => parseEligibilityBatch({ budgetMs: eligibilityBudgetMs }))
  await run('tags', () => tagListingsBatch({ budgetMs: 25_000 })) // short: the daily request has other work to do
  await run('similarity', buildItemSimilarity)
  await run('training', trainRanker)
  await run('prune', pruneRecommenderData)
  return out
}
