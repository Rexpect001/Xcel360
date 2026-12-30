import { createHash } from 'crypto'
import Anthropic from '@anthropic-ai/sdk'
import type { FinderItem, FinderSource } from '@prisma/client'
import prisma from '@/lib/prisma'
import { awardKey, linkKey } from '@/lib/listing-keys'
import { crawlPage, type CrawlResult } from '@/lib/social/fetch-page'
import { factPages, judge, type Listed } from './checks'
import { pickLinks, readOpportunity, ReadError } from './read'
import { STARTER_SOURCES } from './sources'

/** One run: look at the official pages, open what is new, and queue it for staff. Nothing here publishes. */

const DAY = 864e5
const AT_ONCE = 4
const MAX_READS = 40 // pages read by AI in one run
const MAX_RUNS = 6 // a day, morning run included
const RUN_MS = 12 * 60_000
const STALE_MS = 5 * 60_000 // no sign of life for this long: the server restarted
const CALL_USD = 0.12 // a dear page; keeps calls that run together inside the limit
const SETTING = 'finder'

export const SCHEDULES = ['off', 'daily', 'monday'] as const
export type Schedule = (typeof SCHEDULES)[number]
export interface FinderSettings { schedule: Schedule; dailyUsd: number }
/** Whether the morning run should look on this Lagos date. */
export const isDue = (schedule: Schedule, day: string) => schedule === 'daily' || (schedule === 'monday' && new Date(`${day}T12:00:00Z`).getUTCDay() === 1)
export async function getSettings(): Promise<FinderSettings> {
  const row = await prisma.siteSetting.findUnique({ where: { key: SETTING } })
  try {
    const v = JSON.parse(row?.value ?? '{}')
    return { schedule: SCHEDULES.includes(v.schedule) ? v.schedule : 'monday', dailyUsd: typeof v.dailyUsd === 'number' && v.dailyUsd >= 0 ? v.dailyUsd : 1 }
  } catch { return { schedule: 'off', dailyUsd: 1 } } // unreadable settings must not spend money
}
export async function saveSettings(s: FinderSettings) {
  const value = JSON.stringify(s)
  await prisma.siteSetting.upsert({ where: { key: SETTING }, update: { value }, create: { key: SETTING, value } })
}

export const lagosDay = () => new Date(Date.now() + 36e5).toISOString().slice(0, 10)
/** Share buttons and social pages are never where an opportunity lives. */
const SOCIAL = /^https?:\/\/([\w-]+\.)*(facebook|twitter|x|linkedin|instagram|youtube|youtu|tiktok|whatsapp|wa|t|pinterest|reddit|flickr|threads)\.(com|be|me|net)\//i
const hash = (s: string) => createHash('sha256').update(s).digest('hex')
const inDays = (n: number) => new Date(Date.now() + n * DAY)

export async function ensureSources() {
  if (await prisma.finderSource.count()) return
  await prisma.finderSource.createMany({ data: STARTER_SOURCES, skipDuplicates: true })
}

export const isRunning = (d: { status: string; beatAt: Date } | null) => d?.status === 'RUNNING' && Date.now() - d.beatAt.getTime() < STALE_MS

/** Take the job. Only one caller wins, so two people pressing the button never pay twice. */
async function claim(day: string): Promise<'ok' | 'busy' | 'limit'> {
  // A run that started before midnight may still be going
  const other = await prisma.finderDay.findFirst({ where: { status: 'RUNNING', day: { not: day }, beatAt: { gte: new Date(Date.now() - STALE_MS) } } })
  if (other) return 'busy'
  if ((await prisma.finderDay.createMany({ data: { day }, skipDuplicates: true })).count) return 'ok'
  const now = new Date()
  const taken = await prisma.finderDay.updateMany({
    where: { day, runs: { lt: MAX_RUNS }, OR: [{ status: { not: 'RUNNING' } }, { beatAt: { lt: new Date(Date.now() - STALE_MS) } }] },
    data: { status: 'RUNNING', startedAt: now, beatAt: now, runs: { increment: 1 }, note: null },
  })
  if (taken.count) return 'ok'
  return isRunning(await prisma.finderDay.findUnique({ where: { day } })) ? 'busy' : 'limit'
}

