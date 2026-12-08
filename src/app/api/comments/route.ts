export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { getAuth } from '@/lib/auth'
import { createComment, listComments } from '@/lib/comments-service'

/**
 * GET  /api/comments?opportunityId=...&before=ISO  - public; newest threads first, 30 at a time
 * POST /api/comments { opportunityId, body, parentId? } - signed-in users
 *
 * Outside the auth middleware (see src/middleware.ts) so signed-out visitors can read;
 * POST checks the session itself. The app uses /api/mobile/v1 with the same rules.
 */

export async function GET(req: NextRequest) {
  const session = await getAuth().catch(() => null)
  const viewer = session ? { id: session.user.id, role: session.user.role as string } : null
  try {
    const r = await listComments(req.nextUrl.searchParams.get('opportunityId') ?? '', viewer, req.nextUrl.searchParams.get('before'))
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status })
    return NextResponse.json({ ...r.data, signedIn: !!viewer }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    console.error('[COMMENTS GET]', e)
    return NextResponse.json({ error: 'Could not load comments' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const session = await getAuth()
  if (!session) return NextResponse.json({ error: 'Sign in to comment.' }, { status: 401 })
  const input = await req.json().catch(() => null)
  if (!input || typeof input !== 'object') return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  try {
    const r = await createComment(session.user.id, input)
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status })
    return NextResponse.json(r.data, { status: 201 })
  } catch (e) {
    console.error('[COMMENTS POST]', e)
    return NextResponse.json({ error: 'Could not post your comment. Try again.' }, { status: 500 })
  }
}
