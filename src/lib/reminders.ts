import prisma from '@/lib/prisma'
import { profileCompleteness, scoreOpportunity } from '@/lib/matching'
import { hasJobPreferences, scoreJob, wantedJobCategories } from '@/lib/job-matching'
import { categoryMeta } from '@/lib/opportunity-display'
import { sendPush, type PushMessage } from '@/lib/push'
import { deadlineReminderMail } from '@/lib/email'
import { PRIORITY, queueMail, type QueuedMail } from '@/lib/mailer'
import { logActivity, type LogSource } from '@/lib/activity-logger'
import { DEFAULT_CHECKLIST_ITEMS } from '@/types'

/**
 * Smart reminders (daily cron).
 *
 * 1. Match-based deadline reminders for scholarships the student has NOT saved yet:
 *      match >= 90%  -> 30, 15, 7, 3 and 1 day(s) before the deadline
 *      match >= 50%  -> 14, 7 and 3 days before the deadline
 * 2. Saved / tracked opportunities keep the student's own reminder days (default 30/14/7/2),
 *    plus the match tiers above, and still get the reminder email.
 * 3. Profile nudges: profiles under 50% complete hear that scholarships are waiting
 *    (at most weekly, 6 times in total).
 * 4. "Remind me later" follow-ups once the snooze passes.
 * 5. Tracker: deadline reminders for applications being prepared say how many documents are
 *    still unticked; submitted applications get "Did you hear back?" 14 and 45 days after the deadline.
 *
 * Each reminder carries answer buttons (on the phone and the website). Answers are stored on
 * the notification, update the student's application tracker and land in the activity log.
 */

export const STRONG_MATCH = 90
export const GOOD_MATCH = 50
export const STRONG_MATCH_DAYS = [30, 15, 7, 3, 1]
export const GOOD_MATCH_DAYS = [14, 7, 3]
export const PROFILE_NUDGE_BELOW = 50
const PROFILE_NUDGE_EVERY_DAYS = 7
const PROFILE_NUDGE_MAX = 6
const PROFILE_NUDGES_PER_RUN = 500
/** Untracked match reminders per student per day, so a busy day doesn't flood the phone. */
const MATCH_REMINDERS_PER_USER = 3

export type ReminderKind = 'deadline' | 'profile'
export type ReminderResponse = 'REMIND_LATER' | 'APPLIED' | 'GATHERING_DOCS' | 'COMPLETE_PROFILE'

export const RESPONSES: Record<ReminderKind, ReminderResponse[]> = {
  deadline: ['APPLIED', 'GATHERING_DOCS', 'REMIND_LATER'],
  profile: ['COMPLETE_PROFILE', 'REMIND_LATER'],
}

export const RESPONSE_LABEL: Record<ReminderResponse, string> = {
  APPLIED: 'I have applied',
  GATHERING_DOCS: 'Still gathering my documents',
  REMIND_LATER: 'Remind me later',
  COMPLETE_PROFILE: 'Complete my profile',
}

/** After a longer break, older reminders are left out instead of arriving all at once. */
const MAX_CATCH_UP_DAYS = 5

const DONE_STATUSES = ['SUBMITTED', 'INTERVIEW', 'RESULT'] as const
const DAY = 24 * 60 * 60 * 1000

/** Whole days until the deadline (1 = tomorrow), counted from today's date. */
function daysLeft(deadline: Date, now: Date) {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const due = Date.UTC(deadline.getUTCFullYear(), deadline.getUTCMonth(), deadline.getUTCDate())
  return Math.round((due - today) / DAY)
}

/**
 * The reminder day an opportunity has reached: exactly today's, or the latest one that fell on a
 * day the job did not run. Null when no reminder is due.
 */
export function dueDay(days: Iterable<number>, left: number, missedDays: number): number | null {
  const due = Array.from(days).filter((d) => d >= left && d - left <= missedDays)
  return due.length ? Math.min(...due) : null
}

