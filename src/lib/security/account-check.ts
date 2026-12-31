import { createHash } from 'crypto'
import prisma from '@/lib/prisma'

/**
 * Live account state for website sessions. The NextAuth cookie is a JWT that used to
 * carry the role from sign-in for 30 days, so a suspended, demoted or password-reset
 * account kept its access. The jwt callback now checks this on every session read.
 *
 * Cached per replica for 5 minutes: App Router server code can't rewrite the cookie,
 * so caching inside the token would mean a DB round trip on every request. A change
 * therefore takes effect within 5 minutes (at once on the replica that made it).
 */
export interface LiveAccount {
  role: string
  active: boolean
  /** Short hash of the stored password hash; changes when the password is reset. */
  pw: string
  at: number
}

const TTL_MS = 5 * 60_000
const cache = new Map<string, LiveAccount>()

const fingerprint = (hash: string | null) =>
  hash ? createHash('sha256').update(hash).digest('base64url').slice(0, 16) : ''

export async function liveAccount(userId: string, fresh = false): Promise<LiveAccount | null> {
  const hit = cache.get(userId)
  if (!fresh && hit && Date.now() - hit.at < TTL_MS) return hit
  let u
  try {
    u = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, status: true, password: true },
    })
  } catch (e) {
    if (hit) return hit // the last known answer, while the database is not answering
    throw e
  }
  if (!u) {
    cache.delete(userId)
    return null
  }
  const live: LiveAccount = {
    role: u.role,
    active: !u.status || u.status === 'ACTIVE',
    pw: fingerprint(u.password),
    at: Date.now(),
  }
  if (cache.size > 10_000) cache.clear()
  cache.set(userId, live)
  return live
}

/** Drop the cached state after changing role, status or password, so this replica sees it now. */
export function forgetAccount(userId: string) {
  cache.delete(userId)
}
