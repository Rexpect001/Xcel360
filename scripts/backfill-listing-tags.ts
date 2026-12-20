/*
 * One-off: add AI subject tags and study levels to every open listing that lacks them,
 * instead of waiting for the daily job (about 60 a night). Writes to the database in
 * DATABASE_URL and uses the Anthropic API (RECOMMENDER_AI_MODEL; Haiku is far cheaper).
 *
 * Run: npx tsx --env-file=.env.local scripts/backfill-listing-tags.ts
 */
import { tagListingsBatch } from '../src/lib/recommender/tags'

async function main() {
  let round = 0
  for (;;) {
    round++
    const r = await tagListingsBatch({ limit: 40, budgetMs: 120_000, concurrency: 4 })
    console.log(`round ${round}:`, r)
    if ('skipped' in r && r.skipped) break
    if (!r.remaining || (r.tagged === 0 && r.nothingFound === 0)) break
  }
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1) })
