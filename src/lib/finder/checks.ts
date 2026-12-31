import { awardKey, linkKey } from '@/lib/listing-keys'
import type { PageLink } from '@/lib/social/fetch-page'
import type { Kind, PageFacts } from './read'

/** Rules applied to what AI read. No database and no network here, so every rule can be tested on its own. */

export interface FoundListing {
  kind: Kind
  title: string; hostOrg: string; country: string; fundingType: string; field: string
  fieldTags: string[]; programLevel: string[]
  deadline: string | null // YYYY-MM-DD
  eligibility: string; description: string; requiredDocs: string[]
  applicationLink: string
  salary: string | null
}
export type Evidence = { label: string; quote: string; onPage: boolean }
export type Warning = { text: string; href?: string }
export interface Listed { id: string; title: string; applicationLink: string; deadline: Date | null; category: string }

export type Verdict =
  | { status: 'SKIPPED'; reason: string; recheckDays: number | null }
  | { status: 'PENDING'; data: FoundListing; evidence: Evidence[]; warnings: Warning[] }

const DAY = 864e5
const plain = (s: string) => s.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
/** Whether the page really contains the words AI says it quoted. Punctuation and spacing may differ. */
export const isOnPage = (quote: string, page: string) => { const q = plain(quote); return q.length > 0 && ` ${plain(page)} `.includes(` ${q} `) }

