import prisma from '@/lib/prisma'
import { runDraftLifecycle } from '@/lib/writing-drafts'
import { runRecommenderJobs } from '@/lib/recommender/jobs'
import { runFinderDaily } from '@/lib/finder/run'
import { runDay, socialProblem } from '@/lib/social/schedule'
import { lagosDay } from '@/lib/social/day'
import { syncPlayVoidedPurchases } from '@/lib/payment-reversals'
import { reconcilePayments } from '@/lib/paystack'
import { queueMatchEmails, sendDeadlineReminders } from '@/lib/notifications'
import { sendWeeklyDigestBatch } from '@/lib/weekly-digest'
import { runCampaignSend } from '@/lib/email-utils'
import { cleanMail } from '@/lib/mail-worker'
import { revalidateOpportunityPages } from '@/lib/revalidate-opportunities'
import { runDaily, type DailyOptions, type DailyResult } from './state'

/**
 * The morning's work. The Azure Logic App starts it at 7:17 am Lagos time; ticker.ts starts it again
 * for any job that did not finish. Every job runs at most once a day and a failure in one never
 * stops the others.
 */
export const reminders = (o?: DailyOptions) => runDaily('reminders', sendDeadlineReminders, o)
export const digest = (o?: DailyOptions) => runDaily('digest', () => sendWeeklyDigestBatch(), o)

/** Send every campaign in progress as far as today's limit allows. The Microsoft mailbox has its own worker. */
export async function advanceCampaigns(provider?: 'resend') {
  const campaigns = await prisma.emailCampaign.findMany({ where: { status: 'SENDING', provider: provider ?? { not: 'microsoft' } }, select: { id: true } })
  const results: { id: string; sent: number; status: string }[] = []
  for (const { id } of campaigns) {
    try {
      const r = await runCampaignSend(id)
      results.push({ id, sent: r.sent, status: r.status })
    } catch (err) {
      console.error('[jobs] campaign failed', id, err)
      results.push({ id, sent: 0, status: 'ERROR' })
    }
  }
  return { processed: results.length, results }
}

async function closeExpired() {
  const cutoff = new Date()
  cutoff.setHours(0, 0, 0, 0)
  const closed = await prisma.opportunity.updateMany({ where: { status: 'OPEN', deadline: { lt: cutoff } }, data: { status: 'CLOSED' } })
  if (closed.count > 0) revalidateOpportunityPages()
  return { closed: closed.count }
}

/** Throws when the posts could not be written, so they are tried again later in the morning. */
async function social() {
  await runDay()
  const day = await prisma.socialDay.findUnique({ where: { day: lagosDay() }, select: { status: true } })
  if (day?.status !== 'READY') throw new Error('Today’s posts are not written yet')
}

async function playRefunds() {
  const r = await syncPlayVoidedPurchases()
  if (!r.ok && !r.error?.includes('not set')) throw new Error(r.error ?? 'Google Play did not answer')
  return { checked: r.checked, reversed: r.reversed }
}

/** Order matters for email: reminders and new matches are queued first, then campaigns and the digest share what is left of the day's limit. */
export async function runMorning(options: DailyOptions = {}): Promise<Record<string, DailyResult>> {
  // These read web pages and write with AI for several minutes, so nothing waits for them
  void runDaily('social', social, options).catch((e) => console.error('[jobs] social', e))
  void runDaily('finder', runFinderDaily, { ...options, tries: 1 }).catch((e) => console.error('[jobs] finder', e))

  const out: Record<string, DailyResult> = {}
  const run = async (name: string, start: () => Promise<DailyResult>) => {
    out[name] = await start().catch((e) => { console.error(`[jobs] ${name}`, e); return { ok: false, error: e instanceof Error ? e.message : 'Unknown' } })
  }
  await run('deadlineReminders', () => reminders(options))
  await run('matchEmails', () => runDaily('match-emails', () => queueMatchEmails(), options))
  await run('draftLifecycle', () => runDaily('drafts', () => runDraftLifecycle(), options))
  await run('playVoided', () => runDaily('play-refunds', playRefunds, options))
  await run('payments', () => runDaily('payments', () => reconcilePayments({ deep: true }), options))
  await run('emailCampaigns', () => runDaily('campaigns', () => advanceCampaigns(), options))
  await run('closeExpired', () => runDaily('close-expired', closeExpired, options))
  await run('weeklyDigest', () => digest(options))
  await run('cleanMail', () => runDaily('clean-mail', cleanMail, options))
  await run('recommender', () => runDaily('recommender', () => runRecommenderJobs(), { ...options, tries: 1 }))
  return out
}

/** Once a day, tell the people who run the Social Manager when automatic posting is stuck. */
export const socialAlert = (o?: DailyOptions) => runDaily('social-alert', async () => {
  const problem = await socialProblem()
  if (!problem) return { problem: null }
  const staff = await prisma.user.findMany({ where: { status: 'ACTIVE', role: { in: ['ADMIN', 'EDITOR'] } }, select: { id: true } })
  await prisma.notification.createMany({
    data: staff.map((s) => ({ userId: s.id, type: 'GENERAL' as const, title: 'Social posts need your attention', message: `${problem.replace(/\.$/, '')}. Open the Social Manager to send them.`, link: '/admin/social' })),
  })
  return { problem }
}, o)
