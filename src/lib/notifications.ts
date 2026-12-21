import prisma from './prisma'
import { NotificationType } from '@prisma/client'
import { daysUntilDeadline } from './utils'
import { scoreOpportunity } from './matching'
import { hasJobPreferences, scoreJob, wantedJobCategories } from './job-matching'
import { filterUnsubscribed } from './email-utils'
import { sendNewOpportunityEmail } from './email'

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
export async function sendDeadlineReminders() {
  const { runSmartReminders } = await import('./reminders')
  return runSmartReminders()
}

// Everything both scorers read, plus the notification switches
const MATCH_PROFILE_SELECT = {
  level: true, targetCountries: true, targetFields: true, courseOfStudy: true, department: true,
  degree: true, graduationYear: true, notifyEmail: true, notifyInApp: true,
  nationality: true, birthYear: true, degreeClass: true, cgpa: true, cgpaScale: true, workYears: true, gender: true, fundingNeed: true,
  residenceCountry: true, jobSeeking: true, jobRoles: true, jobSkills: true, jobLocations: true, workMode: true,
} as const

const NOTIFY_CHUNK = 500
// Resend allows about 2 requests a second on our plan
const EMAIL_GAP_MS = 600
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Tell strong matches about a newly posted listing. Runs in the background after an
 * admin posts. Scores in memory, writes notifications in chunks (each chunk is one
 * insert and one push batch via the prisma hook), then sends emails one at a time.
 * Before Dec 2026 this inserted one row per user (~650 ms each) and fired every email
 * at once, and scored jobs with the scholarship scorer.
 */
export async function notifyMatchingUsers(opportunityId: string) {
  const opportunity = await prisma.opportunity.findUnique({
    where: { id: opportunityId },
  })
  if (!opportunity) return

  // Only genuinely strong matches (score >= threshold) get alerted
  const MATCH_THRESHOLD = 50
  const isJob = opportunity.category !== 'SCHOLARSHIP'

  const users = await prisma.user.findMany({
    where: { status: 'ACTIVE', profile: { isNot: null } },
    select: { id: true, email: true, name: true, profile: { select: MATCH_PROFILE_SELECT } },
  })

  const link = `/opportunities/${opportunityId}`
  const matches: { user: (typeof users)[number]; score: number; reasons: string[] }[] = []
  for (const user of users) {
    const profile = user.profile
    if (!profile) continue
    if (isJob) {
      // Jobs and internships only for people who told us the work they want
      if (!hasJobPreferences(profile)) continue
      if (!(wantedJobCategories(profile) as string[]).includes(opportunity.category)) continue
    }
    const { score, reasons } = isJob ? scoreJob(opportunity, profile) : scoreOpportunity(opportunity, profile)
    if (score >= MATCH_THRESHOLD) matches.push({ user, score, reasons })
  }
  if (!matches.length) return

  const rows = matches
    .filter((m) => m.user.profile?.notifyInApp !== false)
    .map((m) => ({
      userId: m.user.id,
      type: 'NEW_OPPORTUNITY' as NotificationType,
      title: `New ${m.score}% match for you`,
      message: `"${opportunity.title}" just posted - ${m.reasons.join(', ')}.`,
      link,
      opportunityId,
    }))
  for (let i = 0; i < rows.length; i += NOTIFY_CHUNK) {
    await prisma.notification.createMany({ data: rows.slice(i, i + NOTIFY_CHUNK) })
  }

  const wantEmail = matches.filter((m) => m.user.profile?.notifyEmail !== false && m.user.email)
  const allowed = new Set(await filterUnsubscribed(wantEmail.map((m) => m.user.email as string)))
  for (const m of wantEmail) {
    if (!allowed.has(m.user.email as string)) continue
    await sendNewOpportunityEmail({
      to: m.user.email as string,
      name: m.user.name ?? 'there',
      opportunityTitle: opportunity.title,
      opportunityId,
      hostOrg: opportunity.hostOrg,
      country: opportunity.country,
      matchScore: m.score,
      matchReasons: m.reasons,
    }).catch(console.error)
    await sleep(EMAIL_GAP_MS)
  }
}
