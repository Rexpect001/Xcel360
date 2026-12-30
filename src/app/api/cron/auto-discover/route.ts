export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { isCronAuthorized } from '@/lib/cron-auth'
import { startFinder } from '@/lib/finder/run'

/**
 * Start the Opportunity Finder now. Not scheduled: the daily cron already runs it on
 * the days chosen in its settings. It never publishes; everything waits for staff in /admin/discover.
 */
export async function GET(req: Request) {
  if (!isCronAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const { started } = await startFinder()
  return NextResponse.json({ ok: started === 'ok', started })
}
