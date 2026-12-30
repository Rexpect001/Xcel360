export const dynamic = 'force-dynamic'
export const maxDuration = 60

import { NextResponse } from 'next/server'
import { isCronAuthorized } from '@/lib/cron-auth'
import { sendDeadlineReminders } from '@/lib/notifications'
import { sendWeeklyDigestBatch } from '@/lib/weekly-digest'
import { runCampaignSend } from '@/lib/email-utils'
import { startMailboxWorker } from '@/lib/mailbox-worker'
import prisma from '@/lib/prisma'
import { revalidateOpportunityPages } from '@/lib/revalidate-opportunities'
import { runDraftLifecycle } from '@/lib/writing-drafts'
import { runRecommenderJobs } from '@/lib/recommender/jobs'
import { runDay } from '@/lib/social/schedule'
import { runFinderDaily } from '@/lib/finder/run'
import { syncPlayVoidedPurchases } from '@/lib/payment-reversals'

/**
 * Consolidated daily cron. The fast jobs (deadline reminders, campaign batches, closing
 * expired opportunities, weekly digest) run together here.
 *
 * Each job is isolated: a failure in one never blocks the others, and every
 * job is resumable, so a partial run simply continues tomorrow.
 */
export async function GET(req: Request) {
  if (!isCronAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const results: Record<string, unknown> = {}

  // 0. Social Manager: write today's posts in the background and send them to Buffer when automatic posting is on; opening the page starts them if this didn't
  void runDay().catch((err) => console.error('[cron/daily] social posts failed', err))

  // 0b. Opportunity Finder: read the official pages in the background and queue what is new for staff, on the days chosen in its settings (Mondays at first).
  void runFinderDaily().catch((err) => console.error('[cron/daily] finder failed', err))

  // 1. Smart reminders: saved/tracked deadlines, 90%/50% match tiers, profile nudges, snoozes
  try {
    results.deadlineReminders = { ok: true, ...(await sendDeadlineReminders()) }
  } catch (err) {
    console.error('[cron/daily] deadline-reminders failed', err)
    results.deadlineReminders = { ok: false, error: err instanceof Error ? err.message : 'Unknown' }
  }

  // 1b. AI draft lifecycle: 30 days active -> Trash -> deleted 30 days later
  try {
    results.draftLifecycle = { ok: true, ...(await runDraftLifecycle()) }
  } catch (err) {
    console.error('[cron/daily] draft-lifecycle failed', err)
    results.draftLifecycle = { ok: false, error: err instanceof Error ? err.message : 'Unknown' }
  }

  // 1c. Google Play refunds and chargebacks: take back the credits (fast, one API call)
  try {
    results.playVoided = await syncPlayVoidedPurchases()
  } catch (err) {
    console.error('[cron/daily] play-voided failed', err)
    results.playVoided = { ok: false, error: err instanceof Error ? err.message : 'Unknown' }
  }

  // 2. Advance any in-progress email campaigns (batched sends)
  try {
    const db = prisma as any
    startMailboxWorker() // Microsoft mailbox campaigns carry on in the background
    const campaigns = await db.emailCampaign.findMany({ where: { status: 'SENDING', provider: { not: 'microsoft' } } })
    const campaignResults: { id: string; sent: number; status: string }[] = []
    for (const campaign of campaigns) {
      try {
        const r = await runCampaignSend(campaign.id)
        campaignResults.push({ id: campaign.id, sent: r.sent, status: r.status })
      } catch (err) {
        console.error('[cron/daily] campaign failed', campaign.id, err)
        campaignResults.push({ id: campaign.id, sent: 0, status: 'ERROR' })
      }
    }
    results.emailCampaigns = { ok: true, processed: campaignResults.length, results: campaignResults }
  } catch (err) {
    console.error('[cron/daily] email-campaigns failed', err)
    results.emailCampaigns = { ok: false, error: err instanceof Error ? err.message : 'Unknown' }
  }

  // 3. Close opportunities whose deadline has passed (reversible - status only)
  try {
    const cutoff = new Date()
    cutoff.setHours(0, 0, 0, 0)
    const closed = await prisma.opportunity.updateMany({
      where: { status: 'OPEN', deadline: { lt: cutoff } },
      data: { status: 'CLOSED' },
    })
    if (closed.count > 0) revalidateOpportunityPages()
    results.closeExpired = { ok: true, closed: closed.count }
  } catch (err) {
    console.error('[cron/daily] close-expired failed', err)
    results.closeExpired = { ok: false, error: err instanceof Error ? err.message : 'Unknown' }
  }

  // 4. Weekly digest batch (internally no-ops once this week's run completes)
  try {
    results.weeklyDigest = await sendWeeklyDigestBatch()
  } catch (err) {
    console.error('[cron/daily] weekly-digest failed', err)
    results.weeklyDigest = { ok: false, error: err instanceof Error ? err.message : 'Unknown' }
  }

  // 5. Recommender: read eligibility rules, rebuild "also liked", retrain the ranking model
  try {
    results.recommender = await runRecommenderJobs()
  } catch (err) {
    console.error('[cron/daily] recommender failed', err)
    results.recommender = { ok: false, error: err instanceof Error ? err.message : 'Unknown' }
  }

  return NextResponse.json({ ok: true, ranAt: new Date().toISOString(), results })
}