/** Start a run. `done` settles when it has finished; callers that answer a request do not wait for it. */
export async function startFinder(): Promise<{ started: 'ok' | 'busy' | 'limit' | 'no_budget'; done?: Promise<void> }> {
  const day = lagosDay()
  const [{ dailyUsd }, today] = await Promise.all([getSettings(), prisma.finderDay.findUnique({ where: { day } })])
  if ((today?.costUsd ?? 0) + CALL_USD > dailyUsd) return { started: 'no_budget' }
  const started = await claim(day)
  if (started !== 'ok') return { started }
  const done = work(day, dailyUsd).catch(async (e) => {
    console.error('[finder] run failed', e)
    await prisma.finderDay.update({ where: { day }, data: { status: 'FAILED', note: 'Something went wrong. Try again.' } }).catch(() => {})
  })
  return { started, done }
}

/** The morning run. The daily cron calls it every day; the setting decides whether today is a day to look. */
export async function runFinderDaily() {
  if (!isDue((await getSettings()).schedule, lagosDay())) return
  await (await startFinder()).done
}

/** Money, time and failures for one run. */
class Meter {
  note: string | null = null
  private reserved = 0
  private failures = 0
  private reads = 0
  private readonly end = Date.now() + RUN_MS
  constructor(private readonly day: string, private spent: number, private readonly limit: number) {}

  /** Ask before every paid call. */
  take(): boolean {
    if (this.note) return false
    if (Date.now() > this.end) this.note = 'Stopped because time ran out. The rest is read next time.'
    else if (this.reads >= MAX_READS) this.note = 'Read as many pages as one run allows. The rest is read next time.'
    else if (this.spent + this.reserved + CALL_USD > this.limit) this.note = 'Reached today’s spending limit. The rest is read next time.'
    if (this.note) return false
    this.reserved += CALL_USD
    this.reads++
    return true
  }
  async paid(cost: number, ok: boolean) {
    this.reserved -= CALL_USD
    this.spent += cost
    this.failures = ok ? 0 : this.failures + 1
    if (this.failures >= 4) this.note ??= 'The AI service is not answering. Try again later.'
    await prisma.finderDay.update({ where: { day: this.day }, data: { costUsd: { increment: cost }, pages: { increment: cost > 0 ? 1 : 0 }, beatAt: new Date() } })
  }
  /** Run a paid call and count it, whatever happens. null when it failed. */
  async call<T>(what: string, fn: () => Promise<{ cost: number } & T>): Promise<({ cost: number } & T) | null> {
    let cost = 0, ok = false
    try {
      const r = await fn()
      cost = r.cost
      ok = true
      return r
    } catch (e) {
      if (e instanceof ReadError) cost = e.cost
      // Trying the next page cannot help with these
      else if (e instanceof Anthropic.APIError && /credit balance|billing/i.test(e.message)) this.note = 'The AI account has run out of credit. Add credit at platform.claude.com, then try again.'
      else if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError || !process.env.ANTHROPIC_API_KEY) this.note = 'The AI key is missing or no longer works. Check it in the website settings.'
      console.error('[finder]', what, e instanceof Error ? e.message : e)
      return null
    } finally {
      await this.paid(cost, ok)
    }
  }
}

async function pool<T>(list: T[], fn: (x: T) => Promise<void>) {
  const queue = [...list]
  await Promise.all(Array.from({ length: AT_ONCE }, async () => { for (let x = queue.shift(); x !== undefined; x = queue.shift()) await fn(x) }))
}

