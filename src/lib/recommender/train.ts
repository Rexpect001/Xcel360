import prisma from '@/lib/prisma'
import { FEATURES, PRIOR, activeModel, forgetActiveModel, positionFeature, predict, type RankModel } from './model'

/**
 * Phase 4: the system trains itself.
 *
 * Every suggestion shown was logged with its features (RecImpression). A suggestion
 * counts as a success when the student acted on that listing within 3 days. Suggestions of a
 * listing the student had already acted on are left out (not acting again isn't a miss). How much
 * a success counts depends on how strong and how clearly linked to the suggestion it was:
 *   - opened from the same list the suggestion was in: 1.5; origin unknown: 0.75;
 *     opened from somewhere else (search, similar...): 0.5
 *   - read for 20s or more: 1.5; Apply click or share: 2; saved: 2; added to tracker: 2.5
 * Each day:
 *   1. label the last 60 days of suggestions
 *   2. train a new model on the older 80% of lists shown, starting from the current weights
 *   3. compare new vs current on the newest 20%, with position switched off as it is live:
 *      AUC (successes above misses) and MRR (how high the first success sits in each list)
 *   4. activate the new one only when it beats the current one in at least 70% of
 *      bootstrap resamples of the test set and its MRR is no worse
 * Every run is stored, so an admin can see the history and roll back.
 */

const DAY = 864e5
const WINDOW_MS = 3 * DAY
const MIN_IMPRESSIONS = 400
const MIN_POSITIVES = 40
const MIN_TEST_POSITIVES = 15 // the win-rate check below does the real noise filtering
const MIN_WIN_RATE = 0.7
const POSITION = FEATURES.indexOf('position')

export interface Sample { x: number[]; y: number; w: number; t: number; req?: string }

/** Event surfaces that count as "opened from this list", per impression surface. */
const SAME_LIST: Record<string, string[]> = {
  dashboard: ['dashboard', 'dashboard-undo'],
  jobs: ['jobs', 'dashboard-jobs', 'dashboard-jobs-undo'],
  home: ['home'],
  digest: ['digest'],
}
/** Views whose origin wasn't recorded (direct visits, older events, links without ?from=). */
const UNKNOWN_ORIGIN = new Set(['', 'detail'])

type Hit = { t: number; w: number; viewFrom?: string }

/** Weight of one hit for a suggestion shown on `surface`. */
export function hitWeight(h: Hit, surface: string): number {
  if (h.viewFrom === undefined) return h.w
  if ((SAME_LIST[surface] ?? [surface]).includes(h.viewFrom)) return 1.5
  if (UNKNOWN_ORIGIN.has(h.viewFrom)) return 0.75
  return 0.5
}

export async function loadSamples(days = 60, cap = 60_000): Promise<Sample[]> {
  const since = new Date(Date.now() - days * DAY)
  const imps = await prisma.recImpression.findMany({
    where: { createdAt: { gte: since } },
    orderBy: { createdAt: 'desc' },
    take: cap,
    select: { requestId: true, userId: true, opportunityId: true, surface: true, position: true, features: true, createdAt: true },
  })
  if (!imps.length) return []
  const users = Array.from(new Set(imps.map((i) => i.userId)))

  // Everything that counts as a success, per student + listing
  const hits = new Map<string, Hit[]>()
  const add = (u: string, o: string | null, h: Hit) => {
    if (!o) return
    const k = `${u}|${o}`
    const list = hits.get(k) ?? []
    list.push(h)
    hits.set(k, list)
  }
  for (let i = 0; i < users.length; i += 500) {
    const chunk = users.slice(i, i + 500)
    const [events, saves, apps] = await Promise.all([
      prisma.userEvent.findMany({
        where: { userId: { in: chunk }, createdAt: { gte: since }, type: { in: ['VIEW', 'DWELL', 'APPLY_CLICK', 'SHARE'] } },
        select: { userId: true, opportunityId: true, type: true, surface: true, dwellMs: true, createdAt: true },
      }),
      prisma.savedOpportunity.findMany({ where: { userId: { in: chunk }, savedAt: { gte: since } }, select: { userId: true, opportunityId: true, savedAt: true } }),
      prisma.application.findMany({ where: { userId: { in: chunk }, createdAt: { gte: since } }, select: { userId: true, opportunityId: true, createdAt: true } }),
    ])
    for (const e of events) {
      const t = e.createdAt.getTime()
      if (e.type === 'VIEW') add(e.userId!, e.opportunityId, { t, w: 0, viewFrom: e.surface ?? '' })
      else if (e.type === 'DWELL') { if ((e.dwellMs ?? 0) >= 20_000) add(e.userId!, e.opportunityId, { t, w: 1.5 }) }
      else add(e.userId!, e.opportunityId, { t, w: 2 })
    }
    for (const s of saves) add(s.userId, s.opportunityId, { t: s.savedAt.getTime(), w: 2 })
    for (const a of apps) add(a.userId, a.opportunityId, { t: a.createdAt.getTime(), w: 2.5 })
  }

  const now = Date.now()
  return imps
    .map((i): Sample | null => {
      const t = i.createdAt.getTime()
      const all = hits.get(`${i.userId}|${i.opportunityId}`) ?? []
      // Already opened, saved or applied to before it was suggested: not opening it again isn't a miss
      if (all.some((h) => h.t < t - 60_000)) return null
      const hit = all.filter((h) => h.t >= t - 60_000 && h.t <= t + WINDOW_MS)
      const best = hit.reduce((m, h) => Math.max(m, hitWeight(h, i.surface)), 0)
      const x = FEATURES.map((f, j) => (j === POSITION ? positionFeature(i.position) : i.features[j] ?? 0))
      return { x, y: best > 0 ? 1 : 0, w: best > 0 ? best : 1, t, req: i.requestId }
    })
    .filter((s): s is Sample => s !== null && (s.y === 1 || now - s.t > WINDOW_MS)) // too recent to judge a miss
}

