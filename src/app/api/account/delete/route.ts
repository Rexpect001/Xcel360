export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { getAuth } from '@/lib/auth'
import { deleteOwnAccount } from '@/lib/account-deletion'

/** POST { confirm: "DELETE" } -> deletes the signed-in user's own account (website). */
export async function POST(req: Request) {
  const session = await getAuth()
  if (!session?.user?.id) return NextResponse.json({ error: 'Please sign in first.' }, { status: 401 })
  const body = await req.json().catch(() => null)
  if (body?.confirm !== 'DELETE') return NextResponse.json({ error: 'Type DELETE to confirm.' }, { status: 400 })
  const r = await deleteOwnAccount(session.user.id, 'web', req)
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status })
  return NextResponse.json({ deleted: true })
}
