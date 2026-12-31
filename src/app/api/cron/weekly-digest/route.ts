export const dynamic = 'force-dynamic'
export const maxDuration = 60

import { NextResponse } from 'next/server'
import { isCronAuthorized } from '@/lib/cron-auth'
import { digest } from '@/lib/jobs/daily'

export async function GET(req: Request) {
  if (!isCronAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const result = await digest()
  return NextResponse.json(result)
}