/** Features as live ranking sees them: position switched off. */
function servingX(x: number[]): number[] {
  if (POSITION < 0) return x
  const out = x.slice()
  out[POSITION] = 0
  return out
}

/**
 * Mean reciprocal rank over the lists in `samples` that had a success:
 * 1 when the model would have put a success first, 0.5 when second, and so on.
 */
export function mrr(samples: Sample[], scores: number[]): number {
  const lists = new Map<string, { s: number; y: number }[]>()
  samples.forEach((smp, i) => {
    const k = smp.req ?? String(smp.t)
    const l = lists.get(k) ?? []
    l.push({ s: scores[i], y: smp.y })
    lists.set(k, l)
  })
  let sum = 0, n = 0
  lists.forEach((l) => {
    if (l.length < 2 || !l.some((r) => r.y === 1)) return
    l.sort((a, b) => b.s - a.s)
    sum += 1 / (l.findIndex((r) => r.y === 1) + 1)
    n++
  })
  return n ? sum / n : 0
}

/**
 * Share of bootstrap resamples of the test set in which model A has the higher AUC.
 * With ~30 successes in a test set, one day's AUC can swing by 0.05 on noise alone;
 * this asks "is A better on most versions of this data", not "was A ahead today".
 */
export function winRate(a: number[], b: number[], labels: number[], rounds = 200, rand: () => number = Math.random): number {
  const n = labels.length
  if (!n) return 0
  const r = n > 5000 ? Math.min(rounds, 60) : rounds
  let wins = 0, played = 0
  for (let k = 0; k < r; k++) {
    const sa: number[] = [], sb: number[] = [], sy: number[] = []
    for (let i = 0; i < n; i++) {
      const j = Math.floor(rand() * n)
      sa.push(a[j]); sb.push(b[j]); sy.push(labels[j])
    }
    if (!sy.includes(1) || !sy.includes(0)) continue
    played++
    const da = auc(sa, sy), db = auc(sb, sy)
    if (da > db) wins++
    else if (da === db) wins += 0.5
  }
  return played ? wins / played : 0
}

/** Split by list shown (never half a list in each part): older 80% to train, newest 20% to test. */
export function splitByList(samples: Sample[], testShare = 0.2): { train: Sample[]; test: Sample[] } {
  const first = new Map<string, number>()
  for (const s of samples) {
    const k = s.req ?? String(s.t)
    first.set(k, Math.min(first.get(k) ?? Infinity, s.t))
  }
  const order = Array.from(first.entries()).sort((a, b) => a[1] - b[1]).map(([k]) => k)
  const testKeys = new Set(order.slice(Math.floor(order.length * (1 - testShare))))
  const train: Sample[] = [], test: Sample[] = []
  for (const s of samples) (testKeys.has(s.req ?? String(s.t)) ? test : train).push(s)
  return { train, test }
}

/** Area under the ROC curve: chance a random success is scored above a random miss (0.5 = guessing). */
export function auc(scores: number[], labels: number[]): number {
  const idx = scores.map((s, i) => [s, labels[i]] as const).sort((a, b) => a[0] - b[0])
  let pos = 0, neg = 0, rankSum = 0
  for (let i = 0; i < idx.length;) {
    let j = i
    while (j < idx.length && idx[j][0] === idx[i][0]) j++
    const avgRank = (i + j + 1) / 2
    for (let k = i; k < j; k++) if (idx[k][1] === 1) { pos++; rankSum += avgRank } else neg++
    i = j
  }
  if (!pos || !neg) return 0.5
  return (rankSum - (pos * (pos + 1)) / 2) / (pos * neg)
}

