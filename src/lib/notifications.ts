import prisma from './prisma'
import { NotificationType } from '@prisma/client'
import { daysUntilDeadline } from './utils'
import { scoreOpportunity } from './matching'
import { hasJobPreferences, scoreJob, wantedJobCategories } from './job-matching'
import { newMatchesMail } from './email'
import { PRIORITY, queueMail } from './mailer'
import type { Opportunity } from '@prisma/client'

export async function createNotification({
  userId,
  type,
  title,
  message,
  link,
}: {
  userId: string
  type: NotificationType
  title: string
  message: string
  link?: string
}) {
  return prisma.notification.create({
    data: { userId, type, title, message, link },
  })
}

export async function scheduleDeadlineReminders(userId: string, opportunityId: string) {
  const opportunity = await prisma.opportunity.findUnique({
    where: { id: opportunityId },
  })
  if (!opportunity) return

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { profile: true },
  })
  if (!user) return

  const reminderDays = user.profile?.reminderDays ?? [30, 14, 7, 2]
  const daysLeft = daysUntilDeadline(opportunity.deadline)

  for (const day of reminderDays) {
    if (daysLeft > day) {
      // In production, schedule these with a job queue (e.g., Inngest, cron)
      // For now, we log them  -  they'll be triggered by a cron API route
      console.log(`Schedule reminder for ${userId} at ${day} days before deadline`)
    }
  }
}

/**
 * Daily reminders (called by the consolidated daily cron): saved/tracked deadlines,
 * match-based deadline reminders (90%+ and 50%+ tiers), profile nudges and
 * "remind me later" follow-ups. See src/lib/reminders.ts.
 */
export async function sendDeadlineReminders(missedDays = 0) {
  const { runSmartReminders } = await import('./reminders')
  return runSmartReminders(new Date(), missedDays)
}

// Everything both scorers read, plus the notification switches
const MATCH_PROFILE_SELECT = {
  level: true, targetCountries: true, targetFields: true, courseOfStudy: true, department: true,
  degree: true, graduationYear: true, notifyEmail: true, notifyInApp: true,
  nationality: true, birthYear: true, degreeClass: true, cgpa: true, cgpaScale: true, workYears: true, gender: true, fundingNeed: true,
  residenceCountry: true, jobSeeking: true, jobRoles: true, jobSkills: true, jobLocations: true, workMode: true,
} as const

const NOTIFY_CHUNK = 500
// Only genuinely strong matches get alerted
const MATCH_THRESHOLD = 50
const MATCHES_PER_EMAIL = 6

type MatchProfile = Parameters<typeof scoreOpportunity>[1] & Parameters<typeof scoreJob>[1]

/** How well a new listing fits, or null when this person should not hear about it. */
function newMatch(o: Opportunity, profile: MatchProfile) {
  const isJob = o.category !== 'SCHOLARSHIP'
  // Jobs and internships only for people who told us the work they want
  if (isJob && !(hasJobPreferences(profile) && (wantedJobCategories(profile) as string[]).includes(o.category))) return null
  const { score, reasons } = isJob ? scoreJob(o, profile) : scoreOpportunity(o, profile)
  return score >= MATCH_THRESHOLD ? { score, reasons } : null
}

const matchUsers = () => prisma.user.findMany({
  where: { status: 'ACTIVE', profile: { isNot: null } },
  select: { id: true, email: true, name: true, profile: { select: MATCH_PROFILE_SELECT } },
})

/**
 * Tell strong matches about a newly posted listing, in the app and on their phone. Runs in the
 * background after staff post. The email waits for the next morning, when everything new goes
 * out as one email per person (queueMatchEmails).
 */
export async function notifyMatchingUsers(opportunityId: string) {
  const opportunity = await prisma.opportunity.update({ where: { id: opportunityId }, data: { emailAlert: true } }).catch(() => null)
  if (!opportunity) return

  const rows = (await matchUsers()).flatMap((user) => {
    const m = user.profile && user.profile.notifyInApp !== false ? newMatch(opportunity, user.profile) : null
    return m ? [{
      userId: user.id,
      type: 'NEW_OPPORTUNITY' as NotificationType,
      title: `New ${m.score}% match for you`,
      message: `"${opportunity.title}" just posted - ${m.reasons.join(', ')}.`,
      link: `/opportunities/${opportunityId}`,
      opportunityId,
    }] : []
  })
  for (let i = 0; i < rows.length; i += NOTIFY_CHUNK) {
    await prisma.notification.createMany({ data: rows.slice(i, i + NOTIFY_CHUNK) })
  }
}

/** Every morning: one email per person with the new listings that fit them, best first. */
export async function queueMatchEmails(now = new Date()) {
  const waiting = await prisma.opportunity.findMany({ where: { emailAlert: true } })
  if (!waiting.length) return { listings: 0, emails: 0 }
  const fresh = waiting.filter((o) => o.status === 'OPEN' && (!o.deadline || o.deadline > now))
  const day = now.toISOString().slice(0, 10)
  const mails = fresh.length ? (await matchUsers()).flatMap((user) => {
    const profile = user.profile
    if (!profile || profile.notifyEmail === false || !user.email) return []
    const found = fresh
      .flatMap((o) => { const m = newMatch(o, profile); return m ? [{ id: o.id, title: o.title, hostOrg: o.hostOrg, country: o.country, ...m }] : [] })
      .sort((a, b) => b.score - a.score)
    if (!found.length) return []
    const items = found.slice(0, MATCHES_PER_EMAIL)
    return [{ ...newMatchesMail({ to: user.email, name: user.name ?? 'there', items, more: found.length - items.length }), dedupeKey: `matches:${user.id}:${day}` }]
  }) : []
  const emails = await queueMail(mails, { priority: PRIORITY.matches, keepHours: 72, bulk: true })
  await prisma.opportunity.updateMany({ where: { id: { in: waiting.map((o) => o.id) } }, data: { emailAlert: false } })
  return { listings: fresh.length, emails }
}
