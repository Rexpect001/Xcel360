import { applyHref } from '@/lib/apply-link'
import { NOT_STATED } from '@/lib/opportunity-display'

/**
 * Turns the rows of a staff spreadsheet into listings. Whatever the sheet leaves out stays
 * "Not stated" or empty: a guess here is published as a fact.
 */

export interface SheetRow { [column: string]: unknown }
export interface ImportNote { text: string; titles: string[] }
export interface ImportResult { parsed: Record<string, unknown>[]; skipped: number; columns: string[]; notes: ImportNote[] }

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const DMY = /^(\d{1,2})[/\-. ](\d{1,2})[/\-. ](\d{4}|\d{2})(?:[ ,T].*)?$/
const NO_DATE = /^(n\/?a|none|no deadline|not (stated|specified|available)|rolling.*|open.*|ongoing.*|always.*|varies|various|tb[acd]|unknown|-+)$/i

/** Midnight UTC of a real calendar day, or null: 31 February is not one. */
function day(y: number, m: number, d: number): string | null {
  const t = new Date(Date.UTC(y, m - 1, d))
  return y >= 2000 && y < 2100 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString() : null
}

/**
 * A deadline as staff type it. `monthFirst` settles 05/06/2027. Everything is read in UTC, so the
 * day never moves with the time zone of the person importing. `bad` when there was a date we could not read.
 */
export function readDate(value: unknown, monthFirst = false, now = new Date()): { date: string | null; bad: boolean } {
  const found = (date: string | null) => ({ date, bad: !date })
  if (value === null || value === undefined) return { date: null, bad: false }
  if (value instanceof Date) return found(isNaN(value.getTime()) ? null : day(value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate()))
  const s = String(value).trim()
  if (!s || NO_DATE.test(s)) return { date: null, bad: false }
  // Excel counts days from 30 December 1899
  if (/^\d{5}(\.\d+)?$/.test(s)) { const t = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 864e5); return found(day(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate())) }
  const iso = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/)
  if (iso) return found(day(+iso[1], +iso[2], +iso[3]))
  const n = s.match(DMY)
  if (n) {
    const y = n[3].length === 2 ? 2000 + Number(n[3]) : Number(n[3]), a = +n[1], b = +n[2]
    return found(monthFirst ? day(y, a, b) ?? day(y, b, a) : day(y, b, a) ?? day(y, a, b))
  }
  // "31st December 2026", "Thursday, Dec 31, 2026". Without a year: the next time that day comes round.
  const m = MONTHS.findIndex((x) => new RegExp(`\\b${x}[a-z]*\\b`, 'i').test(s)) + 1
  const d = s.match(/\b(\d{1,2})(?:st|nd|rd|th)?\b(?!:)/i), y = s.match(/\b(20\d{2})\b/)
  if (!m || !d) return found(null)
  if (y) return found(day(+y[1], m, +d[1]))
  const thisYear = day(now.getUTCFullYear(), m, +d[1])
  return found(thisYear && Date.parse(thisYear) >= now.getTime() - 864e5 ? thisYear : day(now.getUTCFullYear() + 1, m, +d[1]))
}

/** Whether a sheet writes the month first. Known when one of its dates only works that way and none only works the other way. */
export function writesMonthFirst(values: unknown[]): boolean {
  let first = false, second = false
  for (const v of values) {
    const n = String(v ?? '').trim().match(DMY)
    if (n && +n[2] > 12) first = true
    if (n && +n[1] > 12) second = true
  }
  return first && !second
}

/** The funding in our words. Only "fully funded" or "full scholarship" counts as fully funded. */
export function readFunding(raw: string): string {
  const s = raw.trim().toLowerCase()
  if (!s || /^(not (stated|specified|available)|n\/?a|none|unknown|tb[acd]|-+|\?+)$/.test(s)) return NOT_STATED
  if (/\b(not|non)\b|\bno\b/.test(s)) return 'Other'
  if (/partial|partly/.test(s)) return 'Partial'
  if (/\bfull(y)?([ -]*(fund|scholar|sponsor|award|ride|bursar))|^full(y)?$/.test(s)) return 'Fully funded'
  if (/self/.test(s)) return 'Self-funded'
  const tuition = /tuition|fees?\b/.test(s), living = /stipend|living|allowance/.test(s)
  if (tuition && !living) return 'Tuition only'
  if (living && !tuition) return 'Stipend only'
  return 'Other'
}

