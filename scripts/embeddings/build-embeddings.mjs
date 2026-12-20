/*
 * Nightly: embed open listings and student profiles for the recommender, and store the
 * vectors in "TextEmbedding". Only changed texts are re-embedded. Vectors for closed
 * listings and deleted users are cleared out at the end.
 *
 * Needs: DATABASE_URL, and the TextEmbedding table (npx prisma db push from the repo root).
 * Run:   cd scripts/embeddings && npm ci && node --env-file=../../.env.local build-embeddings.mjs
 */
import { MODEL_ID, db, embedTexts, hashText, listingText, profileText } from './shared.mjs'

const pool = db()
const started = Date.now()

const [{ rows: opps }, { rows: profiles }, { rows: existing }] = await Promise.all([
  pool.query(`select id, title, field, "fieldTags", "programLevel", eligibility from "Opportunity" where status = 'OPEN' and category <> 'JOB'`),
  pool.query(`select "userId", level, "courseOfStudy", department, "targetFields", "researchInterests" from "Profile"`),
  pool.query(`select key, "textHash" from "TextEmbedding"`),
])
const known = new Map(existing.map((r) => [r.key, r.textHash]))

const wanted = [
  ...opps.map((o) => ({ key: `opp:${o.id}`, text: listingText(o) })),
  ...profiles.map((p) => ({ key: `user:${p.userId}`, text: profileText(p) })),
].filter((r) => r.text)
const todo = wanted
  .map((r) => ({ ...r, hash: hashText(r.text) }))
  .filter((r) => known.get(r.key) !== r.hash)

console.log(`${wanted.length} texts, ${todo.length} new or changed`)
const BATCH = 64
for (let i = 0; i < todo.length; i += BATCH) {
  const chunk = todo.slice(i, i + BATCH)
  const vecs = await embedTexts(chunk.map((r) => r.text))
  const values = []
  const params = []
  chunk.forEach((r, k) => {
    const b = k * 4
    values.push(`($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}::double precision[], now())`)
    params.push(r.key, MODEL_ID, r.hash, vecs[k])
  })
  await pool.query(
    `insert into "TextEmbedding" (key, model, "textHash", vector, "updatedAt") values ${values.join(',')}
     on conflict (key) do update set model = excluded.model, "textHash" = excluded."textHash", vector = excluded.vector, "updatedAt" = now()`,
    params,
  )
  console.log(`  stored ${Math.min(i + BATCH, todo.length)}/${todo.length}`)
}

// Clear vectors for closed listings, deleted users and profiles that no longer say what they study
const keep = new Set(wanted.map((r) => r.key))
const stale = existing.map((r) => r.key).filter((k) => !keep.has(k))
if (stale.length) await pool.query(`DELETE FROM "TextEmbedding" WHERE key = ANY($1)`, [stale])
console.log(`cleared ${stale.length} stale; done in ${((Date.now() - started) / 1000).toFixed(1)}s`)
await pool.end()
