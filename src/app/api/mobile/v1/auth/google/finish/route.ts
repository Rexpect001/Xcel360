export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { getAuth } from '@/lib/auth'
import { CHALLENGE_COOKIE, COOKIE_PATH, REDIRECT_COOKIE, allowedRedirect, signGoogleCode, validChallenge } from '@/lib/mobile/google'

/** Step 3: Google sign-in finished on the website; hand a one-time code back to the app. */
export async function GET() {
  const jar = await cookies()
  const challenge = jar.get(CHALLENGE_COOKIE)?.value ?? null
  const redirect = allowedRedirect(jar.get(REDIRECT_COOKIE)?.value ?? null)
  if (!redirect) {
    return new NextResponse('This sign-in has expired. Please go back to the Xcel360 app and try again.', { status: 400 })
  }

  const back = (params: Record<string, string>) => {
    const target = `${redirect}${redirect.includes('?') ? '&' : '?'}${new URLSearchParams(params)}`
    const res = NextResponse.redirect(target, 302)
    res.cookies.set(CHALLENGE_COOKIE, '', { path: COOKIE_PATH, maxAge: 0 })
    res.cookies.set(REDIRECT_COOKIE, '', { path: COOKIE_PATH, maxAge: 0 })
    return res
  }

  const session = await getAuth()
  if (!session?.user?.id) return back({ error: 'Google sign-in was cancelled.' })
  if (!validChallenge(challenge)) return back({ error: 'This sign-in has expired. Please try again.' })
  return back({ code: await signGoogleCode(session.user.id, challenge) })
}