const FIELDS = ['STEM', 'Non-STEM', 'Arts & Humanities', 'Humanities', 'Arts', 'Social Sciences', 'Business', 'Law', 'Medicine', 'Education', 'Engineering', 'Agriculture', 'General']
/** One of our fields when the words match, otherwise the sheet's own words. */
function readField(raw: string): string {
  const s = raw.trim(), l = s.toLowerCase()
  if (!s) return 'General'
  if (/^(any|all)\b/.test(l)) return 'General'
  return FIELDS.find((f) => f.toLowerCase() === l) ?? FIELDS.find((f) => new RegExp(`(^|[^a-z-])${f.toLowerCase()}`).test(l)) ?? s.slice(0, 100)
}

const list = (s: string) => s.split(/[,;|]/).map((x) => x.trim()).filter(Boolean)
const yes = (s: string) => ['yes', 'true', '1'].includes(s.toLowerCase())

/** The first filled column whose name is, or contains, one of the words. */
function column(row: SheetRow, ...names: string[]): string {
  const keys = Object.keys(row), text = (k: string | undefined) => (k ? String(row[k] ?? '').trim() : '')
  for (const n of names) { const v = text(keys.find((k) => k.toLowerCase().trim() === n)); if (v) return v }
  for (const n of names) {
    const v = text(keys.find((k) => { const l = k.toLowerCase().trim(); return l.length > 2 && (l.includes(n) || n.includes(l)) }))
    if (v) return v
  }
  return ''
}

/** Notes for the person importing, so nothing is dropped or left open without them knowing. */
class Notes {
  private map = new Map<string, string[]>()
  add(text: string, title: string) { this.map.set(text, [...(this.map.get(text) ?? []), title]) }
  all(): ImportNote[] { return Array.from(this.map, ([text, titles]) => ({ text, titles })) }
}

const DEADLINE = /deadline|due.?date|\bdue\b|clos(es|ing|e)|end.?date|expir|apply.?by/i

/** Reads the deadlines of a sheet. `raw` holds the same rows with dates as Excel numbers, which cannot be misread. */
function deadlines(rows: SheetRow[], raw: SheetRow[]) {
  const key = Object.keys(rows[0] ?? {}).find((k) => DEADLINE.test(k))
  const values = rows.map((r, i) => (key ? raw[i]?.[key] ?? r[key] : null))
  const monthFirst = writesMonthFirst(values)
  return (i: number, title: string, notes: Notes) => {
    const { date, bad } = readDate(values[i], monthFirst)
    if (bad) notes.add('Deadline could not be read. These are saved without one, so add it by hand', `${title} (“${String(values[i])}”)`)
    else if (!date) notes.add('No deadline. These stay open until someone closes them', title)
    return date
  }
}

const APPLY = ['application link', 'apply link', 'link', 'url', 'apply url', 'apply', 'application url', 'application', 'website', 'web', 'portal']
const TITLES = ['title', 'name', 'scholarship', 'program', 'opportunity', 'award', 'grant']

/** The first of the link columns that holds something people can open. "Application deadline" is not one. */
function linkOf(row: SheetRow): string {
  for (const n of APPLY) {
    for (const k of Object.keys(row)) {
      const l = k.toLowerCase().trim(), v = String(row[k] ?? '').trim()
      if (l.length > 2 && (l.includes(n) || n.includes(l)) && applyHref(v)) return v
    }
  }
  return ''
}

