/* Shared by the nightly job and the offline evaluation. Plain JS, no Prisma: this folder has its own install. */
import { createHash } from 'node:crypto'
import pg from 'pg'

export const MODEL_ID = 'Xenova/all-MiniLM-L6-v2' // 384 dimensions, ~23 MB quantised, English

let extractor = null
export async function loadModel() {
  if (extractor) return extractor
  const { pipeline, env } = await import('@huggingface/transformers')
  env.cacheDir = new URL('./.cache/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
  extractor = await pipeline('feature-extraction', MODEL_ID, { dtype: 'q8' })
  return extractor
}

/** Unit-length vectors for a batch of texts. */
export async function embedTexts(texts, batch = 32) {
  const ex = await loadModel()
  const out = []
  for (let i = 0; i < texts.length; i += batch) {
    const t = await ex(texts.slice(i, i + batch), { pooling: 'mean', normalize: true })
    const [n, d] = t.dims
    for (let k = 0; k < n; k++) out.push(Array.from(t.data.slice(k * d, (k + 1) * d), (v) => Math.round(v * 1e5) / 1e5))
  }
  return out
}

export const cosine = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s }
export const hashText = (s) => createHash('sha1').update(MODEL_ID + '\n' + s).digest('hex').slice(0, 16)

/** What a listing is about. Keep in step with the hashed version in src/lib/recommender/embed.ts. */
export function listingText(o) {
  return [
    o.title,
    o.field && o.field !== 'STEM' && o.field !== 'Non-STEM' ? o.field : '',
    (o.fieldTags ?? []).join(', '),
    (o.programLevel ?? []).join(', '),
    (o.eligibility ?? '').slice(0, 700),
  ].filter(Boolean).join('. ')
}

/** What the student wants to study. Empty when the profile says nothing about it. */
export function profileText(p) {
  const parts = [
    p.courseOfStudy, p.department,
    (p.targetFields ?? []).join(', '),
    (p.researchInterests ?? []).join(', '),
  ].filter((x) => x && String(x).trim())
  if (!parts.length) return ''
  return [p.level ? `${p.level} student` : '', ...parts].filter(Boolean).join('. ')
}

export function db() {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is not set')
  const u = new URL(url)
  u.searchParams.delete('pgbouncer'); u.searchParams.delete('connection_limit'); u.searchParams.delete('schema')
  return new pg.Pool({ connectionString: u.toString(), max: 2, ssl: { rejectUnauthorized: false } })
}