/** Midnight in Lagos (UTC+1 all year) that starts the day `days` from now, so the next morning's run always includes it. */
export function lagosMidnight(days: number, now = new Date()): Date {
  const d = new Date(now.getTime() + 36e5)
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + days) - 36e5)
}

function tierDays(score: number): number[] {
  if (score >= STRONG_MATCH) return STRONG_MATCH_DAYS
  if (score >= GOOD_MATCH) return GOOD_MATCH_DAYS
  return []
}

function when(days: number) {
  return days === 1 ? 'tomorrow' : `in ${days} days`
}

function fmtDate(d: Date) {
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}

type Draft = {
  userId: string
  type: 'DEADLINE_REMINDER' | 'GENERAL' | 'APPLICATION_UPDATE'
  title: string
  message: string
  link: string
  /** Reminders with answer buttons; plain notices have none. */
  kind?: ReminderKind
  opportunityId?: string
  matchScore?: number
  dedupeKey: string
}

/**
 * Inserts reminders in one query (duplicates from a re-run are skipped by dedupeKey),
 * then pushes only the rows that are new, with their answer buttons.
 */
/** Creates the notifications (skipping ones already sent) and pushes the new ones. `fresh`, when
 * given, receives the dedupe keys actually created on this run. */
async function deliver(drafts: Draft[], fresh?: Set<string>): Promise<number> {
  if (!drafts.length) return 0
  const startedAt = new Date(Date.now() - 1000)
  let created = 0
  for (let i = 0; i < drafts.length; i += 500) {
    const chunk = drafts.slice(i, i + 500)
    const res = await prisma.notification.createMany({ data: chunk, skipDuplicates: true })
    created += res.count
  }
  const created_ = await prisma.notification.findMany({
    where: { dedupeKey: { in: drafts.map((d) => d.dedupeKey) }, createdAt: { gte: startedAt } },
    select: { id: true, userId: true, title: true, message: true, link: true, kind: true, opportunityId: true, dedupeKey: true },
  })
  for (const n of created_) if (n.dedupeKey) fresh?.add(n.dedupeKey)
  const pushes: PushMessage[] = created_.map((n) => ({
    userId: n.userId,
    title: n.title,
    body: n.message,
    link: n.link,
    notificationId: n.id,
    kind: (n.kind as ReminderKind | null) ?? null,
    opportunityId: n.opportunityId,
  }))
  await sendPush(pushes)
  return created
}

const oppSelect = {
  id: true, title: true, category: true, programLevel: true, field: true, fieldTags: true, country: true,
  fundingType: true, featured: true, deadline: true, eligibility: true,
  remote: true, jobType: true, experienceLevel: true, skills: true,
  // Eligibility rules: no match reminders for listings the student can't apply for
  eligibleNationalities: true, minAge: true, maxAge: true, minDegreeClass: true, minWorkYears: true,
  maxYearsSinceGraduation: true, genderOnly: true, eligibilityParsedAt: true,
} as const

const profileSelect = {
  level: true, targetCountries: true, targetFields: true, courseOfStudy: true, department: true,
  degree: true, graduationYear: true, notifyEmail: true, notifyInApp: true, reminderDays: true,
  nationality: true, birthYear: true, degreeClass: true, cgpa: true, cgpaScale: true, workYears: true, gender: true, fundingNeed: true,
  residenceCountry: true, jobSeeking: true, jobRoles: true, jobSkills: true, jobLocations: true, workMode: true,
} as const

type ReminderOpp = { category: string } & Parameters<typeof scoreOpportunity>[0] & Parameters<typeof scoreJob>[0]
type ReminderProfile = Parameters<typeof scoreOpportunity>[1] & Parameters<typeof scoreJob>[1]

/** Scholarships use the scholarship scorer; jobs and internships the job scorer. */
function matchScore(o: ReminderOpp, profile: ReminderProfile) {
  return o.category === 'SCHOLARSHIP' ? scoreOpportunity(o, profile).score : scoreJob(o, profile).score
}

