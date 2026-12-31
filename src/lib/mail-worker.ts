import prisma from '@/lib/prisma'
import type { MailJob } from '@prisma/client'
import { deliver } from '@/lib/mailer'
import { mailRoom } from '@/lib/mail-room'
import { nextTurn, takeTurn } from '@/lib/jobs/state'

/** Sends the saved emails one at a time: account mail first, the rest as far as the daily limit allows. */
const TURN = 'mail'
const TURN_MS = 3 * 60_000 // renewed while sending, so another copy takes over only when this one has died
const GAP_MS = 600 // Resend allows about 2 requests a second
const STUCK_MS = 5 * 60_000
const QUOTA_WAIT_MS = 15 * 60_000
const RETRY_MIN = [1, 5, 30, 120, 360] // minutes before each new attempt, then it is given up
const RECOUNT_EVERY = 20
const KEEP_DAYS = 35

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const inMs = (ms: number) => new Date(Date.now() + ms)

async function claim(maxPriority: number): Promise<MailJob | null> {
  const now = new Date()
  const rows = await prisma.$queryRaw<MailJob[]>`
    UPDATE "MailJob" SET "status" = 'SENDING', "attempts" = "attempts" + 1, "updatedAt" = ${now}
    WHERE "id" = (
      SELECT "id" FROM "MailJob"
      WHERE "status" = 'WAITING' AND "nextTryAt" <= ${now} AND "priority" <= ${maxPriority}
      ORDER BY "priority", "createdAt" LIMIT 1 FOR UPDATE SKIP LOCKED)
    RETURNING *`
  return rows[0] ?? null
}

/** People who unsubscribed or switched emails off after this was queued. */
async function unwanted(to: string): Promise<boolean> {
  const [out, off] = await Promise.all([
    prisma.emailUnsubscribe.findUnique({ where: { email: to.toLowerCase() }, select: { id: true } }),
    prisma.user.findFirst({ where: { email: { equals: to, mode: 'insensitive' }, profile: { notifyEmail: false } }, select: { id: true } }),
  ])
  return !!(out || off)
}

export async function runMailWorker(gapMs = GAP_MS): Promise<{ sent: number; failed: number }> {
  const tally = { sent: 0, failed: 0 }
  if (!process.env.RESEND_API_KEY) return tally
  const due = await prisma.mailJob.findFirst({
    where: { OR: [{ status: 'WAITING', nextTryAt: { lte: new Date() } }, { status: 'WAITING', expiresAt: { lt: new Date() } }, { status: 'SENDING' }] }, select: { id: true },
  })
  if (!due || !(await takeTurn(TURN, TURN_MS))) return tally
  let next = new Date()
  try {
    // Only one worker runs at a time, so anything left as SENDING was cut off
    await prisma.mailJob.updateMany({ where: { status: 'SENDING', updatedAt: { lt: inMs(-STUCK_MS) } }, data: { status: 'WAITING' } })
    await prisma.mailJob.updateMany({ where: { status: 'WAITING', expiresAt: { lt: new Date() } }, data: { status: 'EXPIRED', html: '' } })
    let room = await mailRoom()
    for (let n = 1; ; n++) {
      if (n % RECOUNT_EVERY === 0) { room = await mailRoom(); await nextTurn(TURN, inMs(TURN_MS)) }
      const job = await claim(room > 0 ? 9 : 0)
      if (!job) break
      const set = (data: Parameters<typeof prisma.mailJob.update>[0]['data']) => prisma.mailJob.update({ where: { id: job.id }, data })
      if (job.bulk && await unwanted(job.to)) { await set({ status: 'SKIPPED', html: '' }); continue }
      const r = await deliver(job.id, job, job.bulk)
      if (r.state === 'sent') {
        await set({ status: 'SENT', html: '', sentAt: new Date(), error: null })
        tally.sent++
        if (job.priority > 0) room--
      } else if (r.state === 'later') {
        await set({ status: 'WAITING', attempts: job.attempts - 1, error: r.error, nextTryAt: inMs(r.quota ? QUOTA_WAIT_MS : 30_000) })
        if (r.quota) { next = inMs(QUOTA_WAIT_MS); console.warn('[mail] paused', r.error); break }
      } else {
        const wait = r.state === 'retry' ? RETRY_MIN[job.attempts - 1] : undefined
        await set(wait ? { status: 'WAITING', error: r.error, nextTryAt: inMs(wait * 60_000) } : { status: 'FAILED', html: '', error: r.error })
        if (!wait) { tally.failed++; console.error('[mail] given up', job.id, r.error) }
      }
      await sleep(gapMs)
    }
  } finally {
    await nextTurn(TURN, next)
  }
  if (tally.sent || tally.failed) console.log('[mail]', tally)
  return tally
}

/** Forget old rows. They are needed for a day's count and to spot repeats, not longer. */
export const cleanMail = async () => ({
  removed: (await prisma.mailJob.deleteMany({ where: { status: { notIn: ['WAITING', 'SENDING'] }, createdAt: { lt: inMs(-KEEP_DAYS * 864e5) } } })).count,
})
