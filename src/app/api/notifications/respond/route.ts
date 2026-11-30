export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { getAuth } from '@/lib/auth'
import { respondToReminder } from '@/lib/reminders'

/** POST { id, response } -> stores the student's answer to a reminder (website). */
export async function POST(req: NextRequest) {
  const session = await getAuth()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json().catch(() => null)
  if (typeof body?.id !== 'string' || typeof body?.response !== 'string') {
    return NextResponse.json({ error: 'Choose an answer.' }, { status: 400 })
  }
  const result = await respondToReminder({
    userId: session.user.id,
    userEmail: session.user.email,
    userRole: session.user.role,
    notificationId: body.id,
    response: body.response,
    source: 'web',
    req,
  })
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
  return NextResponse.json(result)
}