/** `missedDays`: whole days since the last run that had none, whose reminders are sent now. */
export async function runSmartReminders(now = new Date(), missedDays = 0) {
  const missed = Math.min(missedDays, MAX_CATCH_UP_DAYS)
  const today = now.toISOString().slice(0, 10)
  const horizon = new Date(now.getTime() + 61 * DAY)

  const opps = await prisma.opportunity.findMany({
    where: { status: 'OPEN', deadline: { gt: now, lte: horizon } },
    select: oppSelect,
  })
  const withDays = opps.map((o) => ({ ...o, days: daysLeft(o.deadline as Date, now) })).filter((o) => o.days >= 1)
  const allTierDays = new Set([...STRONG_MATCH_DAYS, ...GOOD_MATCH_DAYS])
  // Untracked reminders are for listings whose deadline is on a tier day today (or on a day we missed)
  // (jobs and internships only for people who told us the work they want)
  const tierOpps = withDays.filter((o) => dueDay(allTierDays, o.days, missed) !== null)
  const oppById = new Map(withDays.map((o) => [o.id, o]))

  const [users, saved, apps, answered] = await Promise.all([
    prisma.user.findMany({
      where: { status: 'ACTIVE' },
      select: { id: true, email: true, name: true, createdAt: true, profile: { select: profileSelect } },
    }),
    prisma.savedOpportunity.findMany({ where: { opportunityId: { in: withDays.map((o) => o.id) } }, select: { userId: true, opportunityId: true } }),
    prisma.application.findMany({
      where: { opportunityId: { in: withDays.map((o) => o.id) } },
      select: { userId: true, opportunityId: true, status: true, checklist: { where: { completed: false }, select: { id: true } } },
    }),
    // Anyone who already said "I have applied" for one of these stops hearing about it
    prisma.notification.findMany({ where: { response: 'APPLIED', opportunityId: { in: withDays.map((o) => o.id) } }, select: { userId: true, opportunityId: true } }),
  ])

  const tracked = new Map<string, Set<string>>() // userId -> opp ids saved or being prepared
  const done = new Set<string>() // `${userId}:${oppId}` already applied
  const docsLeft = new Map<string, number>() // `${userId}:${oppId}` -> unticked documents while preparing
  for (const s of saved) tracked.set(s.userId, (tracked.get(s.userId) ?? new Set()).add(s.opportunityId))
  for (const a of apps) {
    if ((DONE_STATUSES as readonly string[]).includes(a.status)) done.add(`${a.userId}:${a.opportunityId}`)
    else {
      tracked.set(a.userId, (tracked.get(a.userId) ?? new Set()).add(a.opportunityId))
      if (a.status === 'PREPARING' && a.checklist.length) docsLeft.set(`${a.userId}:${a.opportunityId}`, a.checklist.length)
    }
  }
  for (const n of answered) if (n.opportunityId) done.add(`${n.userId}:${n.opportunityId}`)

  const drafts: Draft[] = []
  const emails: (QueuedMail & { inApp: boolean })[] = []
  let trackedCount = 0
  let matchCount = 0

  for (const user of users) {
    const profile = user.profile
    const inApp = profile?.notifyInApp !== false // the two switches are separate: email goes on without in-app
    const wantsEmail = profile?.notifyEmail !== false && !!user.email
    if (!inApp && !wantsEmail) continue
    const complete = profileCompleteness(profile)
    const mine = tracked.get(user.id) ?? new Set<string>()

    // Saved / tracked: student's own days + match tiers, with email
    for (const oppId of Array.from(mine)) {
      const o = oppById.get(oppId)
      if (!o || done.has(`${user.id}:${oppId}`)) continue
      const score = matchScore(o, profile)
      const days = new Set([...(profile?.reminderDays?.length ? profile.reminderDays : [30, 14, 7, 2]), ...(complete >= PROFILE_NUDGE_BELOW ? tierDays(score) : [])])
      const day = dueDay(days, o.days, missed)
      if (day === null) continue
      trackedCount++
      const dedupeKey = `deadline:${user.id}:${o.id}:${day}`
      if (inApp) drafts.push({
        userId: user.id,
        type: 'DEADLINE_REMINDER',
        title: o.days === 1 ? `Last call: closes tomorrow` : `Deadline ${when(o.days)}`,
        message: docsLeft.has(`${user.id}:${o.id}`)
          ? `"${o.title}" closes on ${fmtDate(o.deadline as Date)}. ${docsLeft.get(`${user.id}:${o.id}`)} document${docsLeft.get(`${user.id}:${o.id}`) === 1 ? '' : 's'} on your checklist still to get ready. How is it going?`
          : `"${o.title}" closes on ${fmtDate(o.deadline as Date)}. How is your application going?`,
        link: categoryMeta(o.category).href(o.id),
        kind: 'deadline',
        opportunityId: o.id,
        matchScore: score,
        dedupeKey,
      })
      if (wantsEmail) {
        emails.push({ ...deadlineReminderMail({ to: user.email, name: user.name ?? 'there', opportunityTitle: o.title, opportunityId: o.id, daysLeft: o.days }), dedupeKey, inApp })
      }
    }

    // Untracked strong / good matches (needs a usable profile to score against)
    if (!inApp || !tierOpps.length) continue
    const scholarshipsOk = complete >= PROFILE_NUDGE_BELOW
    const jobCats: string[] = hasJobPreferences(profile) ? wantedJobCategories(profile) : []
    if (!scholarshipsOk && !jobCats.length) continue
    const picks = tierOpps
      .filter((o) => (o.category === 'SCHOLARSHIP' ? scholarshipsOk : jobCats.includes(o.category)))
      .filter((o) => !mine.has(o.id) && !done.has(`${user.id}:${o.id}`))
      .map((o) => ({ o, score: matchScore(o, profile) }))
      .flatMap(({ o, score }) => { const day = dueDay(tierDays(score), o.days, missed); return day === null ? [] : [{ o, score, day }] })
      .sort((a, b) => b.score - a.score || a.o.days - b.o.days)
      .slice(0, MATCH_REMINDERS_PER_USER)
    for (const { o, score, day } of picks) {
      matchCount++
      const strong = score >= STRONG_MATCH
      drafts.push({
        userId: user.id,
        type: 'DEADLINE_REMINDER',
        title: o.days === 1 ? `Last call: ${score}% match closes tomorrow` : `${score}% match closes ${when(o.days)}`,
        message: strong
          ? `"${o.title}" fits your profile very closely. Deadline: ${fmtDate(o.deadline as Date)}. Have you started?`
          : `"${o.title}" matches your profile. Deadline: ${fmtDate(o.deadline as Date)}. Worth a look before it closes.`,
        link: categoryMeta(o.category).href(o.id),
        kind: 'deadline',
        opportunityId: o.id,
        matchScore: score,
        dedupeKey: `deadline:${user.id}:${o.id}:${day}`,
      })
    }
  }

  // Emails first: if this run is cut off after the in-app reminders were saved, a second run would
  // find those and leave the emails out. Someone who already had the in-app one was emailed then too.
  const had = new Set((await prisma.notification.findMany({
    where: { dedupeKey: { in: emails.filter((e) => e.inApp).map((e) => e.dedupeKey) } }, select: { dedupeKey: true },
  })).map((n) => n.dedupeKey))
  const emailed = await queueMail(
    emails.filter((e) => !had.has(e.dedupeKey)).map(({ inApp: _, ...mail }) => mail),
    { priority: PRIORITY.notice, keepHours: 20, bulk: true }, // "closes in 7 days" is wrong tomorrow
  )
  const freshKeys = new Set<string>()
  const deadlineSent = await deliver(drafts, freshKeys)
  const reminded = new Set(Array.from(freshKeys).map((k) => k.split(':').slice(1, 3).join(':')))

  const profileSent = await sendProfileNudges(users, now, today)
  const followUps = await sendSnoozedFollowUps(now, reminded)
  const resultAsks = await sendResultFollowUps(now, missed)

  const summary = { deadlineSent, tracked: trackedCount, matched: matchCount, profileSent, followUps, resultAsks, emails: emailed }
  await logActivity({
    action: 'REMINDERS_SENT', resource: 'notification', source: 'system',
    resourceName: `${deadlineSent + profileSent + followUps + resultAsks} reminders`,
    details: `Deadline reminders: ${deadlineSent} (saved/tracked ${trackedCount}, new matches ${matchCount}); profile nudges: ${profileSent}; remind-me-later follow-ups: ${followUps}; "did you hear back" asks: ${resultAsks}; emails: ${emailed}`,
  })
  return summary
}

