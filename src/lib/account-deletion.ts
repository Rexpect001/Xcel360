import prisma from '@/lib/prisma'
import { logActivity, type LogSource } from '@/lib/activity-logger'

/** Staff accounts are removed by another admin, never self-deleted (so the site can't lose its last admin). */
const STAFF_ROLES = ['ADMIN', 'MANAGER', 'EDITOR', 'MODERATOR', 'MENTOR']

/**
 * A student deletes their own account (Google Play requires this in-app and on the web).
 * Removes the user and everything tied to it (profile, saved list, applications, drafts, credits,
 * notifications, phones, sessions) through the database's cascade rules, and unsubscribes the email.
 * The activity log keeps one line that the account was deleted, without personal details beyond the email.
 */
export async function deleteOwnAccount(userId: string, source: LogSource, req?: Request): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, role: true } })
  if (!user) return { ok: false, error: 'Account not found.', status: 404 }
  if (STAFF_ROLES.includes(user.role)) {
    return { ok: false, error: 'Staff accounts cannot be deleted from here. Ask another admin to remove it.', status: 403 }
  }
  await prisma.$transaction([
    prisma.emailSubscriber.deleteMany({ where: { email: { equals: user.email, mode: 'insensitive' } } }),
    prisma.user.delete({ where: { id: user.id } }),
  ])
  await logActivity({ userEmail: user.email, action: 'DELETE', resource: 'user', resourceName: user.email, details: 'Account deleted by its owner', source, req })
  return { ok: true }
}
