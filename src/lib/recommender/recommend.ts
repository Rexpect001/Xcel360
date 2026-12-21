import { randomUUID } from 'crypto'
import prisma from '@/lib/prisma'
import { scoreOpportunity, type MatchableOpportunity, type MatchableProfile, type OpportunityMatch } from '@/lib/matching'
import { scoreJob, type JobProfile } from '@/lib/job-matching'
import { blend, cosine, embed, listingVector, profileVector, type Vec } from './embed'
import { FEATURES, activeModel, predict } from './model'
import { semanticScores } from './semantic'

/**
 * Phases 3 + 4 at serving time: rank listings for one student with the active model.
 *
 *  1. drop listings the student can't apply for, dismissed, or already applied to
 *  2. build features (profile match, meaning similarity, behaviour, collaborative, popularity...)
 *  3. score with the active model and sort
 *  4. put one "explore" pick in the list so the model keeps learning about listings it ranks low
 *  5. log what was shown (with the features) - tomorrow's training data
 */

const DAY = 864e5

type Candidate = MatchableOpportunity & {
  id: string
  createdAt?: Date | string | null
  fieldTags: string[]
  programLevel: string[]
  hostOrg?: string | null
  // Job and internship fields (used when kind is 'job')
  category?: string | null
  remote?: boolean | null
  jobType?: string | null
  experienceLevel?: string | null
  skills?: string[] | null
}

export type Ranked<T> = T & OpportunityMatch & { rank: number; explore?: boolean }

interface Signals {
  dismissed: Set<string>
  applied: Set<string>
  /** opportunityId -> positive weight from views, saves, applications (time-decayed) */
  engaged: Map<string, number>
  searches: { query: string; at: Date }[]
  seen: Map<string, number>
  cf: Map<string, number>
  extraText: Map<string, Parameters<typeof listingVector>[0]>
}

const EVENT_WEIGHT: Record<string, number> = { VIEW: 1, DWELL: 1.5, APPLY_CLICK: 3, SHARE: 2, DISMISS: -2 }

function decay(at: Date, halfLifeDays = 30) {
  return Math.pow(0.5, (Date.now() - at.getTime()) / DAY / halfLifeDays)
}

async function loadSignals(userId: string, candidateIds: Set<string>): Promise<Signals> {
  const since = new Date(Date.now() - 120 * DAY)
  const [events, saved, apps, seen] = await Promise.all([
    prisma.userEvent.findMany({
      where: { userId, createdAt: { gte: since }, type: { in: ['VIEW', 'DWELL', 'APPLY_CLICK', 'SHARE', 'DISMISS', 'SEARCH'] } },
      orderBy: { createdAt: 'desc' },
      take: 400,
      select: { type: true, opportunityId: true, query: true, dwellMs: true, createdAt: true },
    }),
    prisma.savedOpportunity.findMany({ where: { userId }, orderBy: { savedAt: 'desc' }, take: 200, select: { opportunityId: true, savedAt: true } }),
    prisma.application.findMany({ where: { userId }, take: 200, select: { opportunityId: true, createdAt: true, status: true } }),
    prisma.recImpression.groupBy({
      by: ['opportunityId'],
      where: { userId, createdAt: { gte: new Date(Date.now() - 30 * DAY) } },
      _count: { _all: true },
    }),
  ])

  const engaged = new Map<string, number>()
  const bump = (id: string | null, w: number) => { if (id) engaged.set(id, (engaged.get(id) ?? 0) + w) }
  const dismissed = new Set<string>()
  const searches: Signals['searches'] = []
  for (const e of events) {
    if (e.type === 'SEARCH') {
      if (e.query && searches.length < 12) searches.push({ query: e.query, at: e.createdAt })
      continue
    }
    if (e.type === 'DISMISS' && e.opportunityId) dismissed.add(e.opportunityId)
    if (e.type === 'DWELL' && (e.dwellMs ?? 0) < 20_000) continue // a quick bounce isn't interest
    bump(e.opportunityId, (EVENT_WEIGHT[e.type] ?? 0) * decay(e.createdAt))
  }
  for (const s of saved) bump(s.opportunityId, 3 * decay(s.savedAt, 60))
  const applied = new Set<string>()
  for (const a of apps) {
    bump(a.opportunityId, 4 * decay(a.createdAt, 60))
    if (a.status !== 'INTERESTED' && a.status !== 'PREPARING') applied.add(a.opportunityId) // already submitted: no need to suggest it
  }

  const positives = Array.from(engaged.entries()).filter(([, w]) => w > 0).map(([id]) => id)
  const missing = positives.filter((id) => !candidateIds.has(id)).slice(0, 60)
  const [neighbors, extra] = await Promise.all([
    positives.length
      ? prisma.itemSimilarity.findMany({ where: { opportunityId: { in: positives.slice(0, 60) } }, select: { opportunityId: true, neighborId: true, score: true } })
      : Promise.resolve([]),
    missing.length
      ? prisma.opportunity.findMany({ where: { id: { in: missing } }, select: { id: true, title: true, field: true, fieldTags: true, programLevel: true, eligibility: true } })
      : Promise.resolve([]),
  ])

  // Collaborative score: sum of neighbour similarity, weighted by how much the student liked the source
  const cf = new Map<string, number>()
  for (const n of neighbors) {
    const w = Math.min(engaged.get(n.opportunityId) ?? 0, 4) / 4
    cf.set(n.neighborId, (cf.get(n.neighborId) ?? 0) + n.score * w)
  }

  return {
    dismissed, applied, engaged, searches, cf,
    seen: new Map(seen.map((s) => [s.opportunityId, s._count._all])),
    extraText: new Map(extra.map((o) => [o.id, o])),
  }
}

