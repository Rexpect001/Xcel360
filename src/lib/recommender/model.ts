import prisma from '@/lib/prisma'

/**
 * The ranking model: logistic regression over a few signals per (student, listing).
 * score = sigmoid(bias + Σ weight_i × feature_i), read as "chance the student opens,
 * saves or applies". Version 0 is the hand-set prior; the daily job trains new
 * versions from what students actually do and activates one only if it predicts better.
 *
 * Keep features roughly in [0, 1]. Adding a feature: append to the END of this list
 * (older models keep working: missing weights count as 0).
 */
export const FEATURES = [
  'rule_score',      // the classic profile match /100
  'level_match',
  'country_match',
  'field_match',
  'course_match',
  'profile_sim',     // meaning-based similarity: profile text vs listing
  'behavior_sim',    // similarity to listings the student opened, saved or applied to
  'query_sim',       // similarity to the student's recent searches
  'cf_score',        // "students who liked what you liked also liked this"
  'popularity',      // engagement from everyone in the last 30 days
  'freshness',       // newly posted
  'urgency',         // deadline in the useful window (not too late, not months away)
  'fully_funded',
  'featured',
  'seen_no_click',   // shown to this student before without a click (fatigue)
  'eligible_known',  // the rules were checked and the student meets them
  'position',        // where the suggestion was shown (training only; always 0 when ranking, see positionFeature)
  'semantic_sim',    // profile vs listing similarity from the embedding model (0 when embeddings are off)
] as const

/**
 * Students click the top of a list far more than the bottom whatever is there
 * (14% at position 0 vs 1-3% at 10-12 in Dec 2026). Training sees where each
 * suggestion was shown, so the other weights only learn what is left over;
 * live ranking sets this to 0 for every listing, so position never decides order.
 */
export function positionFeature(position: number): number {
  return 1 / Math.log2(Math.max(0, position) + 2)
}

export type FeatureName = (typeof FEATURES)[number]

export interface RankModel {
  version: number
  bias: number
  weights: number[]
}

/** The starting point: close to the old ranking, plus small weights on the new signals. */
export const PRIOR: RankModel = {
  version: 0,
  bias: -2.2,
  weights: [
    3.0,  // rule_score
    0.2, 0.2, 0.2, 0.2,
    1.6,  // profile_sim
    2.0,  // behavior_sim
    1.0,  // query_sim
    1.5,  // cf_score
    0.5,  // popularity
    0.3,  // freshness
    0.4,  // urgency
    0.3,  // fully_funded
    0.2,  // featured
    -1.2, // seen_no_click
    0.4,  // eligible_known
    0,    // position (learned from data; 0 at serving time anyway)
    0,    // semantic_sim: must earn its weight from data (offline check Dec 2026 showed no clear gain yet)
  ],
}

export function sigmoid(z: number) {
  return 1 / (1 + Math.exp(-z))
}

export function predict(m: RankModel, x: number[]): number {
  let z = m.bias
  for (let i = 0; i < x.length; i++) z += (m.weights[i] ?? 0) * x[i]
  return sigmoid(z)
}

let active: { at: number; model: RankModel } | null = null

/** The active model (cached 10 minutes), or the prior when none is trained yet. */
export async function activeModel(): Promise<RankModel> {
  if (active && Date.now() - active.at < 10 * 60_000) return active.model
  let model = PRIOR
  try {
    const row = await prisma.rankerModel.findFirst({ where: { active: true }, orderBy: { version: 'desc' } })
    if (row) model = { version: row.version, bias: row.bias, weights: alignWeights(row.featureNames, row.weights) }
  } catch (e) {
    console.error('[recommender] could not load model, using prior', e)
  }
  active = { at: Date.now(), model }
  return model
}

export function forgetActiveModel() {
  active = null
}

/** Map stored weights onto the current feature order (renamed/removed features drop out). */
function alignWeights(names: string[], weights: number[]): number[] {
  return FEATURES.map((f) => {
    const i = names.indexOf(f)
    return i >= 0 ? weights[i] ?? 0 : PRIOR.weights[FEATURES.indexOf(f)] ?? 0
  })
}
