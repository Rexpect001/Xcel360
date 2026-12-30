import prisma from '@/lib/prisma'
import { levelKeys } from '@/lib/matching'
import { fetchOfficialPage } from './fetch-page'
import { writePost, type Draft } from './write-post'
import type { Sent } from './buffer'

/** The posts of the day: 6 open scholarships and up to 2 jobs or internships, checked and written once each morning. */

export const POSTS_PER_DAY = 6 // scholarships
export const JOBS_PER_DAY = 2 // at most; only jobs whose official page shows an open vacancy
// Places in the day's timetable (HOURS in schedule.ts): jobs go out at 12 pm and 5 pm
const SCHOLARSHIP_SLOTS = [0, 1, 3, 4, 6, 7]
const JOB_SLOTS = [2, 5]
const MAX_JOB_TRIES = 8
const MAX_TRIES = 21 // listings checked per day at most, which also caps the AI cost
const MAX_RUNS = 15 // paid runs a day: the first writing, retries and swaps together
const NO_REPEAT_DAYS = 14
const LINK_REST_DAYS = 7 // one programme is often listed under many subjects, all with the same link
const MIN_DAYS_LEFT = 7
const MIN_JOB_DAYS_LEFT = 3
const STALE_MS = 6 * 60_000 // a run older than this was cut off by a restart
const DAY = 864e5

export type Skipped = { id: string; title: string; reason: string }

/** Today's date in Lagos (UTC+1 all year). */
export const lagosDay = (offsetDays = 0) => new Date(Date.now() + 36e5 + offsetDays * DAY).toISOString().slice(0, 10)

