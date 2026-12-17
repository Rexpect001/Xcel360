export const dynamic = 'force-dynamic'
import type { NextRequest } from 'next/server'
import { rateLimitMiddleware } from '@/lib/security/rate-limiter'
import { getMobileUser } from '@/lib/mobile/auth'
import { logActivity } from '@/lib/activity-logger'
import { fail, ok, preflight, readJson } from '@/lib/mobile/http'

export const OPTIONS = preflight

const CRAWLER = /bot\b|bot\/|crawler|spider|webindexer|facebookexternalhit|slurp|bingpreview|headlesschrome|lighthouse/i

/** POST crash report from the app (src/lib/crash-report.ts) -> Activity Log, resource "app-crash". */
export async function POST(req: NextRequest) {
  const limited = await rateLimitMiddleware('api')(req)
  if (limited) return fail('Too many reports.', 429)
  const body = await readJson(req)
  if (!body) return fail('Invalid report.')
  const str = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '')
  // Link-preview crawlers (Facebook's meta-webindexer and similar) run our JS long after
  // fetching the page; after a deploy the old chunks are gone, so they "crash" with
  // ChunkLoadError. No person saw it - don't fill the Activity Log with them.
  // The website puts navigator.userAgent at the start of the stack (src/lib/web-error.ts).
  const agent = `${req.headers.get('user-agent') ?? ''} ${str(body.stack, 400)}`
  if (CRAWLER.test(agent)) return ok({ received: true, ignored: 'crawler' })
  const user = await getMobileUser(req).catch(() => null)
  await logActivity({
    userId: user?.id, userEmail: user?.email, userRole: user?.role,
    action: 'APP_CRASH', resource: 'app-crash',
    resourceName: `${body.fatal ? 'Fatal' : 'Error'}: ${str(body.message, 180)}`,
    details: `v${str(body.appVersion, 20)} (build ${String(body.build ?? '?').slice(0, 6)}) · ${str(body.platform, 10)} ${str(body.osVersion, 10)} · ${str(body.stack, 2500)}`,
    source: 'app', req,
  })
  return ok({ received: true })
}