type NudgeUser = { id: string; createdAt: Date; profile: Parameters<typeof profileCompleteness>[0] & { notifyInApp?: boolean } | null }

async function sendProfileNudges(users: NudgeUser[], now: Date, today: string) {
  const candidates = users.filter((u) =>
    u.profile?.notifyInApp !== false &&
    now.getTime() - u.createdAt.getTime() > DAY &&
    profileCompleteness(u.profile) < PROFILE_NUDGE_BELOW,
  )
  if (!candidates.length) return 0

  const history = await prisma.notification.groupBy({
    by: ['userId'],
    where: { kind: 'profile', userId: { in: candidates.map((u) => u.id) } },
    _max: { createdAt: true, snoozeUntil: true },
    _count: true,
  })
  const byUser = new Map(history.map((h) => [h.userId, h]))
  const open = await prisma.opportunity.count({ where: { status: 'OPEN', category: 'SCHOLARSHIP', deadline: { gt: now } } })
  if (!open) return 0

  const due = candidates
    .map((u) => ({ u, h: byUser.get(u.id) }))
    .filter(({ h }) => !h || (
      h._count < PROFILE_NUDGE_MAX &&
      (!h._max.createdAt || now.getTime() - h._max.createdAt.getTime() >= PROFILE_NUDGE_EVERY_DAYS * DAY) &&
      (!h._max.snoozeUntil || h._max.snoozeUntil <= now)
    ))
    .sort((a, b) => (a.h?._max.createdAt?.getTime() ?? 0) - (b.h?._max.createdAt?.getTime() ?? 0))
    .slice(0, PROFILE_NUDGES_PER_RUN)

  return deliver(due.map(({ u }) => {
    const pct = profileCompleteness(u.profile)
    return {
      userId: u.id,
      type: 'GENERAL' as const,
      title: `${open} scholarships are waiting for you`,
      message: `Your profile is ${pct}% complete. Add your study level, field and target countries so we can match you and remind you before deadlines.`,
      link: '/dashboard/profile',
      kind: 'profile' as const,
      dedupeKey: `profile:${u.id}:${today}`,
    }
  }))
}

