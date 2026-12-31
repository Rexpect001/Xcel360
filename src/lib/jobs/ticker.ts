import { runMailWorker } from '@/lib/mail-worker'
import { reconcilePayments } from '@/lib/paystack'
import { sendAutomatic } from '@/lib/social/schedule'
import { advanceCampaigns, runMorning, socialAlert } from './daily'
import { startedToday, takeTurn } from './state'

/**
 * Keeps the background work going between the morning runs: saved emails, payments that were not
 * confirmed, social posts Buffer refused, and any morning job that failed or never started.
 * Started once per running copy of the site (src/instrumentation.ts). JobState makes sure only
 * one copy does each job.
 */
const MAIL_MS = 60_000
const REST_MS = 5 * 60_000
const MIN = 60_000
const CATCH_UP_FROM = 7 // UTC; the scheduler starts at 6:17
const CATCH_UP_UNTIL = 18 // no reminders in the evening: tomorrow's run picks them up
const ALERT_FROM = 9

async function rest() {
  const hour = new Date().getUTCHours()
  if (await takeTurn('payments-check', 15 * MIN)) await reconcilePayments()
  if (await takeTurn('campaigns-check', 30 * MIN)) await advanceCampaigns('resend')
  if (await takeTurn('social-check', 5 * MIN) && await startedToday('social')) await sendAutomatic()
  if (hour >= CATCH_UP_FROM && hour < CATCH_UP_UNTIL) {
    await runMorning({ knownOnly: true })
    if (hour >= ALERT_FROM && await startedToday('social')) await socialAlert()
  }
}

/** Run `job` again and again, never two at once. */
function every(ms: number, name: string, job: () => Promise<unknown>) {
  let busy = false
  setInterval(async () => {
    if (busy) return
    busy = true
    try { await job() } catch (e) { console.error(`[ticker] ${name}`, e) } finally { busy = false }
  }, ms).unref()
}

let started = false
export function startTicker(speed = 1) {
  if (started) return
  started = true
  every(MAIL_MS / speed, 'mail', () => runMailWorker())
  every(REST_MS / speed, 'jobs', rest)
}