const siteOf = (link: string) => { try { return new URL(link).hostname.replace(/^www\./, '') } catch { return '' } }
const linkKey = (link: string) => link.toLowerCase().replace(/[#?].*$/, '').replace(/\/+$/, '')
/** "Gates Cambridge Scholarship 2027/28" and "The Gates Cambridge Scholarships" are the same award. */
const awardKey = (title: string) => title.toLowerCase().replace(/\b(the|scholarships?|fellowships?|programmes?|programs?|for|in|of|at)\b|[^a-z]+/g, '')
const LEVELS = ['undergrad', 'masters', 'phd', 'postdoc']
const fmt = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

type Kind = 'scholarships' | 'jobs'
/** Imported jobs were given a deadline 90 days ahead, to the millisecond. Real deadlines are typed as whole dates. */
const realDeadline = (d: Date | null) => (d && d.getTime() % 1000 === 0 ? d : null)

async function candidates(exclude: string[], kind: Kind) {
  const jobs = kind === 'jobs'
  const since = lagosDay(-NO_REPEAT_DAYS)
  const [recent, days, open] = await Promise.all([
    prisma.socialPost.findMany({ where: { day: { gte: since } }, select: { opportunityId: true, day: true, sourceUrl: true } }),
    prisma.socialDay.findMany({ where: { day: { gte: since } }, select: { day: true, skipped: true, swapped: true } }),
    prisma.opportunity.findMany({
      where: {
        category: jobs ? { in: ['JOB', 'INTERNSHIP'] } : 'SCHOLARSHIP', status: 'OPEN', applicationLink: { startsWith: 'http' },
        // A deadline more than a year away is nearly always a typing mistake
        ...(jobs
          ? { OR: [{ deadline: null }, { deadline: { gte: new Date(Date.now() + MIN_JOB_DAYS_LEFT * DAY) } }] }
          : { deadline: { gte: new Date(Date.now() + MIN_DAYS_LEFT * DAY), lte: new Date(Date.now() + 400 * DAY) } }),
        hostOrg: { notIn: ['Unknown', 'unknown', ''] },
      },
      select: {
        id: true, title: true, hostOrg: true, country: true, programLevel: true, fundingType: true, deadline: true,
        eligibility: true, description: true, applicationLink: true, featured: true, views: true,
        category: true, createdAt: true, jobType: true, salary: true, remote: true, experienceLevel: true,
      },
    }),
  ])
  const failedSince = lagosDay(-7) // check a listing that failed again after a week
  const used = new Set([
    ...exclude, ...recent.map((r) => r.opportunityId),
    ...days.flatMap((d) => [...d.swapped, ...(d.day >= failedSince ? (d.skipped as Skipped[]).map((s) => s.id) : [])]),
  ])
  const restSince = lagosDay(-LINK_REST_DAYS)
  const resting = new Set(recent.filter((r) => r.day > restSince).map((r) => linkKey(r.sourceUrl)))
  return open.filter((o) => !used.has(o.id) && !resting.has(linkKey(o.applicationLink))).map((o) => {
    const deadline = jobs ? realDeadline(o.deadline) : o.deadline
    const daysLeft = deadline ? (deadline.getTime() - Date.now()) / DAY : 90
    const levels = Array.from(new Set(o.programLevel.flatMap(levelKeys))).filter((l) => LEVELS.includes(l))
    return {
      ...o, deadline, levels, site: siteOf(o.applicationLink),
      score: (jobs ? jobScore(o) : 0) + (daysLeft < 60 ? 2 : daysLeft < 120 ? 1 : 0) + (/full/i.test(o.fundingType) ? 1.5 : 0) + (o.featured ? 1 : 0) +
        (levels.join() === 'postdoc' ? -4 : levels.some((l) => l === 'masters' || l === 'undergrad') ? 1 : 0) + // most followers are students
        Math.min(1, o.views / 200) + Math.random() * 2,
    }
  })
}
/** Students and graduates come first, and newer listings are more likely to be open still. */
function jobScore(o: { title: string; category: string; experienceLevel: string | null; createdAt: Date }) {
  const text = `${o.title} ${o.experienceLevel ?? ''}`
  return (o.category === 'INTERNSHIP' || /entry|graduate|trainee|intern|junior/i.test(text) ? 2 : 0) - (/senior|lead|manager|director/i.test(text) ? 2 : 0) +
    (Date.now() - o.createdAt.getTime() < 30 * DAY ? 1 : 0)
}
type Candidate = Awaited<ReturnType<typeof candidates>>[number]
type Chosen = { title: string; site: string; country: string; levels: string[] }

/** The best next listing that adds variety: never the same website or award twice, and a mix of countries and levels. */
function pickNext(pool: Candidate[], tried: Chosen[], chosen: Chosen[]): Candidate | null {
  let best: Candidate | null = null, bestScore = -Infinity
  for (const o of pool) {
    if ([...tried, ...chosen].some((c) => c.site === o.site || awardKey(c.title) === awardKey(o.title))) continue
    const s = o.score - 2 * chosen.filter((c) => c.country === o.country).length -
      1.5 * chosen.filter((c) => c.levels.some((l) => o.levels.includes(l))).length
    if (s > bestScore) { best = o; bestScore = s }
  }
  return best
}

const PATHS = { SCHOLARSHIP: 'opportunities', JOB: 'jobs', INTERNSHIP: 'internships' } as const
type Written = { o: Candidate; draft: Draft; confirmed: boolean }

/** 'unread' = the page could not be opened, so nothing is written unless we run out of better choices. */
async function check(o: Candidate, evenUnread = false): Promise<Written | { skip: string } | 'unread' | 'unsuitable' | null> {
  const job = o.category !== 'SCHOLARSHIP'
  const page = await fetchOfficialPage(o.applicationLink)
  if (page.state === 'dead') return { skip: 'The official link no longer works' }
  if (page.state === 'unreadable' && !evenUnread) return 'unread'
  try {
    const draft = await writePost(
      {
        ...o, url: `https://thexcel360.com/${PATHS[o.category]}/${o.id}`,
        job: job ? { type: o.jobType ?? (o.category === 'INTERNSHIP' ? 'Internship' : 'Job'), salary: o.salary, experience: o.experienceLevel, remote: o.remote } : undefined,
      },
      page.state === 'ok' ? page.text : null, lagosDay(),
    )
    if (draft.applications === 'closed') return { skip: 'The official page says applications are closed' }
    if (draft.applications === 'not_open_yet') return { skip: 'The official page says applications are not open yet' }
    if (draft.deadline === 'different' && o.deadline) return { skip: `Our deadline is ${fmt(o.deadline)}, but the official page says ${draft.deadlineOnPage?.slice(0, 80) ?? 'something else'}` }
    if (draft.africans === 'cannot_apply') return 'unsuitable'
    if (job) { // nobody checks these before they go out, so the page itself must show the vacancy
      if (draft.applications !== 'open' || draft.africans !== 'can_apply') return 'unsuitable'
      return { o: { ...o, deadline: draft.deadline === 'matches' ? o.deadline : null }, draft, confirmed: true }
    }
    return { o, draft, confirmed: page.state === 'ok' && draft.deadline === 'matches' }
  } catch (e) {
    console.error('[social] could not write', o.id, e instanceof Error ? e.message : e)
    return null
  }
}

/** Find and write `need` posts. Ones whose deadline was seen on the official page come first. */
async function findPosts(need: number, exclude: string[], already: Chosen[], kind: Kind) {
  const pool = await candidates(exclude, kind)
  const maxTries = kind === 'jobs' ? MAX_JOB_TRIES : MAX_TRIES
  const ready: Written[] = [], reserve: Written[] = [], skipped: Skipped[] = [], unsuitable: string[] = []
  const unread: Candidate[] = []
  const tried: Chosen[] = [] // one programme is often listed several times on one site, all with the same mistake
  let failures = 0
  for (let tries = 0; ready.length < need && tries < maxTries;) {
    const batch: Candidate[] = []
    while (batch.length < need - ready.length && tries < maxTries) {
      const o = pickNext(pool, tried, [...already, ...ready.map((r) => r.o), ...batch])
      if (!o) break
      pool.splice(pool.indexOf(o), 1)
      batch.push(o)
      tried.push(o)
      tries++
    }
    if (!batch.length) break
    const results = await Promise.all(batch.map((o) => check(o)))
    results.forEach((r, i) => {
      if (!r) failures++
      else if (r === 'unread') unread.push(batch[i])
      else if (r === 'unsuitable') unsuitable.push(batch[i].id)
      else if ('skip' in r) skipped.push({ id: batch[i].id, title: batch[i].title, reason: r.skip })
      else (r.confirmed ? ready : reserve).push(r)
    })
    if (failures >= 4 && !ready.length && !reserve.length) break // the AI service is down
  }
  // Not enough confirmed ones: use posts whose deadline the page did not state, then pages we could not open
  const clashes = (o: Candidate) => !pickNext([o], [], [...already, ...ready.map((r) => r.o)])
  for (const r of reserve) if (ready.length < need && !clashes(r.o)) ready.push(r)
  for (const o of kind === 'jobs' ? [] : unread) {
    if (ready.length >= need) break
    if (clashes(o)) continue
    const r = await check(o, true)
    if (r && typeof r === 'object' && 'draft' in r) ready.push(r)
  }
  return { ready, skipped, unsuitable }
}

const toRow = ({ o, draft, confirmed }: Written) => ({
  kind: o.category as string, opportunityId: o.id, title: o.title, country: o.country,
  deadline: o.deadline, sourceUrl: o.applicationLink, confirmed,
  kicker: draft.kicker, headline: draft.headline, line: draft.line,
  whatsapp: draft.whatsapp, instagram: draft.instagram, x: draft.x, linkedin: draft.linkedin,
  postedAt: null, postedBy: null, scheduledFor: null, buffer: [],
})

/** Take the job of writing today's posts. Only one caller wins, so opening the page twice never pays twice. */
async function claim(day: string): Promise<boolean> {
  const made = await prisma.socialDay.createMany({ data: { day }, skipDuplicates: true })
  if (made.count) return true
  const taken = await prisma.socialDay.updateMany({
    where: { day, runs: { lt: MAX_RUNS }, OR: [{ status: 'FAILED' }, { status: 'WRITING', startedAt: { lt: new Date(Date.now() - STALE_MS) } }] },
    data: { status: 'WRITING', startedAt: new Date(), runs: { increment: 1 } },
  })
  return taken.count > 0
}

/** Write today's posts unless they exist or are being written. Resolves when the writing is done. */
export async function writeToday(): Promise<{ started: boolean; posts?: number }> {
  const day = lagosDay()
  if (!(await claim(day))) return { started: false }
  try {
    const [found, jobs] = await Promise.all([
      findPosts(POSTS_PER_DAY, [], [], 'scholarships'),
      findPosts(JOBS_PER_DAY, [], [], 'jobs').catch((e) => { // a problem with jobs must not cost us the scholarships
        console.error('[social] jobs failed', e)
        return { ready: [], skipped: [], unsuitable: [] }
      }),
    ])
    // Soonest deadline first, so the most urgent post goes out in the morning
    const due = (w: Written) => w.o.deadline?.getTime() ?? Infinity
    const byDue = (a: Written, b: Written) => (due(a) === due(b) ? 0 : due(a) - due(b))
    const ready = [
      ...found.ready.sort(byDue).map((r, i) => ({ slot: SCHOLARSHIP_SLOTS[i], r })),
      ...jobs.ready.sort(byDue).map((r, i) => ({ slot: JOB_SLOTS[i], r })),
    ]
    const skipped = [...found.skipped, ...jobs.skipped], unsuitable = [...found.unsuitable, ...jobs.unsuitable]
    await prisma.$transaction([
      prisma.socialPost.deleteMany({ where: { day } }),
      prisma.socialPost.createMany({ data: ready.map(({ slot, r }) => ({ day, slot, ...toRow(r) })) }),
      prisma.socialDay.update({ where: { day }, data: { status: ready.length ? 'READY' : 'FAILED', skipped, swapped: { push: unsuitable } } }),
    ])
    return { started: true, posts: ready.length }
  } catch (e) {
    console.error('[social] writing the day failed', e)
    await prisma.socialDay.update({ where: { day }, data: { status: 'FAILED' } }).catch(() => {})
    return { started: true, posts: 0 }
  }
}

/** Replace one of today's posts with a different scholarship. */
export async function swapPost(id: string): Promise<'ok' | 'none' | 'limit'> {
  const post = await prisma.socialPost.findUnique({ where: { id } })
  if (!post || post.postedAt || post.scheduledFor || post.day !== lagosDay()) return 'none'
  const paid = await prisma.socialDay.updateMany({ where: { day: post.day, runs: { lt: MAX_RUNS } }, data: { runs: { increment: 1 } } })
  if (!paid.count) return 'limit'
  const others = await prisma.socialPost.findMany({ where: { day: post.day, id: { not: id } } })
  const already = others.map((p) => ({ title: p.title, site: siteOf(p.sourceUrl), country: p.country, levels: [] }))
  const { ready, skipped, unsuitable } = await findPosts(1, [post.opportunityId], already, post.kind === 'SCHOLARSHIP' ? 'scholarships' : 'jobs')
  const day = await prisma.socialDay.findUniqueOrThrow({ where: { day: post.day } })
  await prisma.socialDay.update({
    where: { day: post.day },
    data: { skipped: [...(day.skipped as Skipped[]), ...skipped], swapped: { push: ready.length ? [...unsuitable, post.opportunityId] : unsuitable } },
  })
  if (!ready.length) return 'none'
  // Someone may have posted or swapped it while the new one was being written
  const done = await prisma.socialPost.updateMany({ where: { id, opportunityId: post.opportunityId, postedAt: null, scheduledFor: null }, data: toRow(ready[0]) })
  return done.count ? 'ok' : 'none'
}

/** Everything the page shows. `NONE` means today's posts have not been started. */
export async function readToday() {
  const day = lagosDay()
  const [row, recent] = await Promise.all([
    prisma.socialDay.findUnique({ where: { day }, include: { posts: { orderBy: { slot: 'asc' } } } }),
    prisma.socialDay.findMany({ where: { day: { gte: lagosDay(-7) } }, orderBy: { day: 'desc' }, select: { skipped: true } }),
  ])
  const failed = new Map<string, Skipped>()
  for (const s of recent.flatMap((r) => r.skipped as Skipped[])) if (!failed.has(s.id)) failed.set(s.id, s)
  const ids = [...Array.from(failed.keys()), ...(row?.posts ?? []).map((p) => p.opportunityId)]
  const live = new Set((await prisma.opportunity.findMany({ where: { id: { in: ids }, status: 'OPEN' }, select: { id: true } })).map((o) => o.id))
  const stale = row?.status === 'WRITING' && row.startedAt.getTime() < Date.now() - STALE_MS
  return {
    day,
    status: (!row ? 'NONE' : stale ? 'FAILED' : row.status) as 'NONE' | 'WRITING' | 'READY' | 'FAILED',
    posts: (row?.posts ?? []).map((p) => ({ ...p, buffer: p.buffer as Sent[], live: live.has(p.opportunityId) })),
    toCheck: Array.from(failed.values()).filter((s) => live.has(s.id)),
  }
}
export type SocialToday = Awaited<ReturnType<typeof readToday>>