/** A real calendar date in YYYY-MM-DD, or null. "2027-02-31" is not one. */
export function realDate(s: string | null): string | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const d = new Date(`${s}T00:00:00Z`)
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s ? s : null
}
export const longDate = (s: string) => new Date(`${s}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

/** ".ac.uk"-style endings count as one, so two universities are not taken for the same site. */
function siteOf(link: string): string {
  try {
    const p = new URL(link).hostname.replace(/^www\./, '').split('.')
    const long = p.length > 2 && p[p.length - 1].length === 2 && /^(ac|co|com|edu|gov|go|org|net|europa)$/.test(p[p.length - 2])
    return p.slice(long ? -3 : -2).join('.')
  } catch { return '' }
}
const PATHS: Record<string, string> = { JOB: 'jobs', INTERNSHIP: 'internships' }
const listingUrl = (o: Listed) => `/${PATHS[o.category] ?? 'opportunities'}/${o.id}`

const FACTS = [
  /deadline|timeline|key dates|important dates|when to apply|timetable/i,
  /eligib|who can apply|who may apply|criteria|requirements/i,
  /funding|finance|financial|benefits|what (it|we|the \w+) (cover|offer|provide)|allowance|value of/i,
  /how to apply|application process|applying|^apply( now)?$/i,
]
const NOT_FACTS = /login|sign.?in|account|news|stor(y|ies)|event|alumni|donat|privacy|cookie|contact|faq|\.(pdf|docx?|xlsx?|zip)$/i

/** Pages of the same site that hold what a programme's front page leaves out: one each for dates, eligibility and money, at most 3. */
export function factPages(page: { url: string; links: PageLink[] }): string[] {
  const here = linkKey(page.url), site = siteOf(page.url), folder = here.slice(0, here.lastIndexOf('/') + 1)
  // Pages beside or below this one are about this programme; pages further away are about the whole site
  const close = (key: string) => key.startsWith(`${here}/`) || (folder.split('/').length > 3 && key.startsWith(folder))
  const near = page.links.filter((l) => siteOf(l.url) === site && close(linkKey(l.url)) && linkKey(l.url) !== here && !NOT_FACTS.test(l.url.split('?')[0]) && l.text.length < 80)
  const out: string[] = []
  for (const want of FACTS) {
    const score = (l: PageLink) => (want.test(l.text) ? 2 : 0) + (want.test(l.url.replace(/[-_]/g, ' ')) ? 1 : 0)
    const best = near.filter((l) => score(l) > 0 && !out.some((u) => linkKey(u) === linkKey(l.url)))
      .sort((a, b) => score(b) - score(a))[0]
    if (best) out.push(best.url)
    if (out.length === 3) break
  }
  return out
}

export interface Round { title: string; deadline: string | null }
const yearIn = (s: string) => s.match(/20\d\d/)?.[0] ?? null
/**
 * Whether an opportunity we find now is the round staff already decided on, or a later one. Rounds of
 * one programme are at least half a year apart. With no dates to go by, a decision holds for half a year.
 */
export function sameRound(before: Round, now: Round, decidedDaysAgo: number): boolean {
  if (before.deadline && now.deadline) return Math.abs(Date.parse(now.deadline) - Date.parse(before.deadline)) < 150 * DAY
  const a = yearIn(before.title), b = yearIn(now.title)
  if (a && b) return a === b
  return decidedDaysAgo < 180
}

/** The same award: same name, or same link and one name inside the other. */
export function sameListing(title: string, links: string[], open: Listed[]): Listed[] {
  const key = awardKey(title), keys = new Set(links.map(linkKey))
  if (key.length < 4) return []
  return open.filter((o) => {
    const other = awardKey(o.title)
    if (other.length < 4) return false
    return other === key || (keys.has(linkKey(o.applicationLink)) && (other.includes(key) || key.includes(other)))
  })
}

export function judge(f: PageFacts, page: { url: string; text: string; links: PageLink[] }, open: Listed[], today: string): Verdict {
  const skip = (reason: string, recheckDays: number | null): Verdict => ({ status: 'SKIPPED', reason, recheckDays })
  const deadline = realDate(f.deadline)
  if (!f.single) return skip('This page is not about one opportunity', null)
  if (f.africans === 'cannot_apply') return skip('Not open to applicants from Africa', null)
  if (f.applications === 'closed') return skip('Applications are closed', 14)
  if (f.applications === 'not_open_yet') {
    const opens = realDate(f.opens)
    const days = opens ? Math.ceil((Date.parse(opens) - Date.parse(today)) / DAY) : 7
    return skip(opens && opens > today ? `Applications open on ${longDate(opens)}` : 'Applications are not open yet', Math.min(30, Math.max(1, days)))
  }
  if (!deadline && f.applications === 'not_stated' && (f.africans === 'not_stated' || f.fundingType === 'Not stated')) return skip('The website gives too few facts: no dates, and no clear funding or eligibility', 14)
  if (deadline && deadline < today) return skip(`The deadline was ${longDate(deadline)}`, 14)

  const applicationLink = (f.applyLink !== null && page.links[f.applyLink]?.url) || page.url
  const same = sameListing(f.title, [page.url, applicationLink], open)
  const unchanged = same.find((o) => !deadline || o.deadline?.toISOString().slice(0, 10) === deadline)
  if (unchanged) return skip(`Already on Xcel360: ${unchanged.title}`, 30)

  const evidence: Evidence[] = ([
    ['Deadline', f.deadlineQuote], ['Who can apply', f.africansQuote], ['What it pays', f.fundingQuote], ['Fee', f.feeQuote],
  ] as const).flatMap(([label, quote]) => (quote?.trim() ? [{ label, quote: quote.trim().slice(0, 500), onPage: isOnPage(quote, page.text) }] : []))
  const seen = (label: string) => evidence.some((e) => e.label === label && e.onPage)

  const warnings: Warning[] = []
  const warn = (text: string, href?: string) => warnings.push(href ? { text, href } : { text })
  for (const o of same) warn(`Already on Xcel360 with a different deadline (${o.deadline ? longDate(o.deadline.toISOString().slice(0, 10)) : 'none'}). Update that listing instead of adding a second one.`, listingUrl(o))
  if (!deadline) warn('The page does not give a full deadline. Look for it on the official page.')
  else if (!seen('Deadline')) warn('We could not find the deadline’s exact words on the page. Check the date.')
  else if (Date.parse(deadline) - Date.parse(today) < 7 * DAY) warn('Closes in less than a week.')
  if (f.applications === 'not_stated') warn('The page does not say that applications are open.')
  if (f.africans === 'not_stated') warn('The page does not say which countries can apply.')
  else if (!seen('Who can apply')) warn('We could not find the exact words about who can apply. Check that Africans can.')
  if (f.feeQuote?.trim()) warn('Applicants may have to pay a fee. Be sure this is genuine.')
  if (f.fundingType === 'Fully funded' && !seen('What it pays')) warn('We could not confirm that it is fully funded.')
  if (f.fundingType === 'Not stated') warn('The page does not say what is paid for. Choose the funding yourself.')
  if (siteOf(applicationLink) !== siteOf(page.url)) warn(`Applications go to another website: ${siteOf(applicationLink)}.`)
  if (f.note?.trim()) warn(f.note.trim().slice(0, 300))

  return {
    status: 'PENDING', evidence, warnings,
    data: {
      kind: f.kind, title: f.title.trim().slice(0, 300), hostOrg: f.hostOrg.trim().slice(0, 200), country: f.country.trim().slice(0, 100),
      fundingType: f.fundingType, field: f.field, fieldTags: f.fieldTags.slice(0, 6).map((t) => t.slice(0, 60)), programLevel: f.programLevel,
      deadline, eligibility: f.eligibility.trim().slice(0, 9000), description: f.description.trim().slice(0, 9000),
      requiredDocs: f.requiredDocs.slice(0, 20).map((t) => t.slice(0, 150)), applicationLink, salary: f.salary?.slice(0, 100) ?? null,
    },
  }
}
