export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { getAuth } from '@/lib/auth'
import { reactToComment } from '@/lib/comments-service'

/** POST /api/comments/:id/react { type: "LIKE" | "LOVE" | null } - one reaction per person; null takes it back. */
export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const session = await getAuth()
  if (!session) return NextResponse.json({ error: 'Sign in to react.' }, { status: 401 })
  const body = await req.json().catch(() => null)
  try {
    const r = await reactToComment(session.user.id, params.id, body?.type)
    return r.ok ? NextResponse.json(r.data) : NextResponse.json({ error: r.error }, { status: r.status })
  } catch (e) {
    console.error('[COMMENT REACT]', e)
    return NextResponse.json({ error: 'Could not save your reaction.' }, { status: 500 })
  }
}
