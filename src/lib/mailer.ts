import { randomUUID } from 'crypto'
import { Resend } from 'resend'
import prisma from '@/lib/prisma'
import { injectUnsubscribeFooter, unsubscribeApiUrl } from '@/lib/email-utils'

const FROM = process.env.EMAIL_FROM ?? 'Xcel360 <noreply@thexcel360.com>'
const HOUR = 36e5

/** Who goes first when the daily limit is short. */
export const PRIORITY = { account: 0, notice: 1, matches: 2, digest: 3 } as const

/** sent: done. later: not now, nothing went out (limit reached). retry: a passing fault. refused: it will never work. */
export type SendResult = { state: 'sent' } | { state: 'later' | 'retry' | 'refused'; error: string; quota?: boolean }

const LATER = ['daily_quota_exceeded', 'monthly_quota_exceeded', 'rate_limit_exceeded', 'concurrent_idempotent_requests']
const REFUSED = ['validation_error', 'invalid_parameter', 'missing_required_field', 'missing_required_parameter', 'invalid_idempotency_key', 'invalid_idempotent_request', 'email_above_quota']

export interface Mail { to: string; subject: string; html: string }

/**
 * One attempt at one email. `id` stays the same for every attempt, and Resend ignores an id it has
 * already delivered (for 24 hours), so trying again after a cut-off never sends the email twice.
 */
export async function deliver(id: string, { to, subject, html }: Mail, bulk = false): Promise<SendResult> {
  const key = process.env.RESEND_API_KEY
  if (!key) return { state: 'retry', error: 'RESEND_API_KEY is not set' }
  try {
    const { error } = await new Resend(key).emails.send({
      from: FROM, to, subject, html,
      // Gmail and Yahoo require one-click unsubscribe from bulk senders
      ...(bulk && {
        // An email with its own link to the email settings leaves the footer out. The header below stays.
        html: html.includes('<!--no-footer-->') ? html : injectUnsubscribeFooter(html, to),
        headers: { 'List-Unsubscribe': `<${unsubscribeApiUrl(to)}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      }),
    }, { idempotencyKey: id })
    if (!error) return { state: 'sent' }
    const text = `${error.name}: ${error.message}`.slice(0, 300)
    if (LATER.includes(error.name)) return { state: 'later', error: text, quota: error.name.endsWith('quota_exceeded') }
    return { state: REFUSED.includes(error.name) ? 'refused' : 'retry', error: text }
  } catch (e) {
    return { state: 'retry', error: e instanceof Error ? e.message.slice(0, 300) : 'Unknown' }
  }
}

/**
 * Account mail: password resets, codes, receipts. Sent at once. If that doesn't work it is saved
 * and tried again by the mail worker until `keepHours` have passed. Throws only when it can never
 * be delivered (a wrong address, for example). Bulk mail goes through queueMail instead.
 */
export async function sendMail(mail: Mail, { keepHours = 24, priority = PRIORITY.account as number } = {}): Promise<void> {
  if (!process.env.RESEND_API_KEY) throw new Error('RESEND_API_KEY is not set')
  const id = randomUUID()
  const r = await deliver(id, mail)
  if (r.state === 'refused') throw new Error(`Email refused: ${r.error}`)
  const now = Date.now()
  const row = { id, to: mail.to, subject: mail.subject, priority, attempts: 1, expiresAt: new Date(now + keepHours * HOUR) }
  if (r.state === 'sent') {
    // Kept for the daily count only. The email has gone, so a problem here must not reach the caller.
    await prisma.mailJob.create({ data: { ...row, html: '', status: 'SENT', sentAt: new Date(now) } }).catch((e) => console.error('[mail] not counted', e))
    return
  }
  console.warn('[mail] saved to try again', r.error)
  await prisma.mailJob.create({ data: { ...row, html: mail.html, error: r.error, nextTryAt: new Date(now + (r.quota ? 15 : 1) * 60_000) } })
}

export interface QueuedMail extends Mail {
  /** The same key is never queued twice. */
  dedupeKey: string
}

/** Save emails for the mail worker (src/lib/mail-worker.ts), which sends them as the daily limit allows. Returns how many are new. */
export async function queueMail(mails: QueuedMail[], opts: { priority: number; keepHours: number; bulk: boolean }): Promise<number> {
  const expiresAt = new Date(Date.now() + opts.keepHours * HOUR)
  let added = 0
  for (let i = 0; i < mails.length; i += 100) {
    const data = mails.slice(i, i + 100).map((m) => ({ ...m, priority: opts.priority, bulk: opts.bulk, expiresAt }))
    added += (await prisma.mailJob.createMany({ data, skipDuplicates: true })).count
  }
  return added
}
