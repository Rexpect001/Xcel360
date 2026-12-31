export const dynamic = 'force-dynamic'
import type { NextRequest } from 'next/server'
import { rateLimitMiddleware } from '@/lib/security/rate-limiter'
import { mayTryPassword, passwordWasRight, TOO_MANY_SIGN_INS } from '@/lib/security/login-limit'
import { clientIp } from '@/lib/security/client-ip'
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
  // Same limits as the website
  const ip = clientIp(req.headers)
  if (!(await mayTryPassword(email, ip))) return fail(TOO_MANY_SIGN_INS, 429)

  const result = await checkCredentials(email, password)
  if (!result.ok) {
    trackActivity({ userEmail: email.trim().toLowerCase(), action: 'LOGIN_FAILED', resource: 'user', details: 'Failed sign-in in the mobile app', req })
    return fail(result.error, 401)
  }
  await passwordWasRight(email, ip)
  trackActivity({ userId: result.user.id, userEmail: result.user.email, userRole: result.user.role, action: 'LOGIN', resource: 'user', resourceId: result.user.id, resourceName: result.user.email, details: 'Signed in on the mobile app', req })
  return ok(await createMobileSession(result.user))
}
