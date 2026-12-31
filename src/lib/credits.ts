import { createHmac } from 'crypto'
import { Prisma } from '@prisma/client'
import prisma from '@/lib/prisma'
import { CREDITS_PER_USE, legacyConversionDelta } from '@/lib/billing'
import { getCreditSettings } from '@/lib/credit-settings'
import { emailKey } from '@/lib/giveaway/core'

/** Staff accounts use the tools without spending credits (testing, demos). */
const UNLIMITED_ROLES = ['ADMIN', 'MANAGER']

/** Free grant size before Nov 2026, when 1 credit paid for 1 draft. */
const LEGACY_FREE_CREDITS = 3

export function hasUnlimitedCredits(role?: string | null) {
  return !!role && UNLIMITED_ROLES.includes(role)
}

function isUniqueClash(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
}

/** Google has checked the address, or the person opened the link we emailed. */
export async function hasConfirmedEmail(userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { emailVerified: true, _count: { select: { accounts: true } } } })
  return !!user && (!!user.emailVerified || user._count.accounts > 0)
}

/** One-way code for an inbox (Gmail dots and plus signs ignored), so it can be recognised without keeping the address. */
const emailHash = (email: string) => createHmac('sha256', process.env.NEXTAUTH_SECRET ?? '').update(`welcome:${emailKey(email)}`).digest('base64url')

/** This inbox already had welcome credits, on another account that is still open or was deleted. */
async function inboxHadWelcome(userId: string, email: string): Promise<boolean> {
  if (await prisma.welcomeClaim.findUnique({ where: { emailHash: emailHash(email) } })) return true
  // Accounts from before the codes were kept
  const [name, domain] = emailKey(email).split('@')
  const domains = domain === 'gmail.com' ? ['gmail.com', 'googlemail.com'] : [domain]
  const near = await prisma.$queryRaw<{ id: string; email: string }[]>`
    SELECT "id", "email" FROM "User" WHERE "id" <> ${userId} AND split_part(lower("email"), '@', 2) IN (${Prisma.join(domains)})
      AND replace(split_part(split_part(lower("email"), '@', 1), '+', 1), '.', '') = ${name.replace(/\./g, '')}`
  const same = near.filter((u) => emailKey(u.email) === emailKey(email)).map((u) => u.id)
  return same.length > 0 && (await prisma.creditEntry.count({ where: { userId: { in: same }, reason: 'FREE_GRANT', delta: { gt: 0 } } })) > 0
}

/** Free credits waiting for this person to confirm their email (0 when there is nothing to wait for). */
export async function waitingCredits(userId: string): Promise<number> {
  if (await hasConfirmedEmail(userId)) return 0
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } })
  if (!user || (await prisma.creditEntry.count({ where: { reference: `free:${userId}` } })) || (await inboxHadWelcome(userId, user.email))) return 0
  return (await getCreditSettings()).freeCredits
}

/** Call before deleting accounts: remembers who already had welcome credits. */
export async function rememberWelcome(userIds: string[]): Promise<void> {
  const users = await prisma.user.findMany({
    where: { id: { in: userIds }, creditEntries: { some: { reason: 'FREE_GRANT', delta: { gt: 0 } } } }, select: { email: true },
  })
  if (users.length) await prisma.welcomeClaim.createMany({ data: users.map((u) => ({ emailHash: emailHash(u.email) })), skipDuplicates: true })
}

/** This inbox had its welcome credits on another account. */
export async function hadWelcomeBefore(userId: string): Promise<boolean> {
  return !!(await prisma.creditEntry.findUnique({ where: { reference: `returning:${userId}` }, select: { id: true } }))
}

/**
 * Give every account with a confirmed email its welcome credits once, and move accounts from the old
 * units (1 credit = 1 draft) to the new ones (CREDITS_PER_USE credits = 1 draft)
 * without losing value. Safe to call repeatedly and concurrently: every write
 * uses a unique reference, so a second caller hits a clash and stops.
 */
export async function ensureWallet(userId: string) {
  try {
    const free = await prisma.creditEntry.findUnique({ where: { reference: `free:${userId}` }, select: { delta: true } })
    if (!free) {
      // Until the email is confirmed the welcome credits wait; bought and gifted credits work as normal
      if (!(await hasConfirmedEmail(userId))) return
      const { email } = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } })
      const { freeCredits } = await getCreditSettings()
      const before = await inboxHadWelcome(userId, email)
      await prisma.$transaction(async (tx) => {
        const first = (await tx.welcomeClaim.createMany({ data: [{ emailHash: emailHash(email) }], skipDuplicates: true })).count === 1 && !before
        const delta = first ? freeCredits : 0
        await tx.creditEntry.create({ data: { userId, delta, reason: 'FREE_GRANT', reference: `free:${userId}`, note: 'Welcome credits' } })
        if (!first) await tx.creditEntry.create({ data: { userId, delta: 0, reason: 'FREE_GRANT', reference: `returning:${userId}`, note: 'This email had welcome credits before' } })
        // A small or empty welcome must not be taken for one in the old units
        if (delta <= LEGACY_FREE_CREDITS) await tx.creditEntry.create({ data: { userId, delta: 0, reason: 'ADMIN', reference: `units-v2:${userId}`, note: 'New pricing' } })
      })
      return
    }
    if (free.delta > LEGACY_FREE_CREDITS) return // already on the new units

    const marker = `units-v2:${userId}`
    if (await prisma.creditEntry.findUnique({ where: { reference: marker }, select: { id: true } })) return
    const agg = await prisma.creditEntry.aggregate({ where: { userId }, _sum: { delta: true } })
    const delta = legacyConversionDelta(agg._sum.delta ?? 0, free.delta)
    await prisma.creditEntry.create({
      data: { userId, delta, reason: 'ADMIN', reference: marker, note: 'Credits converted to the new pricing (20 credits per draft)' },
    })
  } catch (error) {
    if (!isUniqueClash(error)) throw error
  }
}

