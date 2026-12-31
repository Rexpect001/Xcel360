export const dynamic = 'force-dynamic'
export const maxDuration = 60
import { NextRequest, NextResponse } from 'next/server'
import { isCronAuthorized } from '@/lib/cron-auth'
import { advanceCampaigns } from '@/lib/jobs/daily'
import { startMailboxWorker } from '@/lib/mailbox-worker'

// Daily cron  -  advance every in-progress campaign (Resend + SendChamp).
// Each run processes as far as its time budget allows and persists progress,
// so multi-day / very large sends finish reliably with no duplicates.
export async function GET(req: NextRequest) {
  if (!isCronAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  startMailboxWorker() // Microsoft mailbox campaigns carry on in the background
  return NextResponse.json(await advanceCampaigns())
}
