export const dynamic = 'force-dynamic'
import type { NextRequest } from 'next/server'
import { isLoginLockedOut, rateLimitMiddleware, resetLoginAttempts, trackFailedLogin } from '@/lib/security/rate-limiter'
import { checkCredentials } from '@/lib/accounts'
import { createMobileSession } from '@/lib/mobile/auth'
import { fail, ok, preflight, readJson } from '@/lib/mobile/http'
import { trackActivity } from '@/lib/activity-logger'

export const OPTIONS = preflight

/** POST { email, password } -> { data: session } */
export async function POST(req: NextRequest) {
  const limited = await rateLimitMiddleware('auth')(req)
  if (limited) return fail('Too many sign-in attempts. Please wait a minute and try again.', 429)

  const body = await readJson(req)
  const email = typeof body?.email === 'string' ? body.email : ''
  const password = typeof body?.password === 'string' ? body.password : ''
  if (!email.trim() || !password) return fail('Enter your email and password.')
  // Same lockout as the website: 5 wrong passwords per 15 minutes from one address
  if (await isLoginLockedOut(req)) return fail('Too many failed sign-in attempts. Please wait 15 minutes and try again.', 429)

  const result = await checkCredentials(email, password)
  if (!result.ok) {
    await trackFailedLogin(req)
    trackActivity({ userEmail: email.trim().toLowerCase(), action: 'LOGIN_FAILED', resource: 'user', details: 'Failed sign-in in the mobile app', req })
    return fail(result.error, 401)
  }
  await resetLoginAttempts(req)
  trackActivity({ userId: result.user.id, userEmail: result.user.email, userRole: result.user.role, action: 'LOGIN', resource: 'user', resourceId: result.user.id, resourceName: result.user.email, details: 'Signed in on the mobile app', req })
  return ok(await createMobileSession(result.user))
}