export async function getBalance(userId: string): Promise<number> {
  // Fast path (one round trip): read the wallet markers and the sum together. Only an
  // account that still needs its welcome grant or unit conversion pays for more queries.
  const [markers, agg] = await Promise.all([
    prisma.creditEntry.findMany({
      where: { reference: { in: [`free:${userId}`, `units-v2:${userId}`] } },
      select: { reference: true, delta: true },
    }),
    prisma.creditEntry.aggregate({ where: { userId }, _sum: { delta: true } }),
  ])
  const free = markers.find((m) => m.reference === `free:${userId}`)
  const settled = !!free && (free.delta > LEGACY_FREE_CREDITS || markers.some((m) => m.reference === `units-v2:${userId}`))
  if (settled) return agg._sum.delta ?? 0

  await ensureWallet(userId)
  const fresh = await prisma.creditEntry.aggregate({ where: { userId }, _sum: { delta: true } })
  return fresh._sum.delta ?? 0
}

/**
 * Take the cost of one run. Uses a per-user lock so two tabs cannot both spend
 * the last credits. Returns false when the balance is too low.
 */
export async function spendCredit(userId: string, runId: string, note: string, cost = CREDITS_PER_USE): Promise<boolean> {
  await ensureWallet(userId)
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'credits:' + userId}, 0))::text AS locked`
    const agg = await tx.creditEntry.aggregate({ where: { userId }, _sum: { delta: true } })
    if ((agg._sum.delta ?? 0) < cost) return false
    await tx.creditEntry.create({ data: { userId, delta: -cost, reason: 'DRAFT', reference: `run:${runId}`, note } })
    return true
  })
}

/** Give back exactly what a failed run took. Only once per run, and only if it was spent. */
export async function refundCredit(userId: string, runId: string) {
  const spent = await prisma.creditEntry.findUnique({ where: { reference: `run:${runId}` }, select: { delta: true } })
  if (!spent || spent.delta >= 0) return
  await prisma.creditEntry.upsert({
    where: { reference: `refund:${runId}` },
    create: { userId, delta: -spent.delta, reason: 'REFUND', reference: `refund:${runId}`, note: 'Draft failed' },
    update: {},
  })
}

export async function creditHistory(userId: string, take = 30) {
  return prisma.creditEntry.findMany({
    where: { userId, delta: { not: 0 } },
    orderBy: { createdAt: 'desc' },
    take,
    select: { id: true, delta: true, reason: true, note: true, createdAt: true },
  })
}

/**
 * Add credits outside a purchase (admin gift, referral reward) and tell the user
 * in-app and by email. `reference` makes the grant happen at most once.
 * Returns false if this reference was already granted.
 */
export async function grantCredits({
  userId,
  amount,
  reference,
  reason,
  note,
  message,
}: {
  userId: string
  amount: number
  reference: string
  reason: 'ADMIN' | 'REFERRAL'
  note: string
  /** One sentence explaining why, shown in the notification and email. */
  message: string
}): Promise<boolean> {
  if (!Number.isInteger(amount) || amount <= 0) throw new Error('Credit amount must be a positive whole number')
  await ensureWallet(userId)
  try {
    await prisma.creditEntry.create({ data: { userId, delta: amount, reason, reference, note: note.slice(0, 200) } })
  } catch (error) {
    if (isUniqueClash(error)) return false
    throw error
  }
  await notifyCreditsReceived(userId, amount, message).catch((e) => console.error('[credits] notify failed', e))
  return true
}

async function notifyCreditsReceived(userId: string, amount: number, message: string) {
  const [user, balance] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, name: true, profile: { select: { notifyEmail: true, notifyInApp: true } } },
    }),
    getBalance(userId),
  ])
  if (!user) return
  if (user.profile?.notifyInApp !== false) {
    await prisma.notification.create({
      data: {
        userId,
        type: 'GENERAL',
        title: `You received ${amount} credits`,
        message: `${message} Your balance is now ${balance} credits.`,
        link: '/dashboard/billing',
      },
    })
  }
  if (user.email && user.profile?.notifyEmail !== false) {
    const { sendCreditsReceivedEmail } = await import('@/lib/email')
    await sendCreditsReceivedEmail({ to: user.email, name: user.name?.split(' ')[0] || 'there', amount, reason: message, balance })
  }
}
