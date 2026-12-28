export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { getAuth } from '@/lib/auth'
import { deleteComment } from '@/lib/comments-service'

/** DELETE /api/comments/:id - the author, or a moderator. Replies go with it. */
export async function DELETE(_req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const session = await getAuth()
  if (!session) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 })
  const r = await deleteComment({ id: session.user.id, role: session.user.role as string }, params.id)
  return r.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: r.error }, { status: r.status })
}