/** `reminded`: user:listing pairs that already got a reminder on this run, so nobody gets two at once. */
async function sendSnoozedFollowUps(now: Date, reminded: Set<string>) {
  const snoozed = await prisma.notification.findMany({
    where: { response: 'REMIND_LATER', snoozeUntil: { lte: now } },
    select: { id: true, userId: true, kind: true, opportunityId: true, matchScore: true },
    take: 1000,
  })
  if (!snoozed.length) return 0

  const oppIds = Array.from(new Set(snoozed.map((s) => s.opportunityId).filter((v): v is string => !!v)))
  const userIds = Array.from(new Set(snoozed.map((s) => s.userId)))
  const [opps, profiles, apps] = await Promise.all([
    prisma.opportunity.findMany({ where: { id: { in: oppIds } }, select: { id: true, title: true, deadline: true, status: true, category: true } }),
    prisma.profile.findMany({ where: { userId: { in: userIds } }, select: { userId: true, ...profileSelect } }),
    prisma.application.findMany({ where: { userId: { in: userIds }, opportunityId: { in: oppIds }, status: { in: [...DONE_STATUSES] } }, select: { userId: true, opportunityId: true } }),
  ])
  const oppById = new Map(opps.map((o) => [o.id, o]))
  const profileByUser = new Map(profiles.map((p) => [p.userId, p]))
  const applied = new Set(apps.map((a) => `${a.userId}:${a.opportunityId}`))

  const drafts: Draft[] = []
  for (const s of snoozed) {
    if (s.kind === 'deadline' && s.opportunityId) {
      const o = oppById.get(s.opportunityId)
      if (!o || o.status !== 'OPEN' || !o.deadline || o.deadline <= now || applied.has(`${s.userId}:${o.id}`) || reminded.has(`${s.userId}:${o.id}`)) continue
      const d = daysLeft(o.deadline, now)
      drafts.push({
        userId: s.userId, type: 'DEADLINE_REMINDER',
        title: `Reminder: closes ${when(Math.max(d, 1))}`,
        message: `You asked us to remind you about "${o.title}". Deadline: ${fmtDate(o.deadline)}.`,
        link: categoryMeta(o.category).href(o.id), kind: 'deadline', opportunityId: o.id, matchScore: s.matchScore ?? undefined,
        dedupeKey: `later:${s.id}`,
      })
    } else if (s.kind === 'profile') {
      const p = profileByUser.get(s.userId) ?? null
      const pct = profileCompleteness(p)
      if (pct >= PROFILE_NUDGE_BELOW) continue
      drafts.push({
        userId: s.userId, type: 'GENERAL',
        title: 'Scholarships are still waiting for you',
        message: `You asked us to remind you. Your profile is ${pct}% complete. A few details unlock your matches and deadline reminders.`,
        link: '/dashboard/profile', kind: 'profile', dedupeKey: `later:${s.id}`,
      })
    }
  }
  const sent = await deliver(drafts)
  // Each snooze fires once
  await prisma.notification.updateMany({ where: { id: { in: snoozed.map((s) => s.id) } }, data: { snoozeUntil: null } })
  return sent
}

