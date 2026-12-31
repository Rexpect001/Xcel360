import { createHash } from 'crypto'
import { Prisma } from '@prisma/client'
import prisma from '@/lib/prisma'
import { limitKey } from './rate-limiter'

/**
 * Limits counted in the database, so they hold across every running copy of the site and
 * survive a restart. The ones in rate-limiter.ts are counted separately in each copy.
 * Used where a script guessing its way through does real harm: passwords and certificates.
 */
export interface Limit { name: string; key: string; points: number; seconds: number }

// Keys hold emails and IP addresses, so only a hash is stored
const rowKey = (l: Pick<Limit, 'name' | 'key'>) => `${l.name}:${createHash('sha256').update(l.key).digest('base64url')}`

/** One home or phone gets a whole /64 block of IPv6 addresses, so count the block, not the address. */
export function ipGroup(ip: string): string {
  if (!ip.includes(':')) return ip
  const [head, tail] = ip.split('::')
  const a = head ? head.split(':') : []
  const b = tail ? tail.split(':') : []
  const full = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b]
  return full.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')
}

/** Count one use of each limit. False when any of them is used up. */
export async function spend(limits: Limit[]): Promise<boolean> {
  // Same order every time, so two requests can't wait on each other's rows
  const rows = limits.map((l) => ({ ...l, id: rowKey(l) })).sort((a, b) => (a.id < b.id ? -1 : 1))
  try {
    // One statement: counting and checking can't be split by requests sent at the same moment
    const used = await prisma.$queryRaw<{ key: string; count: number }[]>`
      INSERT INTO "RateLimit" AS r ("key", "count", "expiresAt")
      VALUES ${Prisma.join(rows.map((r) => Prisma.sql`(${r.id}, 1, now() + ${r.seconds}::int * interval '1 second')`))}
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN r."expiresAt" <= now() THEN 1 ELSE r."count" + 1 END,
        "expiresAt" = CASE WHEN r."expiresAt" <= now() THEN EXCLUDED."expiresAt" ELSE r."expiresAt" END
      RETURNING r."key", r."count"`
    if (Math.random() < 0.01) prisma.$executeRaw`DELETE FROM "RateLimit" WHERE "expiresAt" < now()`.catch(() => {})
    const count = new Map(used.map((u) => [u.key, u.count]))
    return rows.every((r) => (count.get(r.id) ?? 1) <= r.points)
  } catch (e) {
    console.error('[shared-limiter] counting in memory instead', e instanceof Error ? e.message : e)
    const ok = await Promise.all(rows.map((r) => limitKey(r.name, r.key, r.points, r.seconds)))
    return ok.every(Boolean)
  }
}

/** Give one use back (a correct password is not a failed attempt). */
export async function giveBack(limits: Limit[]): Promise<void> {
  await prisma.$executeRaw`UPDATE "RateLimit" SET "count" = GREATEST("count" - 1, 0) WHERE "key" IN (${Prisma.join(limits.map(rowKey))})`.catch(() => {})
}

export async function clearLimits(limits: Pick<Limit, 'name' | 'key'>[]): Promise<void> {
  await prisma.$executeRaw`DELETE FROM "RateLimit" WHERE "key" IN (${Prisma.join(limits.map(rowKey))})`.catch(() => {})
}