export function scholarshipRows(rows: SheetRow[], raw: SheetRow[] = rows): ImportResult {
  const columns = Object.keys(rows[0] ?? {}), notes = new Notes(), deadlineOf = deadlines(rows, raw)
  const titleCol = columns.find((k) => { const l = k.toLowerCase().trim(); return TITLES.some((w) => l.includes(w) || w.includes(l)) }) ?? columns[0]
  const parsed: Record<string, unknown>[] = []
  let skipped = 0
  rows.forEach((row, i) => {
    const title = titleCol ? String(row[titleCol] ?? '').trim() : ''
    if (!title) { skipped++; return }
    const hostOrg = column(row, 'host organization', 'host org', 'organization', 'organisation', 'host', 'funder', 'sponsor', 'institution', 'university', 'awarding body', 'provider')
    const country = column(row, 'country', 'location', 'destination', 'study country', 'host country', 'nation')
    const funding = column(row, 'funding type', 'funding', 'scholarship type', 'award type', 'grant type')
    const fundingType = readFunding(funding)
    const applicationLink = linkOf(row)
    if (fundingType === NOT_STATED) notes.add('Funding is not in the sheet. Saved as “Not stated”', title)
    else if (fundingType === 'Other') notes.add('Funding was not clear. Saved as “Other”', `${title} (“${funding}”)`)
    if (!hostOrg) notes.add('No host organisation', title)
    if (!country) notes.add('No country. Saved as “Not stated”', title)
    if (!applicationLink) notes.add('No application link we can use, so there is no Apply button', title)
    parsed.push({
      title, hostOrg: hostOrg || 'Unknown', country: country || NOT_STATED, fundingType,
      field: readField(column(row, 'field', 'subject', 'discipline', 'area', 'study field', 'field of study', 'course')),
      deadline: deadlineOf(i, title, notes),
      eligibility: column(row, 'eligibility', 'requirements', 'criteria', 'who can apply', 'eligible', 'requirement'),
      applicationLink,
      description: column(row, 'description', 'about', 'details', 'summary', 'overview', 'information'),
      programLevel: list(column(row, 'program level', 'level', 'study level', 'academic level', 'degree', 'degree level')),
      fieldTags: [],
      requiredDocs: list(column(row, 'required docs', 'required documents', 'documents', 'docs', 'materials')),
      status: /clos/i.test(column(row, 'status', 'availability')) ? 'CLOSED' : 'OPEN',
      featured: yes(column(row, 'featured', 'highlight', 'featured?')),
    })
  })
  return { parsed, skipped, columns, notes: notes.all() }
}

export function jobRows(rows: SheetRow[], raw: SheetRow[] = rows): ImportResult {
  const columns = Object.keys(rows[0] ?? {}), notes = new Notes(), deadlineOf = deadlines(rows, raw)
  const parsed: Record<string, unknown>[] = []
  let skipped = 0
  rows.forEach((row, i) => {
    const title = column(row, 'title', 'job title', 'position', 'role', 'name')
    if (!title) { skipped++; return }
    const company = column(row, 'company', 'organisation', 'organization', 'employer', 'host')
    const country = column(row, 'country', 'location', 'nation')
    const salary = column(row, 'salary', 'pay', 'compensation', 'stipend', 'remuneration')
    // A plain "Type" column often says JOB or INTERNSHIP, which is not a job type
    const jobType = column(row, 'job type', 'employment type', 'contract type').replace(/^(jobs?|internships?)$/i, '')
    const applicationLink = linkOf(row)
    if (!company) notes.add('No company', title)
    if (!country) notes.add('No country. Saved as “Not stated”', title)
    if (!jobType) notes.add('No job type (full-time, part-time). Left empty', title)
    if (!applicationLink) notes.add('No application link we can use, so there is no Apply button', title)
    parsed.push({
      title, category: /intern/i.test(column(row, 'category', 'type', 'kind')) ? 'INTERNSHIP' : 'JOB',
      company: company || null, hostOrg: company || 'Unknown', country: country || NOT_STATED,
      field: readField(column(row, 'field', 'subject', 'discipline', 'area')),
      jobType: jobType || null,
      experienceLevel: column(row, 'experience level', 'experience', 'level', 'seniority') || null,
      salary: salary || null,
      remote: yes(column(row, 'remote', 'work from home', 'wfh')) || /^remote$/i.test(column(row, 'remote')),
      skills: list(column(row, 'skills', 'required skills', 'tech stack', 'technologies')),
      eligibility: column(row, 'requirements', 'eligibility', 'qualifications', 'criteria'),
      description: column(row, 'description', 'about', 'details', 'summary') || null,
      applicationLink,
      deadline: deadlineOf(i, title, notes),
      programLevel: [], fieldTags: [], requiredDocs: [],
      fundingType: /unpaid|volunt/i.test(salary) ? 'Unpaid' : salary && !/^(not |n\/?a|tb)/i.test(salary) ? 'Paid' : NOT_STATED,
      status: 'OPEN', featured: yes(column(row, 'featured', 'highlight')),
    })
  })
  return { parsed, skipped, columns, notes: notes.all() }
}

/** Rows of the first sheet, as shown on screen (`rows`) and as stored (`raw`). Text dates in a CSV file are left as typed. */
export async function readSheet(buf: ArrayBuffer): Promise<{ rows: SheetRow[]; raw: SheetRow[] }> {
  const XLSX = await import('xlsx')
  const wb = XLSX.read(buf, { type: 'array', raw: true })
  const ws = wb.Sheets[wb.SheetNames[0]]
  return {
    rows: XLSX.utils.sheet_to_json<SheetRow>(ws, { defval: '', raw: false }),
    raw: XLSX.utils.sheet_to_json<SheetRow>(ws, { defval: '', raw: true }),
  }
}
