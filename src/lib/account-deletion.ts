import prisma from '@/lib/prisma'
import { logActivity, type LogSource } from '@/lib/activity-logger'
import { rememberWelcome } from '@/lib/credits'
import { emailKey } from '@/lib/giveaway/core'
import { deleteBlobByUrl } from '@/lib/blob-storage'

/** Staff accounts are removed by another admin, never self-deleted (so the site can't lose its last admin). */
const STAFF_ROLES = ['ADMIN', 'MANAGER', 'EDITOR', 'MODERATOR', 'MENTOR']

/**
 * Activity recorded for suggestions (listings opened, time on page, searches, Apply clicks,
 * "not for me", and the suggestions shown). These tables aren't linked to User by a foreign key,
 * so they must be cleared explicitly whenever accounts are deleted, or when a student clears
 * their history. Returns the delete operations so callers can run them in their own transaction.
 */
export function activityDeletes(userIds: string[]) {
  return [
    prisma.userEvent.deleteMany({ where: { userId: { in: userIds } } }),
    prisma.recImpression.deleteMany({ where: { userId: { in: userIds } } }),
  ]
}

/**
 * Everything removed with an account that the database cascade doesn't cover: the suggestion
 * history above, and the user's own entries in the admin activity log (IP address, device, email).
 */
export function accountDeletes(userIds: string[], email?: string) {
  return [
    ...activityDeletes(userIds),
    prisma.activityLog.deleteMany({
      where: email
        ? { OR: [{ userId: { in: userIds } }, { userEmail: { equals: email, mode: 'insensitive' } }] }
        : { userId: { in: userIds } },
    }),
  ]
}

/**
 * A student deletes their own account (Google Play requires this in-app and on the web).
 * Removes the user and everything tied to it (profile, saved list, applications, drafts, credits,
 * notifications, phones, sessions) through the database's cascade rules, plus the activity history
 * used for suggestions, and unsubscribes the email.
 * The activity log keeps one line that the account was deleted, without personal details beyond the email.
 */
export async function deleteOwnAccount(userId: string, source: LogSource, _req?: Request): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, role: true, image: true } })
  if (!user) return { ok: false, error: 'Account not found.', status: 404 }
  if (STAFF_ROLES.includes(user.role)) {
    return { ok: false, error: 'Staff accounts cannot be deleted from here. Ask another admin to remove it.', status: 403 }
  }
  await rememberWelcome([user.id])
  await prisma.$transaction([
    ...accountDeletes([user.id], user.email),
    prisma.giveawayEntry.deleteMany({ where: { emailKey: emailKey(user.email) } }),
    prisma.mailJob.deleteMany({ where: { to: { equals: user.email, mode: 'insensitive' } } }),
    prisma.emailSubscriber.deleteMany({ where: { email: { equals: user.email, mode: 'insensitive' } } }),
    prisma.user.delete({ where: { id: user.id } }),
  ])
  // Their uploaded profile picture goes too (a Google photo URL isn't ours to delete)
  await deleteBlobByUrl(user.image, 'avatars/')
  // The request is deliberately not logged: the note keeps the email only, not the IP address or device
  await logActivity({ userEmail: user.email, action: 'DELETE', resource: 'user', resourceName: user.email, details: 'Account deleted by its owner', source })
  return { ok: true }
}
