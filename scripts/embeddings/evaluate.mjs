/*
 * Read-only check: on suggestions already shown, does embedding similarity separate
 * the ones students acted on from the ones they ignored better than the current signals?
 * Run: node --env-file=../../.env.local evaluate.mjs
 */
import { cosine, db, embedTexts, listingText, profileText } from './shared.mjs'

const pool = db()
const DAY = 864e5
function auc(scores, labels) {
  const idx = scores.map((s, i) => [s, labels[i]]).sort((a, b) => a[0] - b[0])
  let pos = 0, neg = 0, rs = 0
  for (let i = 0; i < idx.length;) { let j = i; while (j < idx.length && idx[j][0] === idx[i][0]) j++; const r = (i + j + 1) / 2; for (let k = i; k < j; k++) idx[k][1] ? (pos++, rs += r) : neg++; i = j }
  return pos && neg ? (rs - pos * (pos + 1) / 2) / (pos * neg) : 0.5
}
const since = new Date(Date.now() - 60 * DAY)
const { rows: imps } = await pool.query(`select "userId","opportunityId","features","createdAt","position" from "RecImpression" where "createdAt" >= $1`, [since])
const users = [...new Set(imps.map((i) => i.userId))], opps = [...new Set(imps.map((i) => i.opportunityId))]
const [{ rows: ev }, { rows: sv }, { rows: ap }, { rows: profs }, { rows: listings }] = await Promise.all([
  pool.query(`select "userId","opportunityId","createdAt" from "UserEvent" where "createdAt" >= $1 and type in ('VIEW','APPLY_CLICK','SHARE') and "userId" = any($2)`, [since, users]),
  pool.query(`select "userId","opportunityId","savedAt" as "createdAt" from "SavedOpportunity" where "userId" = any($1)`, [users]),
  pool.query(`select "userId","opportunityId","createdAt" from "Application" where "userId" = any($1)`, [users]),
  pool.query(`select "userId","level","courseOfStudy","department","targetFields","researchInterests" from "Profile" where "userId" = any($1)`, [users]),
  pool.query(`select id,title,field,"fieldTags","programLevel",eligibility from "Opportunity" where id = any($1)`, [opps]),
])
const hits = new Map()
for (const e of [...ev, ...sv, ...ap]) { const k = e.userId + '|' + e.opportunityId; (hits.get(k) ?? hits.set(k, []).get(k)).push(new Date(e.createdAt).getTime()) }
const t0 = Date.now()
const pText = profs.map((p) => [p.userId, profileText(p)]).filter(([, t]) => t)
const pVec = new Map((await embedTexts(pText.map(([, t]) => t))).map((v, i) => [pText[i][0], v]))
const lVec = new Map((await embedTexts(listings.map(listingText))).map((v, i) => [listings[i].id, v]))
console.log(`embedded ${pVec.size} profiles + ${lVec.size} listings in ${((Date.now() - t0) / 1000).toFixed(1)}s`)
const rows = imps.map((i) => {
  const t = new Date(i.createdAt).getTime()
  const y = (hits.get(i.userId + '|' + i.opportunityId) ?? []).some((h) => h >= t - 60000 && h <= t + 3 * DAY) ? 1 : 0
  const pv = pVec.get(i.userId), lv = lVec.get(i.opportunityId)
  const before = (hits.get(i.userId + '|' + i.opportunityId) ?? []).some((h) => h < t - 60000)
  return { before, y, sem: pv && lv ? cosine(pv, lv) : null, prof: i.features[5] ?? 0, rule: i.features[0] ?? 0, pos: i.position, old: t < Date.now() - 3 * DAY }
}).filter((r) => r.y || r.old)
const withText = rows.filter((r) => r.sem !== null)
const L = (rs) => rs.map((r) => r.y)
console.log(`suggestions judged: ${rows.length} (${L(rows).filter(Boolean).length} acted on); with profile text: ${withText.length} (${L(withText).filter(Boolean).length} acted on)`)
console.log('AUC on suggestions where the profile has text (0.5 = guessing):')
console.log('  embedding similarity  ', auc(withText.map((r) => r.sem), L(withText)).toFixed(3))
console.log('  current word matching ', auc(withText.map((r) => r.prof), L(withText)).toFixed(3))
console.log('  rule score            ', auc(withText.map((r) => r.rule), L(withText)).toFixed(3))
console.log('  position (top = high) ', auc(withText.map((r) => -r.pos), L(withText)).toFixed(3))
// Within the same list position, does similarity still help? (removes position bias from the comparison)
const byPos = (key) => { let num = 0, den = 0; for (let p = 0; p < 13; p++) { const g = withText.filter((r) => Math.min(r.pos, 12) === p); const n = L(g).filter(Boolean).length; if (n && n < g.length) { num += auc(g.map((r) => r[key]), L(g)) * n; den += n } } return den ? num / den : 0.5 }
console.log('Same, compared only within each list position:')
console.log('  embedding similarity  ', byPos('sem').toFixed(3))
console.log('  current word matching ', byPos('prof').toFixed(3))
console.log('  rule score            ', byPos('rule').toFixed(3))
const fresh = withText.filter((r) => !r.before)
console.log(`Excluding listings the student had already opened before it was suggested: ${fresh.length} left (${L(fresh).filter(Boolean).length} acted on); ${withText.length - fresh.length} were repeats`)
console.log('  embedding similarity  ', auc(fresh.map((r) => r.sem), L(fresh)).toFixed(3))
console.log('  current word matching ', auc(fresh.map((r) => r.prof), L(fresh)).toFixed(3))
console.log('  rule score            ', auc(fresh.map((r) => r.rule), L(fresh)).toFixed(3))
const allFresh = rows.filter((r) => !r.before)
console.log(`All suggestions, repeats excluded: ${allFresh.length} (${L(allFresh).filter(Boolean).length} acted on); rule score AUC`, auc(allFresh.map((r) => r.rule), L(allFresh)).toFixed(3), 'vs with repeats', auc(rows.map((r) => r.rule), L(rows)).toFixed(3))
await pool.end()
