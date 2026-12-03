import prisma from '@/lib/prisma'
import { FEATURES, PRIOR, activeModel, forgetActiveModel, predict, type RankModel } from './model'

/**
 * Phase 4: the system trains itself.
 *
 * Every suggestion shown was logged with its features (RecImpression). A suggestion
 * counts as a success when the student opened it, clicked Apply, saved it or added
 * it to the tracker within 3 days. Each day:
 *   1. label the last 60 days of suggestions
 *   2. train a new model on the older 80%, starting from the current weights
 *   3. compare new vs current on the newest 20% (AUC: how well each puts successes above misses)
 *   4. activate the new one only when it is at least as good and there is enough data
 * Every run is stored, so an admin can see the history and roll back.
 */

const DAY = 864e5
const WINDOW_MS = 3 * DAY
const MIN_IMPRESSIONS = 400
const MIN_POSITIVES = 40

export interface Sample { x: number[]; y: number; w: number; t: number }

async function loadSamples(days = 60, cap = 60_000): Promise<Sample[]> {
  const since = new Date(Date.now() - days * DAY)
  const imps = await prisma.recImpression.findMany({
    where: { createdAt: { gte: since } },
    orderBy: { createdAt: 'desc' },
    take: cap,
    select: { userId: true, opportunityId: true, features: true, createdAt: true },
  })
  if (!imps.length) return []
  const users = Array.from(new Set(imps.map((i) => i.userId)))

  // Everything that counts as a success, per student + listing
  const hits = new Map<string, { t: number; w: number }[]>()
  const add = (u: string, o: string | null, at: Date, w: number) => {
    if (!o) return
    const k = `${u}|${o}`
    const list = hits.get(k) ?? []
    list.push({ t: at.getTime(), w })
    hits.set(k, list)
  }
  for (let i = 0; i < users.length; i += 500) {
    const chunk = users.slice(i, i + 500)
    const [events, saves, apps] = await Promise.all([
      prisma.userEvent.findMany({
        where: { userId: { in: chunk }, createdAt: { gte: since }, type: { in: ['VIEW', 'APPLY_CLICK', 'SHARE'] } },
        select: { userId: true, opportunityId: true, type: true, createdAt: true },
      }),
      prisma.savedOpportunity.findMany({ where: { userId: { in: chunk }, savedAt: { gte: since } }, select: { userId: true, opportunityId: true, savedAt: true } }),
      prisma.application.findMany({ where: { userId: { in: chunk }, createdAt: { gte: since } }, select: { userId: true, opportunityId: true, createdAt: true } }),
    ])
    for (const e of events) add(e.userId!, e.opportunityId, e.createdAt, e.type === 'VIEW' ? 1 : 2)
    for (const s of saves) add(s.userId, s.opportunityId, s.savedAt, 2)
    for (const a of apps) add(a.userId, a.opportunityId, a.createdAt, 2.5)
  }

  const now = Date.now()
  return imps
    .filter((i) => now - i.createdAt.getTime() > WINDOW_MS || hits.has(`${i.userId}|${i.opportunityId}`)) // too recent to judge a miss
    .map((i) => {
      const t = i.createdAt.getTime()
      const hit = (hits.get(`${i.userId}|${i.opportunityId}`) ?? []).filter((h) => h.t >= t - 60_000 && h.t <= t + WINDOW_MS)
      const best = hit.reduce((m, h) => Math.max(m, h.w), 0)
      const x = FEATURES.map((_, j) => i.features[j] ?? 0)
      return { x, y: best > 0 ? 1 : 0, w: best > 0 ? best : 1, t }
    })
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

  // Time split: learn from the past, test on the most recent fifth
  samples.sort((a, b) => a.t - b.t)
  const cut = Math.floor(samples.length * 0.8)
  const train = samples.slice(0, cut)
  const test = samples.slice(cut)
  const labels = test.map((s) => s.y)

  const candidate = fit(train, base)
  const aucNew = auc(test.map((s) => predict(candidate, s.x)), labels)
  const aucCurrent = auc(test.map((s) => predict(base, s.x)), labels)
  const aucPrior = auc(test.map((s) => predict(PRIOR, s.x)), labels)
  const testPositives = labels.filter((y) => y === 1).length
  const promote = testPositives >= 10 && aucNew >= aucCurrent - 0.002 && aucNew > 0.52

  // Final model: same settings on all the data, so the newest behaviour counts too
  const final = promote ? fit(samples, base, { epochs: 30 }) : candidate
  const metrics = {
    samples: samples.length, positives, trainSize: train.length, testSize: test.length, testPositives,
    aucNew: round(aucNew), aucCurrent: round(aucCurrent), aucPrior: round(aucPrior), basedOn: base.version,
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
