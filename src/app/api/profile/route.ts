export const dynamic = 'force-dynamic'
import { getAuth } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { NextRequest } from 'next/server'
import { rateLimitMiddleware } from '@/lib/security/rate-limiter'
import { profileUpdateSchema, validateInput } from '@/lib/security/validation'
import { createSecureResponse, handlePreflight } from '@/lib/security/headers'
import { trackActivity } from '@/lib/activity-logger'
import { profileCompleteness } from '@/lib/matching'

export async function OPTIONS(req: NextRequest) {
  return handlePreflight(req) || createSecureResponse({}, 200, req)
}

export async function GET(req: NextRequest) {
  // Handle CORS preflight
  const preflight = handlePreflight(req)
  if (preflight) return preflight

  // Apply rate limiting
  const rateLimitResponse = await rateLimitMiddleware('api')(req)
  if (rateLimitResponse) return rateLimitResponse

  const session = await getAuth()
  if (!session) {
    return createSecureResponse({ error: 'Unauthorized' }, 401, req)
  }

  try {
    const profile = await prisma.profile.findUnique({
      where: { userId: session.user.id },
    })

    return createSecureResponse(profile, 200, req)
  } catch (error) {
    console.error('[PROFILE GET ERROR]', error)
    return createSecureResponse({ error: 'Failed to fetch profile' }, 500, req)
  }
}

export async function PATCH(req: NextRequest) {
  // Handle CORS preflight
  const preflight = handlePreflight(req)
  if (preflight) return preflight

  // Apply rate limiting
  const rateLimitResponse = await rateLimitMiddleware('api')(req)
  if (rateLimitResponse) return rateLimitResponse

  const session = await getAuth()
  if (!session) {
    return createSecureResponse({ error: 'Unauthorized' }, 401, req)
  }

  try {
    const body = await req.json()

    // Validate input
    const validation = validateInput(profileUpdateSchema, body)
    if (!validation.success) {
      return createSecureResponse(
        { 
          error: 'Validation failed', 
          details: validation.errors.errors.map(e => ({
            field: e.path.join('.'),
            message: e.message,
          }))
        },
        400,
        req
      )
    }

    // Only the fields that were sent change
    const data = Object.fromEntries(Object.entries(validation.data).filter(([, v]) => v !== undefined)) as typeof validation.data
    if (data.skippedQuestions) data.skippedQuestions = Array.from(new Set(data.skippedQuestions))

    const profile = await prisma.profile.upsert({
      where: { userId: session.user.id },
      update: data,
      create: {
        userId: session.user.id,
        targetCountries: [],
        targetFields: [],
        notifyEmail: true,
        notifyInApp: true,
        reminderDays: [30, 14, 7, 2],
        ...data,
      },
    })

    trackActivity({
      userId: session.user.id, userEmail: session.user.email ?? undefined, userRole: session.user.role, action: 'PROFILE_UPDATE', resource: 'profile', resourceId: session.user.id,
      resourceName: `${profileCompleteness(profile)}% complete`,
      details: `Updated: ${Object.keys(validation.data).filter((k) => (validation.data as Record<string, unknown>)[k] !== undefined).join(', ') || 'nothing'}`, req,
    })
    return createSecureResponse(profile, 200, req)
  } catch (error) {
    console.error('[PROFILE PATCH ERROR]', error)
    return createSecureResponse({ error: 'Failed to update profile' }, 500, req)
  }
}