async function work(day: string, limit: number) {
  await ensureSources()
  const row = await prisma.finderDay.findUniqueOrThrow({ where: { day } })
  const meter = new Meter(day, row.costUsd, limit)
  const beat = setInterval(() => { prisma.finderDay.update({ where: { day }, data: { beatAt: new Date() } }).catch(() => {}) }, 60_000)
  try {
    const sources = await prisma.finderSource.findMany({ where: { active: true }, orderBy: { checkedAt: { sort: 'asc', nulls: 'first' } } })
    await pool(sources, (s) => lookAt(s, meter, day).catch((e) => console.error('[finder] source failed', s.url, e)))

    const [items, open, decided] = await Promise.all([
      prisma.finderItem.findMany({
        where: {
          AND: [
            { OR: [{ sourceId: null }, { source: { active: true } }] },
            { OR: [{ status: 'FOUND', OR: [{ recheckAt: null }, { recheckAt: { lte: new Date() } }] }, { status: { in: ['SKIPPED', 'APPROVED'] }, recheckAt: { lte: new Date() } }] },
          ],
        },
        orderBy: { createdAt: 'asc' }, take: 500,
      }),
      prisma.opportunity.findMany({
        where: { status: 'OPEN', OR: [{ deadline: null }, { deadline: { gte: new Date(`${day}T00:00:00Z`) } }] },
        select: { id: true, title: true, applicationLink: true, deadline: true, category: true },
      }),
      prisma.finderItem.findMany({ where: { status: { in: ['PENDING', 'REJECTED'] } }, select: { id: true, label: true, status: true } }),
    ])
    // Two official pages often lead to the same award
    const queue = new Map(decided.map((d) => [awardKey(d.label), d]))
    let queued = 0
    await pool(takeTurns(items), async (item) => {
      try {
        if (await readItem(item, meter, open, queue, day)) queued++
      } catch (e) { // one odd page must not stop the others, or be paid for again every day
        console.error('[finder] page failed', item.url, e)
        await prisma.finderItem.updateMany({ where: { id: item.id }, data: { recheckAt: inDays(7) } }).catch(() => {})
      }
    })
    await prisma.finderDay.update({ where: { day }, data: { status: 'DONE', queued: { increment: queued }, note: meter.note } })
  } finally {
    clearInterval(beat)
  }
}

/** One item from each source in turn, so a site with 40 links does not use up the day. */
export function takeTurns<T extends { sourceId: string | null }>(items: T[]): T[] {
  const bySource = new Map<string | null, T[]>()
  for (const i of items) bySource.set(i.sourceId, [...(bySource.get(i.sourceId) ?? []), i])
  const lists = Array.from(bySource.values()), out: T[] = []
  for (let n = 0; out.length < items.length; n++) for (const l of lists) if (l[n]) out.push(l[n])
  return out
}

const PROBLEM: Record<Exclude<CrawlResult['state'], 'ok'>, string> = {
  dead: 'The page no longer exists',
  unreadable: 'The page could not be read. It may need a browser or refuse robots.',
  not_allowed: 'The website does not allow robots on this page',
}

/** Look at one official page for new links. Free unless there are links we have not seen. */
async function lookAt(s: FinderSource, meter: Meter, day: string) {
  const finish = (result: string, more: { knownLinks?: string[] } = {}) =>
    prisma.finderSource.update({ where: { id: s.id }, data: { checkedAt: new Date(), result, ...more } }).then(() => {}, () => {}) // it may have been removed meanwhile
  if (s.type === 'PAGE') {
    const made = await prisma.finderItem.createMany({ data: { sourceId: s.id, url: s.url, label: s.name }, skipDuplicates: true })
    return finish(made.count ? 'Added to be read' : 'Being followed')
  }
  const page = await crawlPage(s.url)
  if (page.state !== 'ok') return finish(PROBLEM[page.state])
  const known = new Set(s.knownLinks), here = new Set([linkKey(s.url), linkKey(page.url)])
  const fresh = new Map<string, (typeof page.links)[number]>()
  for (const l of page.links) if (!known.has(hash(l.url).slice(0, 16)) && !here.has(linkKey(l.url)) && !SOCIAL.test(l.url)) fresh.set(l.url, l)
  if (!fresh.size) return finish('Nothing new')
  if (!meter.take()) return // not looked at: its new links must stay new
  const links = Array.from(fresh.values()).slice(0, 400)
  const r = await meter.call(`links of ${s.url}`, () => pickLinks(s.url, page.text, links, day))
  if (!r) return finish('Could not be read this time. It will be tried again.')
  const made = await prisma.finderItem.createMany({
    data: r.picked.map((l) => ({ sourceId: s.id, url: l.url, label: l.text || l.url })), skipDuplicates: true,
  })
  await finish(made.count ? `${made.count} new ${made.count === 1 ? 'page' : 'pages'} to read` : 'Nothing new', {
    knownLinks: [...links.map((l) => hash(l.url).slice(0, 16)), ...s.knownLinks].slice(0, 3000),
  })
}

