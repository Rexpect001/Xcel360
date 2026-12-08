import prisma from '@/lib/prisma'

export type LogAction =
  | 'LOGIN' | 'LOGIN_FAILED' | 'LOGOUT' | 'SIGNUP'
  | 'CREATE' | 'UPDATE' | 'DELETE' | 'PUBLISH' | 'UNPUBLISH'
  | 'ASSIGN_ROLE' | 'SAVE_OPPORTUNITY' | 'UNSAVE_OPPORTUNITY' | 'APPLY' | 'APPLICATION_STATUS' | 'VIEW'
  | 'DOWNLOAD' | 'CONTACT_FORM' | 'MENTOR_APPLICATION'
  | 'PROFILE_UPDATE' | 'REMINDER_RESPONSE' | 'REMINDERS_SENT' | 'PUSH_ENABLED' | 'PUSH_DISABLED' | 'AD_REWARD' | 'PURCHASE' | 'APP_CRASH'
  | 'COMMENT_HIDE' | 'COMMENT_RESTORE' | 'COMMENT_DELETE'

/** Where the action happened. */
export type LogSource = 'web' | 'app' | 'system'

interface LogParams {
  userId?: string
  userEmail?: string
  userRole?: string
  action: LogAction
  resource?: string
  resourceId?: string
  resourceName?: string
  details?: string
  source?: LogSource
  req?: Request
}

export async function logActivity(params: LogParams) {
  try {
    const ip = params.req
      ? (params.req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? params.req.headers.get('x-real-ip') ?? 'unknown')
      : undefined
    const userAgent = params.req ? (params.req.headers.get('user-agent') ?? undefined) : undefined

    await prisma.activityLog.create({
      data: {
        userId: params.userId,
        userEmail: params.userEmail,
        userRole: params.userRole,
        action: params.action,
        resource: params.resource,
        resourceId: params.resourceId,
        resourceName: params.resourceName?.slice(0, 300),
        details: params.details,
        source: params.source ?? (params.req && isAppRequest(params.req) ? 'app' : params.req ? 'web' : undefined),
        ipAddress: ip,
        userAgent: userAgent,
      },
    })
  } catch (e) {
    // Never let logging break the main flow
    console.error('[ACTIVITY LOG ERROR]', e)
  }
}

/** Fire-and-forget version for request handlers: never delays the response. */
export function trackActivity(params: LogParams) {
  void logActivity(params)
}

/** Requests from the mobile app hit /api/mobile/v1. */
function isAppRequest(req: Request) {
  try {
    return new URL(req.url).pathname.startsWith('/api/mobile/')
  } catch {
    return false
  }
}

/** "Chrome on Android", "Xcel360 app on iPhone" ... for the admin feed. */
export function describeDevice(userAgent: string | null | undefined, source?: string | null): string {
  const ua = userAgent ?? ''
  const os = /iPhone|iPad|iOS|CFNetwork|Darwin/i.test(ua) ? (/iPad/i.test(ua) ? 'iPad' : 'iPhone')
    : /Android|okhttp/i.test(ua) ? 'Android'
    : /Windows/i.test(ua) ? 'Windows'
    : /Macintosh|Mac OS/i.test(ua) ? 'Mac'
    : /Linux/i.test(ua) ? 'Linux' : ''
  if (source === 'app') return os ? `App · ${os}` : 'App'
  if (source === 'system') return 'System'
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome'
    : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : ''
  return [browser, os].filter(Boolean).join(' · ') || ' - '
}
