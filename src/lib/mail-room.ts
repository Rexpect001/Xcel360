import prisma from '@/lib/prisma'

/** How many emails may still go out today through Resend. Every sender asks here, so together they stay under the limit. */

/** Resend starts counting again at midnight UTC. */
export const mailDayStart = () => new Date(new Date().setUTCHours(0, 0, 0, 0))

/** Emails a day through Resend. 100 on the free plan; set RESEND_DAILY_LIMIT after upgrading. */
export function resendDailyLimit(): number {
  const n = Math.floor(Number(process.env.RESEND_DAILY_LIMIT))
  return n > 0 ? n : 100
}

/** Kept free for password resets, codes and receipts: a fifth of the day, 200 at most. */
export const accountReserve = (limit = resendDailyLimit()) => Math.min(200, Math.ceil(limit / 5))

/**
 * Emails that may still be sent now, apart from account mail. `after` also leaves room for queued
 * emails up to that priority, so a newsletter can't take the place of today's reminders.
 */
export async function mailRoom(after?: number): Promise<number> {
  const since = mailDayStart()
  const resend = await prisma.emailCampaign.findMany({ where: { provider: 'resend', updatedAt: { gte: since } }, select: { id: true } })
  const [queued, campaigns, waiting] = await Promise.all([
    prisma.mailJob.count({ where: { status: 'SENT', sentAt: { gte: since } } }),
    resend.length ? prisma.emailLog.count({ where: { campaignId: { in: resend.map((c) => c.id) }, status: 'SENT', sentAt: { gte: since } } }) : 0,
    after === undefined ? 0 : prisma.mailJob.count({ where: { status: { in: ['WAITING', 'SENDING'] }, priority: { lte: after } } }),
  ])
  return Math.max(0, resendDailyLimit() - accountReserve() - queued - campaigns - waiting)
}