/** Weighted logistic regression, mini-batch gradient descent with L2, warm-started. */
export function fit(samples: Sample[], start: RankModel, { epochs = 40, lr = 0.1, l2 = 0.002 } = {}): RankModel {
  const d = FEATURES.length
  const w = Array.from({ length: d }, (_, i) => start.weights[i] ?? 0)
  let b = start.bias
  // Balance classes so a rare success still moves the weights
  const posW = samples.filter((s) => s.y === 1).reduce((a, s) => a + s.w, 0)
  const negW = samples.filter((s) => s.y === 0).reduce((a, s) => a + s.w, 0)
  const balance = posW > 0 ? Math.min(negW / posW, 20) : 1
  const order = samples.map((_, i) => i)
  const batch = 64
  for (let ep = 0; ep < epochs; ep++) {
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] }
    const rate = lr / (1 + ep * 0.1)
    for (let s = 0; s < order.length; s += batch) {
      const gw = new Array(d).fill(0)
      let gb = 0, n = 0
      for (let k = s; k < Math.min(s + batch, order.length); k++) {
        const smp = samples[order[k]]
        let z = b
        for (let j = 0; j < d; j++) z += w[j] * smp.x[j]
        const p = 1 / (1 + Math.exp(-z))
        const weight = smp.w * (smp.y === 1 ? balance : 1)
        const err = (p - smp.y) * weight
        for (let j = 0; j < d; j++) gw[j] += err * smp.x[j]
        gb += err
        n += weight
      }
      if (!n) continue
      for (let j = 0; j < d; j++) w[j] -= rate * (gw[j] / n + l2 * w[j])
      b -= rate * (gb / n)
    }
  }
  return { version: start.version, bias: clamp(b), weights: w.map(clamp) }
}

const clamp = (v: number) => Math.max(-12, Math.min(12, Number.isFinite(v) ? v : 0))
const round = (v: number) => Math.round(v * 10000) / 10000

export async function trainRanker() {
  const samples = await loadSamples()
  const positives = samples.filter((s) => s.y === 1).length
  const base = await activeModel()
  const nextVersion = ((await prisma.rankerModel.aggregate({ _max: { version: true } }))._max.version ?? 0) + 1

  if (samples.length < MIN_IMPRESSIONS || positives < MIN_POSITIVES) {
    return { trained: false, reason: `Waiting for data: ${samples.length}/${MIN_IMPRESSIONS} suggestions shown, ${positives}/${MIN_POSITIVES} acted on`, activeVersion: base.version }
  }

  // Time split by list: learn from the past, test on the most recent fifth
  const { train, test } = splitByList(samples)
  const labels = test.map((s) => s.y)
  const score = (m: RankModel) => test.map((s) => predict(m, servingX(s.x)))

  const candidate = fit(train, base)
  const [sNew, sCurrent, sPrior] = [score(candidate), score(base), score(PRIOR)]
  const aucNew = auc(sNew, labels)
  const aucCurrent = auc(sCurrent, labels)
  const aucPrior = auc(sPrior, labels)
  const mrrNew = mrr(test, sNew)
  const mrrCurrent = mrr(test, sCurrent)
  const wins = winRate(sNew, sCurrent, labels)
  const testPositives = labels.filter((y) => y === 1).length
  const promote = testPositives >= MIN_TEST_POSITIVES && aucNew > 0.52 && wins >= MIN_WIN_RATE && mrrNew >= mrrCurrent - 0.005

  // Final model: same settings on all the data, so the newest behaviour counts too
  const final = promote ? fit(samples, base, { epochs: 30 }) : candidate
  const metrics = {
    samples: samples.length, positives, trainSize: train.length, testSize: test.length, testPositives,
    aucNew: round(aucNew), aucCurrent: round(aucCurrent), aucPrior: round(aucPrior),
    mrrNew: round(mrrNew), mrrCurrent: round(mrrCurrent), winRate: round(wins), basedOn: base.version,
    clickRate: round(positives / samples.length),
  }

  await prisma.$transaction(async (tx) => {
    if (promote) await tx.rankerModel.updateMany({ where: { active: true }, data: { active: false } })
    await tx.rankerModel.create({
      data: { version: nextVersion, weights: final.weights.map(round), bias: round(final.bias), featureNames: [...FEATURES], metrics, active: promote },
    })
  })
  if (promote) forgetActiveModel()

  // Keep the last 60 versions
  const old = await prisma.rankerModel.findMany({ where: { active: false }, orderBy: { version: 'desc' }, skip: 60, select: { id: true } })
  if (old.length) await prisma.rankerModel.deleteMany({ where: { id: { in: old.map((o) => o.id) } } })

  return { trained: true, promoted: promote, version: nextVersion, ...metrics }
}

/** Switch the live model to a stored version (0 = the hand-set prior). */
export async function activateVersion(version: number) {
  await prisma.$transaction(async (tx) => {
    await tx.rankerModel.updateMany({ where: { active: true }, data: { active: false } })
    if (version > 0) await tx.rankerModel.update({ where: { version }, data: { active: true } })
  })
  forgetActiveModel()
}
