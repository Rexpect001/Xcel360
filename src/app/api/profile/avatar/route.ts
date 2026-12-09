export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { getAuth } from '@/lib/auth'
import { removeAvatar, saveAvatar } from '@/lib/avatar'

/** POST { image: base64 } - the website's profile picture upload (same rules as the app). */
export async function POST(req: NextRequest) {
  const session = await getAuth()
  if (!session) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 })
  const body = await req.json().catch(() => null)
  try {
    const r = await saveAvatar(session.user.id, body?.image)
    return r.ok ? NextResponse.json({ image: r.image }) : NextResponse.json({ error: r.error }, { status: 400 })
  } catch (e) {
    console.error('[AVATAR POST]', e)
    return NextResponse.json({ error: 'Could not save your photo. Try again.' }, { status: 500 })
  }
}

/** DELETE - remove the picture. */
export async function DELETE() {
  const session = await getAuth()
  if (!session) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 })
  await removeAvatar(session.user.id)
  return NextResponse.json({ image: null })
}
