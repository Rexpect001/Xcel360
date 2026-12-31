export const dynamic = 'force-dynamic'
import type { NextRequest } from 'next/server'
import prisma from '@/lib/prisma'
import { rateLimitMiddleware } from '@/lib/security/rate-limiter'
import { createMobileSession } from '@/lib/mobile/auth'
import { verifyGoogleCode } from '@/lib/mobile/google'
import { fail, ok, preflight, readJson } from '@/lib/mobile/http'
import { applyReferral } from '@/lib/referrals'
import { trackActivity } from '@/lib/activity-logger'

export const OPTIONS = preflight

/** Step 4: POST { code, verifier, ref? } -> app session for the Google account. */
export async function POST(req: NextRequest) {
  const limited = await rateLimitMiddleware('auth')(req)
  if (limited) return fail('Too many sign-in attempts. Please wait a minute and try again.', 429)

  const body = await readJson(req)
  const code = typeof body?.code === 'string' ? body.code : ''
  const verifier = typeof body?.verifier === 'string' ? body.verifier : ''
  if (!code || !/^[A-Za-z0-9_-]{43,128}$/.test(verifier)) return fail('Google sign-in failed. Please try again.')

  const userId = await verifyGoogleCode(code, verifier)
  if (!userId) return fail('Google sign-in expired. Please try again.', 401)

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, name: true, role: true, status: true, createdAt: true },
  })
  if (!user || user.status !== 'ACTIVE') return fail('This account cannot sign in. Please contact support.', 403)

  // New Google accounts get a profile so matching and reminders work straight away
  await prisma.profile.upsert({ where: { userId: user.id }, update: {}, create: { userId: user.id } })

  const isNew = Date.now() - user.createdAt.getTime() < 5 * 60 * 1000
  // An invite code typed in the app counts for a new Google account too
  if (isNew && typeof body?.ref === 'string') {
    await applyReferral(user.id, body.ref.trim().toUpperCase()).catch((e) => console.error('[mobile/google] referral failed', e))
  }
  trackActivity({
    userId: user.id, userEmail: user.email, userRole: user.role, action: isNew ? 'SIGNUP' : 'LOGIN', resource: 'user',
    resourceId: user.id, resourceName: user.email,
    details: isNew ? 'New account created with Google in the mobile app' : 'Signed in with Google on the mobile app', req,
  })
  return ok(await createMobileSession({ id: user.id, email: user.email, name: user.name, role: user.role }))
}