/**
 * Start loading a student's history before the candidates are known, so a page can fetch it
 * alongside its own data and share it between several recommend() calls (the dashboard ranks
 * scholarships and jobs from the same history). Text for engaged listings is fetched for all of
 * them, since we don't yet know which will be candidates.
 */
export function prefetchSignals(userId: string): Promise<Signals> {
  return loadSignals(userId, new Set())
}

// ─── Popularity across all students (cached) ─────────────────────────────────

let popular: { at: number; map: Map<string, number> } | null = null

async function popularity(): Promise<Map<string, number>> {
  if (popular && Date.now() - popular.at < 30 * 60_000) return popular.map
  const since = new Date(Date.now() - 30 * DAY)
  const [views, saves] = await Promise.all([
    prisma.userEvent.groupBy({ by: ['opportunityId'], where: { createdAt: { gte: since }, type: { in: ['VIEW', 'APPLY_CLICK'] }, opportunityId: { not: null } }, _count: { _all: true } }),
    prisma.savedOpportunity.groupBy({ by: ['opportunityId'], where: { savedAt: { gte: since } }, _count: { _all: true } }),
  ])
  const raw = new Map<string, number>()
  for (const v of views) if (v.opportunityId) raw.set(v.opportunityId, v._count._all)
  for (const s of saves) raw.set(s.opportunityId, (raw.get(s.opportunityId) ?? 0) + 3 * s._count._all)
  const max = Math.max(1, ...Array.from(raw.values()))
  const map = new Map(Array.from(raw.entries()).map(([id, n]) => [id, Math.log1p(n) / Math.log1p(max)]))
  popular = { at: Date.now(), map }
  return map
}

// ─── Features ────────────────────────────────────────────────────────────────

function featuresFor(o: Candidate, m: OpportunityMatch, ctx: { pv: Vec | null; bv: Vec | null; qv: Vec | null; s: Signals; pop: Map<string, number>; cfMax: number; sem: Map<string, number> | null }) {
  const v = listingVector(o)
  const days = o.deadline ? (new Date(o.deadline).getTime() - Date.now()) / DAY : null
  const age = o.createdAt ? (Date.now() - new Date(o.createdAt).getTime()) / DAY : 365
  const urgency = days == null ? 0.2 : days < 3 ? 0.1 : days <= 45 ? 1 : days <= 120 ? 0.5 : 0.2
  const x: Record<(typeof FEATURES)[number], number> = {
    rule_score: m.score / 100,
    level_match: m.parts?.level ? 1 : 0,
    country_match: m.parts?.country ? 1 : 0,
    field_match: m.parts?.field ? 1 : 0,
    course_match: m.parts?.course ? 1 : 0,
    profile_sim: Math.max(0, cosine(ctx.pv, v)),
    behavior_sim: Math.max(0, cosine(ctx.bv, v)),
    query_sim: Math.max(0, cosine(ctx.qv, v)),
    cf_score: ctx.cfMax > 0 ? (ctx.s.cf.get(o.id) ?? 0) / ctx.cfMax : 0,
    popularity: ctx.pop.get(o.id) ?? 0,
    freshness: Math.exp(-Math.max(0, age) / 30),
    urgency,
    fully_funded: /fully/i.test(o.fundingType ?? '') ? 1 : 0,
    featured: o.featured ? 1 : 0,
    seen_no_click: Math.min((ctx.s.seen.get(o.id) ?? 0) / 5, 1) * ((ctx.s.engaged.get(o.id) ?? 0) > 0 ? 0 : 1),
    eligible_known: m.eligible && o.eligibilityParsedAt ? 1 : 0,
    position: 0, // training learns the position effect; live ranking never uses it
    semantic_sim: Math.max(0, ctx.sem?.get(o.id) ?? 0),
  }
  return FEATURES.map((f) => Number.isFinite(x[f]) ? Math.round(x[f] * 1000) / 1000 : 0)
}

/**
 * Rank `candidates` for one student. Falls back to the classic profile ranking if
 * anything goes wrong, so a recommender bug never empties the dashboard.
 */
