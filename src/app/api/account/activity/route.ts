export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getAuth } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { activityDeletes } from '@/lib/account-deletion'
import { logActivity } from '@/lib/activity-logger'

/**
 * DELETE -> clears the signed-in student's activity history used for suggestions
 * (listings opened, searches, Apply clicks, "not for me", suggestions shown). The account stays.
 */
export async function DELETE(req: Request) {
  const session = await getAuth()
  const userId = session?.user?.id
  if (!userId) return NextResponse.json({ error: 'Please sign in first.' }, { status: 401 })
  const [events, shown] = await prisma.$transaction(activityDeletes([userId]))
  await logActivity({ userId, userEmail: session.user.email ?? undefined, action: 'DELETE', resource: 'activity_history', details: `Cleared own activity history (${events.count + shown.count} records)`, req })
  return NextResponse.json({ ok: true, deleted: events.count + shown.count })
}
