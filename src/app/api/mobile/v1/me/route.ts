export const dynamic = 'force-dynamic'
import prisma from '@/lib/prisma'
import { fail, ok, preflight, readJson, withUser } from '@/lib/mobile/http'
import { deleteOwnAccount } from '@/lib/account-deletion'
import { getBalance, hasUnlimitedCredits, waitingCredits } from '@/lib/credits'
import { profileCompleteness } from '@/lib/matching'

export const OPTIONS = preflight

/** GET the signed-in student: account, profile, credits and unread notifications. */
export async function GET(req: Request) {
  return withUser(req, async (user) => {
    const [account, unread, credits, waiting] = await Promise.all([
      prisma.user.findUnique({
        where: { id: user.id },
        select: {
          id: true, name: true, email: true, image: true, role: true, createdAt: true,
          profile: { select: { level: true, targetCountries: true, targetFields: true, courseOfStudy: true, degree: true, school: true, graduationYear: true, department: true, notifyEmail: true, notifyInApp: true } },
        },
      }),
      prisma.notification.count({ where: { userId: user.id, read: false } }),
      hasUnlimitedCredits(user.role) ? Promise.resolve(null) : getBalance(user.id).catch(() => 0),
      waitingCredits(user.id),
    ])
    if (!account) return ok(null)
    return ok({
      ...account,
      createdAt: account.createdAt.toISOString(),
      profileCompleteness: profileCompleteness(account.profile),
      credits,
      // Free credits waiting for the email to be confirmed (0 when there is nothing to do)
      waitingCredits: hasUnlimitedCredits(user.role) ? 0 : waiting,
      unreadNotifications: Math.min(unread, 12),
    })
  })
}

/** DELETE { confirm: "DELETE" } -> permanently deletes the signed-in student's account (Play policy). */
export async function DELETE(req: Request) {
  return withUser(req, async (user) => {
    const body = await readJson(req)
    if (body?.confirm !== 'DELETE') return fail('Type DELETE to confirm.')
    const r = await deleteOwnAccount(user.id, 'app', req)
    if (!r.ok) return fail(r.error, r.status)
    return ok({ deleted: true })
  })
}