/** Days after the deadline when a submitted application gets "Did you hear back?". */
export const RESULT_ASK_DAYS = [14, 45]

/** Submitted / interview applications whose deadline passed: ask for the result, so the tracker stays a true record. */
async function sendResultFollowUps(now: Date, missed: number) {
  const oldest = new Date(now.getTime() - (Math.max(...RESULT_ASK_DAYS) + 1 + missed) * DAY)
  const apps = await prisma.application.findMany({
    where: {
      status: { in: ['SUBMITTED', 'INTERVIEW'] },
      opportunity: { deadline: { gte: oldest, lt: now } },
      user: { status: 'ACTIVE' },
    },
    select: {
      id: true, userId: true, status: true,
      opportunity: { select: { id: true, title: true, deadline: true } },
      user: { select: { profile: { select: { notifyInApp: true } } } },
    },
    take: 2000,
  })
  const drafts: Draft[] = []
  for (const a of apps) {
    if (a.user.profile?.notifyInApp === false || !a.opportunity.deadline) continue
    const past = -daysLeft(a.opportunity.deadline, now)
    const since = RESULT_ASK_DAYS.find((d) => past >= d && past - d <= missed)
    if (since === undefined) continue
    const interview = a.status === 'INTERVIEW'
    drafts.push({
      userId: a.userId,
      type: 'APPLICATION_UPDATE',
      title: interview ? 'How did the interview go?' : 'Did you hear back?',
      message: interview
        ? `Any news after your interview for "${a.opportunity.title}"? Record the result in your tracker.`
        : `Any news on "${a.opportunity.title}"? Move it to Interview or record the result in your tracker.`,
      // The tracker itself: the website's pipeline, or the app's Tracker tab (lib/links.ts maps it)
      link: '/dashboard/saved',
      opportunityId: a.opportunity.id,
      dedupeKey: `result:${a.id}:${since}`,
    })
  }
  return deliver(drafts)
}

/**
 * Store a student's answer to a reminder (from a phone push button, the app's list or the website).
 * Returns the message to show back, or an error.
 */