export async function recommend<T extends Candidate>(opts: {
  userId: string
  profile: (NonNullable<MatchableProfile> & NonNullable<JobProfile> & { researchInterests?: string[] | null }) | null | undefined
  candidates: T[]
  surface: 'dashboard' | 'home' | 'digest' | 'jobs'
  /** 'job' ranks jobs and internships with the job scorer (role, skills, location, experience). */
  kind?: 'scholarship' | 'job'
  limit: number
  /** Log impressions (off for emails and previews). */
  log?: boolean
  /** History from prefetchSignals(), shared between calls; loaded here when absent. */
  signals?: Promise<Signals>
}): Promise<{ items: Ranked<T>[]; requestId: string; modelVersion: number }> {
  const requestId = randomUUID()
  const { userId, profile, candidates, surface, limit } = opts
  const isJob = opts.kind === 'job'
  const score = (c: T): OpportunityMatch => (isJob ? scoreJob(c, profile) : scoreOpportunity(c, profile))
  try {
    const ids = new Set(candidates.map((c) => c.id))
    const [s, pop, model, sem] = await Promise.all([
      opts.signals ?? loadSignals(userId, ids), popularity(), activeModel(),
      isJob ? Promise.resolve(null) : semanticScores(userId, Array.from(ids)),
    ])

    const byId = new Map<string, Candidate>(candidates.map((c) => [c.id, c]))
    const textOf = (id: string) => byId.get(id) ?? s.extraText.get(id)
    const pv = isJob ? jobProfileVector(profile) : profileVector(profile)
    const bv = blend(Array.from(s.engaged.entries()).flatMap(([id, w]) => {
      const t = textOf(id)
      return t ? [{ v: listingVector(t), w: Math.max(-2, Math.min(w, 6)) }] : []
    }))
    const qv = blend(s.searches.map((q) => ({ v: embed(q.query), w: decay(q.at, 14) })))
    const cfMax = Math.max(0, ...Array.from(s.cf.values()))

    const scored = candidates
      .filter((c) => !s.dismissed.has(c.id) && !s.applied.has(c.id))
      .map((c) => {
        const m = score(c)
        if (m.eligible === false) return null
        const x = featuresFor(c, m, { pv, bv, qv, s, pop, cfMax, sem })
        return { c, m, x, p: predict(model, x) }
      })
      .filter((r): r is NonNullable<typeof r> => r !== null)
      .sort((a, b) => b.p - a.p || b.m.score - a.m.score)

    const top = scored.slice(0, limit)
    // Exploration: one slot shows a lower-ranked listing, so the model hears about more than its own favourites
    let exploreIndex = -1
    const pool = scored.slice(limit, limit + 30)
    if (top.length >= 6 && pool.length) {
      exploreIndex = Math.min(top.length - 1, 6 + Math.floor(Math.random() * 3))
      top.splice(exploreIndex, 1, pool[Math.floor(Math.random() * pool.length)])
    }

    const items = top.map((r, i) => ({ ...r.c, ...r.m, rank: i, explore: i === exploreIndex } as Ranked<T>))
    if (opts.log !== false) void logImpressions({ requestId, userId, surface, modelVersion: model.version, rows: top.map((r, i) => ({ id: r.c.id, p: r.p, x: r.x, explore: i === exploreIndex })) })
    return { items, requestId, modelVersion: model.version }
  } catch (e) {
    console.error('[recommender] falling back to profile ranking', e)
    const items = candidates
      .map((c) => ({ ...c, ...score(c) }))
      .filter((c) => c.eligible !== false)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((c, i) => ({ ...c, rank: i } as Ranked<T>))
    return { items, requestId, modelVersion: -1 }
  }
}

/** What work the person wants, as one vector (roles count most, then skills). */
function jobProfileVector(p: JobProfile): Vec | null {
  if (!p) return null
  const roles = (p.jobRoles ?? []).join(' ')
  const text = [roles, roles, (p.jobSkills ?? []).join(' '), p.courseOfStudy ?? '', (p.targetFields ?? []).join(' ')].join(' ').trim()
  return text ? embed(text) : null
}

/**
 * Log what was shown, at most once per student per surface every 6 hours
 * (refreshing the page shouldn't multiply the training data or fill the database).
 */
async function logImpressions(r: { requestId: string; userId: string; surface: string; modelVersion: number; rows: { id: string; p: number; x: number[]; explore: boolean }[] }) {
  try {
    if (!r.rows.length) return
    const recent = await prisma.recImpression.findFirst({
      where: { userId: r.userId, surface: r.surface, createdAt: { gte: new Date(Date.now() - 6 * 3600e3) } },
      select: { id: true },
    })
    if (recent) return
    await prisma.recImpression.createMany({
      data: r.rows.map((row, position) => ({
        requestId: r.requestId, userId: r.userId, opportunityId: row.id, surface: r.surface, position,
        score: Math.round(row.p * 10000) / 10000, features: row.x, modelVersion: r.modelVersion, explore: row.explore,
      })),
    })
  } catch (e) {
    console.error('[recommender] impression log failed', e)
  }
}
