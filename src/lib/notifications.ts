import prisma from './prisma'
import { NotificationType } from '@prisma/client'
import { daysUntilDeadline } from './utils'
import { scoreOpportunity } from './matching'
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

export async function notifyMatchingUsers(opportunityId: string) {
  const opportunity = await prisma.opportunity.findUnique({
    where: { id: opportunityId },
  })
  if (!opportunity) return

  // Pull every user with a profile, then score each one with the matching
  // engine. Only genuinely strong matches (score >= threshold) get alerted -
  // this replaces the old naive field-OR-country broadcast.
  const MATCH_THRESHOLD = 50

  const users = await prisma.user.findMany({
    where: { status: 'ACTIVE', profile: { isNot: null } },
    select: {
      id: true,
      email: true,
      name: true,
      profile: {
        select: {
          level: true,
          targetCountries: true,
          targetFields: true,
          courseOfStudy: true,
          department: true,
          degree: true,
          graduationYear: true,
          notifyEmail: true,
        },
      },
    },
  })

  for (const user of users) {
    const { score, reasons } = scoreOpportunity(opportunity, user.profile)
    if (score < MATCH_THRESHOLD) continue

    await createNotification({
      userId: user.id,
      type: 'NEW_OPPORTUNITY',
      title: `New ${score}% match for you`,
      message: `"${opportunity.title}" just posted - ${reasons.join(', ')}.`,
      link: `/opportunities/${opportunityId}`,
    })

    if (user.profile?.notifyEmail !== false && user.email) {
      sendNewOpportunityEmail({
        to: user.email,
        name: user.name ?? 'there',
        opportunityTitle: opportunity.title,
        opportunityId,
        hostOrg: opportunity.hostOrg,
        country: opportunity.country,
        matchScore: score,
        matchReasons: reasons,
      }).catch(console.error)
    }
  }
}
