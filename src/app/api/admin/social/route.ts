export const dynamic = 'force-dynamic'
export const maxDuration = 180
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAdmin } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { logActivity } from '@/lib/activity-logger'
import { STAFF_DECIDED, readToday, swapPost } from '@/lib/social/day'
import { followUp, runDay } from '@/lib/social/schedule'

async function staff() {
  try { return await requireAdmin('/social') } catch { return null }
}
const denied = () => NextResponse.json({ error: 'You do not have access to the Social Manager' }, { status: 403 })

export async function GET() {
  if (!(await staff())) return denied()
  await followUp()
  return NextResponse.json(await readToday())
}

const Action = z.union([z.object({ action: z.literal('start') }), z.object({ action: z.literal('swap'), id: z.string().max(40) })])

/** start: write today's posts in the background (once a day). swap: replace one post. */
export async function POST(req: NextRequest) {
  if (!(await staff())) return denied()
  const body = Action.safeParse(await req.json().catch(() => null))
  if (!body.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  if (body.data.action === 'start') {
    void runDay().catch((e) => console.error('[social] start failed', e))
    return NextResponse.json({ ok: true })
  }
  const swapped = await swapPost(body.data.id)
  if (swapped === 'limit') return NextResponse.json({ error: 'You have reached today’s limit for swaps. New posts arrive tomorrow.' }, { status: 429 })
  if (swapped !== 'ok') return NextResponse.json({ error: 'Nothing else passed the checks. Try again later.' }, { status: 409 })
  return NextResponse.json(await readToday())
}

const text = z.string().trim().min(1).max(5000).optional()
const Patch = z.object({ id: z.string().max(40), whatsapp: text, instagram: text, x: text, linkedin: text, posted: z.boolean().optional() })

/** Save edited text, or mark a post as posted / not posted. */
export async function PATCH(req: NextRequest) {
  const session = await staff()
  if (!session) return denied()
  const body = Patch.safeParse(await req.json().catch(() => null))
  if (!body.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  const { id, posted, ...copy } = body.data
  const name = session.user.name ?? session.user.email ?? 'Staff'
  // Buffer already has its own copy of these texts, so a change here would never be published
  const locked = copy.instagram !== undefined || copy.x !== undefined || copy.linkedin !== undefined
  const post = await prisma.socialPost.update({
    where: { id, ...(locked ? { scheduledFor: null } : {}) },
    data: { ...copy, ...(posted === undefined ? {} : { postedAt: posted ? new Date() : null, postedBy: posted ? name : null, ...(posted ? {} : { autoTries: STAFF_DECIDED }) }) },
  }).catch(() => null)
  if (!post) return NextResponse.json({ error: locked ? 'This post is scheduled. Cancel it before you change the text.' : 'Post not found' }, { status: 404 })
  if (posted !== undefined) {
    logActivity({
      userId: session.user.id, userEmail: session.user.email ?? undefined, userRole: session.user.role,
      action: posted ? 'PUBLISH' : 'UNPUBLISH', resource: 'social post', resourceId: post.opportunityId, resourceName: post.title, req,
    })
  }
  return NextResponse.json({ postedAt: post.postedAt, postedBy: post.postedBy })
}
