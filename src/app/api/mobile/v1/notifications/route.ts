export const dynamic = 'force-dynamic'
import prisma from '@/lib/prisma'
import { ok, preflight, readJson, withUser } from '@/lib/mobile/http'

export const OPTIONS = preflight

/** The app shows at most this many notifications, and only unread ones: reading one clears it. */
const APP_LIMIT = 12

/** GET the newest unread notifications (at most 12) and the unread count (capped the same). */
export async function GET(req: Request) {
  return withUser(req, async (user) => {
    const [items, unread] = await Promise.all([
      prisma.notification.findMany({
        where: { userId: user.id, read: false },
        orderBy: { createdAt: 'desc' },
        take: APP_LIMIT,
        select: { id: true, type: true, title: true, message: true, link: true, read: true, createdAt: true, kind: true, opportunityId: true, matchScore: true, response: true },
      }),
      prisma.notification.count({ where: { userId: user.id, read: false } }),
    ])
    return ok(items.map((n) => ({ ...n, createdAt: n.createdAt.toISOString() })), { unread: Math.min(unread, APP_LIMIT) })
  })
}

/** PATCH { id } marks one read; PATCH { all: true } marks all read. */
export async function PATCH(req: Request) {
  return withUser(req, async (user) => {
    const body = await readJson(req)
    if (body?.all === true) {
      await prisma.notification.updateMany({ where: { userId: user.id, read: false }, data: { read: true } })
    } else if (typeof body?.id === 'string') {
      await prisma.notification.updateMany({ where: { id: body.id, userId: user.id }, data: { read: true } })
    }
    const unread = await prisma.notification.count({ where: { userId: user.id, read: false } })
    return ok({ unread: Math.min(unread, APP_LIMIT) })
  })
}
