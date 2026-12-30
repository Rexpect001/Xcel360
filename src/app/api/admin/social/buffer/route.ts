export const dynamic = 'force-dynamic'
export const maxDuration = 180
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAdmin } from '@/lib/auth'
import { logActivity } from '@/lib/activity-logger'
import { BufferError } from '@/lib/social/buffer'
import { readToday } from '@/lib/social/day'
import { bufferState, cancelPost, saveSettings, schedulePosts } from '@/lib/social/schedule'

async function staff() {
  try { return await requireAdmin('/social') } catch { return null }
}
const denied = () => NextResponse.json({ error: 'You do not have access to the Social Manager' }, { status: 403 })

export async function GET() {
  if (!(await staff())) return denied()
  return NextResponse.json(await bufferState())
}

const id = z.string().min(1).max(60)
const Action = z.discriminatedUnion('action', [
  z.object({ action: z.literal('settings'), ids: z.array(id).max(30), auto: z.boolean() }),
  z.object({ action: z.literal('schedule'), ids: z.array(id).min(1).max(10) }),
  z.object({ action: z.literal('cancel'), id }),
])

/** settings: choose where posts go and whether they go by themselves. schedule: send posts to Buffer. cancel: take one back. */
export async function POST(req: NextRequest) {
  const session = await staff()
  if (!session) return denied()
  const body = Action.safeParse(await req.json().catch(() => null))
  if (!body.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  const a = body.data
  const log = (action: 'UPDATE' | 'PUBLISH' | 'UNPUBLISH', resourceName: string) => logActivity({
    userId: session.user.id, userEmail: session.user.email ?? undefined, userRole: session.user.role,
    action, resource: 'Buffer', resourceName, req,
  })
  try {
    if (a.action === 'settings') {
      await saveSettings(a.ids, a.auto)
      log('UPDATE', `${a.ids.length} channels, automatic posting ${a.auto ? 'on' : 'off'}`)
      return NextResponse.json(await bufferState())
    }
    if (a.action === 'cancel') {
      await cancelPost(a.id)
      log('UNPUBLISH', 'Scheduled post cancelled')
      return NextResponse.json({ today: await readToday() })
    }
    const result = await schedulePosts(a.ids)
    log('PUBLISH', `${result.scheduled} scheduled, ${result.failed} failed`)
    return NextResponse.json({ ...result, today: await readToday() })
  } catch (e) {
    if (!(e instanceof BufferError)) throw e
    return NextResponse.json({ error: e.message, today: await readToday() }, { status: 409 })
  }
}