/** A programme's page together with its pages on dates, eligibility and money. */
export async function gather(url: string): Promise<CrawlResult> {
  const page = await crawlPage(url)
  if (page.state !== 'ok') return page
  const extra = (await Promise.all(factPages(page).map(crawlPage))).flatMap((p) => (p.state === 'ok' && p.text !== page.text ? [p] : []))
  if (!extra.length) return page
  return {
    ...page,
    text: [page.text.slice(0, 24_000), ...extra.map((p) => `[Another page of the same website: ${p.url}] ${p.text.slice(0, 9_000)}`)].join('\n\n'),
    links: [...page.links.slice(0, 180), ...extra.flatMap((p) => p.links.slice(0, 60).filter((l) => !page.links.some((k) => k.url === l.url)))].slice(0, 300),
  }
}

/** Read one opportunity. True when it was queued for staff. */
async function readItem(item: FinderItem, meter: Meter, open: Listed[], queue: Map<string, { id: string; status: string }>, day: string): Promise<boolean> {
  // Staff may act on the item while its page is being read; their decision wins
  const save = async (data: Parameters<typeof prisma.finderItem.updateMany>[0]['data']) =>
    (await prisma.finderItem.updateMany({ where: { id: item.id, status: item.status }, data })).count > 0
  if (meter.note) return false
  const page = await gather(item.url)
  if (page.state !== 'ok') {
    // A listing that is already live keeps its record; we only try again later
    await save(item.status === 'APPROVED' ? { recheckAt: inDays(14) } : { status: 'SKIPPED', reason: PROBLEM[page.state], recheckAt: page.state === 'unreadable' ? inDays(14) : null })
    return false
  }
  const contentHash = hash(page.text)
  if (item.status !== 'FOUND' && item.contentHash === contentHash) { await save({ recheckAt: inDays(7) }); return false }
  if (!meter.take()) return false
  const r = await meter.call(`page ${item.url}`, () => readOpportunity(page.url, page.text, page.links, day))
  if (!r) { if (!meter.note) await save({ recheckAt: inDays(1) }); return false } // one bad page waits a day; a broken service is not the page's fault
  let v = judge(r.out, page, open, day)
  if (v.status === 'PENDING') {
    const twin = queue.get(awardKey(v.data.title))
    if (twin && twin.id !== item.id) v = { status: 'SKIPPED', reason: twin.status === 'REJECTED' ? 'Your team rejected this before' : 'The same opportunity is already waiting for review', recheckDays: null }
    else queue.set(awardKey(v.data.title), { id: item.id, status: 'PENDING' })
  }
  if (v.status === 'SKIPPED') {
    await save(item.status === 'APPROVED'
      ? { contentHash, recheckAt: inDays(v.recheckDays ?? 30) }
      : { status: 'SKIPPED', label: r.out.title.slice(0, 300) || item.label, reason: v.reason, contentHash, recheckAt: v.recheckDays === null ? null : inDays(v.recheckDays) })
    return false
  }
  return save({
    status: 'PENDING', label: v.data.title, reason: null, contentHash, recheckAt: null, reviewedAt: null, reviewedBy: null, opportunityId: null,
    data: { ...v.data }, evidence: v.evidence, warnings: v.warnings,
  })
}
