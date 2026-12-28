export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { getAuth } from '@/lib/auth'
import { reportComment } from '@/lib/comments-service'

/** POST /api/comments/:id/report { reason } - one report per user; 3 reports hide the comment. */
export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const session = await getAuth()
  if (!session) return NextResponse.json({ error: 'Sign in to report a comment.' }, { status: 401 })
  const { reason } = await req.json().catch(() => ({ reason: null }))
  try {
    const r = await reportComment(session.user.id, params.id, reason)
    return r.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: r.error }, { status: r.status })
  } catch (e) {
    console.error('[COMMENT REPORT]', e)
    return NextResponse.json({ error: 'Could not send the report.' }, { status: 500 })
  }
}
