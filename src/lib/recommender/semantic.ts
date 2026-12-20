import prisma from '@/lib/prisma'

/**
 * Phase 5: meaning-based similarity from a real embedding model.
 *
 * Vectors are built nightly outside the web app (scripts/embeddings, run by the
 * "Recommender embeddings" GitHub workflow) and stored in TextEmbedding. Here we only
 * read them and take dot products (the vectors are unit length), so the site needs no
 * ML runtime. Off unless RECOMMENDER_EMBEDDINGS=on; any failure gives null and the
 * ranking carries on without this signal.
 */

const ON = process.env.RECOMMENDER_EMBEDDINGS === 'on'
const LISTINGS_TTL = 30 * 60_000
const FAILURE_BACKOFF = 10 * 60_000

let listings: { at: number; map: Map<string, number[]> } | null = null
let failedAt = 0

async function listingVectors(): Promise<Map<string, number[]>> {
  if (listings && Date.now() - listings.at < LISTINGS_TTL) return listings.map
  const rows = await prisma.textEmbedding.findMany({ where: { key: { startsWith: 'opp:' } }, select: { key: true, vector: true } })
  const map = new Map(rows.map((r) => [r.key.slice(4), r.vector]))
  listings = { at: Date.now(), map }
  return map
}

function dot(a: number[], b: number[]) {
  const n = Math.min(a.length, b.length)
  let s = 0
  for (let i = 0; i < n; i++) s += a[i] * b[i]
  return s
}

/** listing id -> similarity to the student's profile, or null when unavailable. */
export async function semanticScores(userId: string, ids: string[]): Promise<Map<string, number> | null> {
  if (!ON || Date.now() - failedAt < FAILURE_BACKOFF) return null
  try {
    const [user, vecs] = await Promise.all([
      prisma.textEmbedding.findUnique({ where: { key: `user:${userId}` }, select: { vector: true } }),
      listingVectors(),
    ])
    if (!user?.vector.length) return null
    const out = new Map<string, number>()
    for (const id of ids) {
      const v = vecs.get(id)
      if (v) out.set(id, dot(user.vector, v))
    }
    return out
  } catch (e) {
    failedAt = Date.now()
    console.error('[recommender] embeddings unavailable', e instanceof Error ? e.message : e)
    return null
  }
}