export async function respondToReminder(opts: {
  userId: string
  userEmail?: string | null
  userRole?: string | null
  notificationId: string
  response: string
  source: LogSource
  req?: Request
}): Promise<{ ok: true; message: string; response: ReminderResponse } | { ok: false; error: string; status: number }> {
  const n = await prisma.notification.findFirst({
    where: { id: opts.notificationId, userId: opts.userId },
    select: { id: true, kind: true, opportunityId: true, matchScore: true, title: true },
  })
  if (!n || (n.kind !== 'deadline' && n.kind !== 'profile')) return { ok: false, error: 'This notice has no answers.', status: 404 }
  const kind = n.kind as ReminderKind
  const response = opts.response as ReminderResponse
  if (!RESPONSES[kind].includes(response)) return { ok: false, error: 'Choose one of the answers.', status: 400 }

  const now = new Date()
  let snoozeUntil: Date | null = null
  let message = 'Thanks, noted.'
  let oppTitle: string | undefined

  if (response === 'REMIND_LATER') {
    if (kind === 'deadline' && n.opportunityId) {
      const o = await prisma.opportunity.findUnique({ where: { id: n.opportunityId }, select: { deadline: true, title: true } })
      oppTitle = o?.title
      // Tomorrow's run, unless the deadline is tomorrow or sooner (another reminder already covers that)
      snoozeUntil = o?.deadline && daysLeft(o.deadline, now) > 1 ? lagosMidnight(1, now) : null
      message = snoozeUntil ? "We'll remind you again tomorrow." : 'It closes very soon, so this is the last reminder.'
    } else {
      snoozeUntil = lagosMidnight(3, now)
      message = "We'll remind you in 3 days."
    }
  } else if (response === 'COMPLETE_PROFILE') {
    message = 'Opening your profile.'
  } else if (n.opportunityId) {
    const o = await prisma.opportunity.findUnique({ where: { id: n.opportunityId }, select: { id: true, title: true, requiredDocs: true } })
    if (o) {
      oppTitle = o.title
      const existing = await prisma.application.findUnique({ where: { userId_opportunityId: { userId: opts.userId, opportunityId: o.id } }, select: { status: true } })
      const docs = Array.from(new Set(o.requiredDocs.map((d) => d.trim()).filter(Boolean))).slice(0, 20)
      if (response === 'APPLIED') {
        if (!existing) {
          await prisma.application.create({ data: { userId: opts.userId, opportunityId: o.id, status: 'SUBMITTED', checklist: { create: (docs.length ? docs : DEFAULT_CHECKLIST_ITEMS).map((item) => ({ item, completed: true })) } } })
        } else if (existing.status === 'INTERESTED' || existing.status === 'PREPARING') {
          await prisma.application.update({ where: { userId_opportunityId: { userId: opts.userId, opportunityId: o.id } }, data: { status: 'SUBMITTED' } })
        }
        message = "Well done! We've marked it as applied and stopped the reminders. Good luck!"
      } else {
        if (!existing) {
          await prisma.application.create({ data: { userId: opts.userId, opportunityId: o.id, status: 'PREPARING', checklist: { create: (docs.length ? docs : DEFAULT_CHECKLIST_ITEMS).map((item) => ({ item })) } } })
        } else if (existing.status === 'INTERESTED') {
          await prisma.application.update({ where: { userId_opportunityId: { userId: opts.userId, opportunityId: o.id } }, data: { status: 'PREPARING' } })
        }
        message = "Got it. It's in your applications with a document checklist, and we'll keep reminding you."
      }
    }
  }

  await prisma.notification.update({
    where: { id: n.id },
    data: { response, respondedAt: now, snoozeUntil, read: true },
  })

  await logActivity({
    userId: opts.userId,
    userEmail: opts.userEmail ?? undefined,
    userRole: opts.userRole ?? undefined,
    action: 'REMINDER_RESPONSE',
    resource: kind === 'deadline' ? 'opportunity' : 'profile',
    resourceId: n.opportunityId ?? undefined,
    resourceName: oppTitle ?? n.title,
    details: `${RESPONSE_LABEL[response]}${n.matchScore != null ? ` · ${n.matchScore}% match` : ''} · reminder: "${n.title}"`,
    source: opts.source,
    req: opts.req,
  })

  return { ok: true, message, response }
}
