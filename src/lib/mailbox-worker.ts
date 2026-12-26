import prisma from '@/lib/prisma'
import { runCampaignSend } from '@/lib/email-utils'
import { microsoftSender } from '@/lib/graph-mail'

/**
 * Sends large campaigns from the Microsoft mailbox in the background, one campaign at a time.
 * Exchange allows 30 messages a minute, so 2,000 people take over an hour: far longer than a
 * web request may last. Started by the admin page, the daily cron and server start-up
 * (src/instrumentation.ts), so a deploy in the middle of a send only pauses it briefly.
 * Progress is saved after every person, and runCampaignSend claims each one before sending,
 * so two servers running this at once cannot email anyone twice.
 */
const WAIT_WHEN_PAUSED_MS = 15 * 60_000
const MAX_PAUSES = 100 // about a day; the daily cron starts it again after that

let running = false

export function startMailboxWorker(): void {
  if (running || !microsoftSender()) return
  running = true
  work()
    .catch((e) => console.error('[mailbox-worker] stopped', e))
    .finally(() => { running = false })
}

async function work() {
  let pauses = 0
  for (;;) {
    const next = await prisma.emailCampaign.findFirst({
      where: { provider: 'microsoft', status: 'SENDING' }, orderBy: { createdAt: 'asc' }, select: { id: true },
    })
    if (!next) return
    let result
    try {
      result = await runCampaignSend(next.id)
    } catch (e) {
      // For example a missing attachment: it cannot succeed, and must not hold up the others
      console.error('[mailbox-worker] campaign failed', next.id, e)
      await prisma.emailCampaign.updateMany({ where: { id: next.id, status: 'SENDING' }, data: { status: 'FAILED' } })
      continue
    }
    if (result.lostClaim && result.status === 'SENDING') return // another server is sending it
    if (result.paused && result.status === 'SENDING') {
      console.warn('[mailbox-worker] paused', next.id, result.paused)
      if (++pauses > MAX_PAUSES) return
      await new Promise((r) => setTimeout(r, WAIT_WHEN_PAUSED_MS))
    } else if (result.sent > 0) pauses = 0
  }
}
