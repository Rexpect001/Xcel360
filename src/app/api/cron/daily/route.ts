export const dynamic = 'force-dynamic'
export const maxDuration = 60

import { NextResponse } from 'next/server'
import { isCronAuthorized } from '@/lib/cron-auth'
import { startMailboxWorker } from '@/lib/mailbox-worker'
import { runMorning } from '@/lib/jobs/daily'

/** Called every morning by the Azure Logic App. Calling it again the same day only runs what did not finish. */
export async function GET(req: Request) {
  if (!isCronAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  startMailboxWorker() // Microsoft mailbox campaigns carry on in the background
  const results = await runMorning()
  return NextResponse.json({ ok: true, ranAt: new Date().toISOString(), results })
}
