import { createHmac, timingSafeEqual } from 'crypto'
import { Resend } from 'resend'
import prisma from '@/lib/prisma'
import { sendchampOne, parseFromString } from '@/lib/sendchamp'
import { feedbackLinkFiller } from '@/lib/event-feedback-key'
import { loadGraphAttachments, isPersonal, microsoftProblem, microsoftSender, sendFromMailbox, MICROSOFT_DAILY_LIMIT, MICROSOFT_GAP_MS } from '@/lib/graph-mail'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://thexcel360.com'

// ── Unsubscribe token ─────────────────────────────────────────────────────────

export function unsubscribeToken(email: string): string {
  // No fallback: a guessable default would let anyone unsubscribe anyone
  const secret = process.env.NEXTAUTH_SECRET
  if (!secret) throw new Error('NEXTAUTH_SECRET is not configured')
  return createHmac('sha256', secret).update(email.toLowerCase()).digest('hex')
}

export function validUnsubscribeToken(email: string, token: string): boolean {
  const expected = Buffer.from(unsubscribeToken(email))
  const given = Buffer.from(token)
  return given.length === expected.length && timingSafeEqual(given, expected)
}

/** The page link in the footer (shows a confirmation). */
export function unsubscribeUrl(email: string): string {
  return `${APP_URL}/unsubscribe?email=${encodeURIComponent(email)}&token=${unsubscribeToken(email)}`
}

/** The List-Unsubscribe header target: mail apps POST here for one-click unsubscribe (RFC 8058). */
export function unsubscribeApiUrl(email: string): string {
  return `${APP_URL}/api/unsubscribe?email=${encodeURIComponent(email)}&token=${unsubscribeToken(email)}`
}

export function injectUnsubscribeFooter(html: string, email: string): string {
  const footer = `
<div style="margin-top:32px;padding-top:16px;border-top:1px solid #e5e7eb;font-family:sans-serif;font-size:12px;color:#9ca3af;text-align:center;">
  You're receiving this because you signed up at Xcel360.&nbsp;
  <a href="${unsubscribeUrl(email)}" style="color:#6b7280;text-decoration:underline;">Unsubscribe</a>
</div>`
  return html.includes('</body>')
    ? html.replace('</body>', `${footer}</body>`)
    : html + footer
}

export function injectUnsubscribePlainFooter(text: string, email: string): string {
  return text + `\n\n────────────────────────────────────\nTo unsubscribe: ${unsubscribeUrl(email)}`
}

// ── First-name personalisation ───────────────────────────────────────────────

/**
 * Builds a map of email → firstName for a list of recipient addresses.
 * Checks User table first, then EventRegistration as a fallback for
 * people who registered for events but never created a full account.
 * Falls back to "Scholar" when no name can be found.
 */
export async function buildFirstNameMap(emails: string[]): Promise<Map<string, string>> {
  const db = prisma as any
  const lower = emails.map(e => e.toLowerCase())
  const map = new Map<string, string>()

  // Pull from User table
  const users = await prisma.user.findMany({
    where: { email: { in: lower } },
    select: { email: true, name: true },
  })
  for (const u of users) {
    if (u.name) map.set(u.email.toLowerCase(), u.name.trim().split(/\s+/)[0])
  }

  // Fill gaps from Contacts master list
  const missing1 = lower.filter(e => !map.has(e))
  if (missing1.length) {
    const contacts = await db.contact.findMany({
      where: { email: { in: missing1 } },
      select: { email: true, name: true },
    })
    for (const c of contacts) {
      if (c.name && !map.has(c.email)) {
        map.set(c.email, c.name.trim().split(/\s+/)[0])
      }
    }
  }

  // Fill remaining gaps from EventRegistration
  const missing2 = lower.filter(e => !map.has(e))
  if (missing2.length) {
    const regs = await db.eventRegistration.findMany({
      where: { email: { in: missing2 } },
      select: { email: true, fullName: true },
      distinct: ['email'],
    })
    for (const r of regs) {
      if (r.fullName && !map.has(r.email.toLowerCase())) {
        map.set(r.email.toLowerCase(), r.fullName.trim().split(/\s+/)[0])
      }
    }
  }

  return map
}

/** Replace [First Name] in htmlBody with the recipient's actual first name. */
export function personalize(body: string, email: string, firstNameMap: Map<string, string>, format: 'html' | 'text' = 'html'): string {
  const name = firstNameMap.get(email.toLowerCase()) ?? 'Scholar'
  // People choose their own names, so in HTML they must be escaped. A replacer function
  // also stops "$&" in a name being read as a replacement pattern.
  return body.replace(/\[First Name\]/gi, () => (format === 'html' ? escapeHtml(name) : name))
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

/** Plain text as simple HTML paragraphs, so text-only campaigns still have a preview. */
export function textToHtml(text: string): string {
  return text.trim().split(/\n{2,}/).map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br/>')}</p>`).join('\n')
}

// ── Unsubscribe check ────────────────────────────────────────────────────────

export async function filterUnsubscribed(emails: string[]): Promise<string[]> {
  const db = prisma as any
  const unsubs = await db.emailUnsubscribe.findMany({
    where: { email: { in: emails.map(e => e.toLowerCase()) } },
    select: { email: true },
  })
  const set = new Set(unsubs.map((u: any) => u.email))
  return emails.filter(e => !set.has(e.toLowerCase()))
}

// ── Attachment fetching ──────────────────────────────────────────────────────

export type AttachmentMeta = { filename: string; url: string; contentType: string; size: number }

export async function buildResendAttachments(attachments: AttachmentMeta[]) {
  if (!attachments.length) return undefined
  return Promise.all(
    attachments.map(async (a) => {
      const res = await fetch(a.url)
      const buf = await res.arrayBuffer()
      return { filename: a.filename, content: Buffer.from(buf).toString('base64') }
    })
  )
}

// ── Per-recipient log ────────────────────────────────────────────────────────

export async function logEmailBatch(
  campaignId: string,
  recipients: string[],
  status: 'SENT' | 'FAILED',
  error?: string
) {
  const db = prisma as any
  await db.emailLog.createMany({
    data: recipients.map(to => ({ campaignId, to, status, error: error ?? null })),
    skipDuplicates: true,
  })
}

// ── Centralized, resumable campaign sender ─────────────────────────────────────
//
// The single source of truth for delivering a campaign. It walks `recipients`
// from a durable position cursor (campaign.sentCount), sending in chunks and
// persisting the cursor after EVERY chunk. If the serverless function times out
// mid-send, progress is saved  -  a later Resume or cron run continues exactly
// where it stopped, so no recipient is ever sent to twice and none are skipped.

const FROM = process.env.EMAIL_FROM ?? 'Xcel360 <noreply@thexcel360.com>'
const RESEND_CHUNK = 100
/** Errors that mean "not now" rather than "bad email": nothing was sent, so these people are tried again later. */
const RESEND_TRY_LATER = ['daily_quota_exceeded', 'monthly_quota_exceeded', 'rate_limit_exceeded']

/** Emails a day through Resend. 100 on the free plan; set RESEND_DAILY_LIMIT after upgrading. */
export function resendDailyLimit(): number {
  const n = Math.floor(Number(process.env.RESEND_DAILY_LIMIT))
  return n > 0 ? n : 100
}
const SENDCHAMP_CHUNK = 10
/** About 50 seconds of sending at Microsoft's pace. Bigger sends repeat this in the background (mailbox-worker.ts). */
const MICROSOFT_PER_RUN = 24
/** This many refusals in a row stops a mailbox campaign, before Microsoft blocks the mailbox. */
const MICROSOFT_MAX_REFUSALS = 5
const TIME_BUDGET_MS = 50_000 // stay safely under the 60s function limit

function parseJsonArr(v: string | null | undefined): string[] {
  try { const a = JSON.parse(v ?? '[]'); return Array.isArray(a) ? a : [] } catch { return [] }
}

export interface CampaignSendResult {
  sent: number; failed: number; cursor: number; total: number; completed: boolean; status: string
  /** Why it stopped early, in words for the admin */
  paused?: string
  /** Another run is already sending this campaign */
  lostClaim?: boolean
}

export async function runCampaignSend(campaignId: string, opts: { restart?: boolean } = {}): Promise<CampaignSendResult> {
  const db = prisma as any
  const started = Date.now()
  const campaign = await db.emailCampaign.findUnique({ where: { id: campaignId } })
  if (!campaign) throw new Error('Campaign not found')

  const provider: string = campaign.provider ?? 'resend'
  if (provider === 'resend' && !process.env.RESEND_API_KEY) throw new Error('RESEND_API_KEY not configured')
  if (provider === 'sendchamp' && !process.env.SENDCHAMP_API_KEY?.trim()) throw new Error('SENDCHAMP_API_KEY not configured')
  if (provider === 'sendchamp' && !campaign.textBody?.trim()) throw new Error('Plain text body is required for SendChamp')

  const recipients: string[] = parseJsonArr(campaign.recipients)
  if (provider === 'microsoft') {
    if (!microsoftSender()) throw new Error('The Microsoft mailbox is not configured')
    const problem = microsoftProblem(recipients.length, parseJsonArr(campaign.ccRecipients).length + parseJsonArr(campaign.bccRecipients).length, parseJsonArr(campaign.attachments) as any)
    if (problem) throw new Error(problem)
  }
  const total = recipients.length

  let start = campaign.sentCount ?? 0
  if (opts.restart) {
    start = 0
    await db.emailCampaign.update({ where: { id: campaignId }, data: { sentCount: 0, status: 'SENDING' } })
  } else if (campaign.status !== 'SENDING') {
    await db.emailCampaign.update({ where: { id: campaignId }, data: { status: 'SENDING' } })
  }

  // Resend free plan is limited per day; SendChamp processes as far as the time
  // budget allows this run (the loop also bails on the budget below).
  let paused: string | undefined
  let dayLeft = Infinity
  if (provider === 'microsoft') {
    const mine = await db.emailCampaign.findMany({ where: { provider: 'microsoft' }, select: { id: true } })
    const lastDay = await db.emailLog.count({ where: { campaignId: { in: mine.map((c: any) => c.id) }, status: 'SENT', sentAt: { gte: new Date(Date.now() - 864e5) } } })
    dayLeft = MICROSOFT_DAILY_LIMIT - lastDay
    if (dayLeft <= 0 && start < total) {
      return { sent: 0, failed: 0, cursor: start, total, completed: false, status: 'SENDING', paused: `The mailbox has sent ${MICROSOFT_DAILY_LIMIT.toLocaleString('en')} emails in 24 hours` }
    }
  }
  const cap = provider === 'microsoft' ? Math.min(MICROSOFT_PER_RUN, dayLeft) : provider === 'resend' ? Math.min(campaign.dailyLimit ?? 100, resendDailyLimit()) : total - start
  const end = Math.min(start + cap, total)
  const slice = recipients.slice(start, end)

  if (slice.length === 0) {
    await db.emailCampaign.update({ where: { id: campaignId }, data: { status: 'COMPLETED' } })
    return { sent: 0, failed: 0, cursor: start, total, completed: true, status: 'COMPLETED' }
  }

  // Shared per-run data
  const unsubs = await db.emailUnsubscribe.findMany({ where: { email: { in: slice.map((e) => e.toLowerCase()) } }, select: { email: true } })
  // Never email the same person twice for one campaign, e.g. when a failed one is retried from the start
  const already = await db.emailLog.findMany({ where: { campaignId, status: 'SENT', to: { in: slice } }, select: { to: true } })
  const skip = new Set<string>([...unsubs.map((u: any) => u.email), ...already.map((l: any) => l.to)].map((e: string) => e.toLowerCase()))
  const firstNameMap = await buildFirstNameMap(slice)
  const fillFeedback = await feedbackLinkFiller(campaign.htmlBody + (campaign.textBody ?? ''), slice)
  const cc = parseJsonArr(campaign.ccRecipients)
  const bcc = parseJsonArr(campaign.bccRecipients)
  const attachmentMetas = parseJsonArr(campaign.attachments) as unknown as AttachmentMeta[]
  const resendAttachments = provider === 'resend' ? await buildResendAttachments(attachmentMetas) : undefined
  const graphAttachments = provider === 'microsoft' ? await loadGraphAttachments(attachmentMetas) : []
  const resend = provider === 'resend' ? new Resend(process.env.RESEND_API_KEY!) : null
  const scFrom = provider === 'sendchamp' ? parseFromString(FROM) : null
  const personal = isPersonal(campaign.audience, total)
  // A reminder to people who registered for that event may leave the footer out: put <!--no-footer--> in the email.
  // Anything sent to a wider audience always carries it.
  const noFooter = personal || (String(campaign.audience).startsWith('event:') && campaign.htmlBody.includes('<!--no-footer-->'))
  // Resend's batch call cannot carry attachments, so those go one by one
  const CHUNK = provider === 'microsoft' || resendAttachments ? 1 : provider === 'sendchamp' ? SENDCHAMP_CHUNK : RESEND_CHUNK

  let sent = 0, failed = 0, cursor = start
  let lostClaim = false
  let refusals = 0
  // Nothing was sent to these people: give the claim back so the next run starts with them
  const giveBack = async (to: number) => {
    await db.emailCampaign.updateMany({ where: { id: campaignId, sentCount: cursor }, data: { sentCount: to } })
    cursor = to
  }

  for (let i = 0; i < slice.length; i += CHUNK) {
    const chunkPos = slice.slice(i, i + CHUNK)

    // Claim this chunk BEFORE sending: move the cursor only if nobody else has.
    // Two runs on one campaign (Send + "Resume Batch Now", or cron + a click)
    // used to read the same cursor and email the same people twice
    // (2026-12-05: 280 duplicates). Now the second run finds the cursor moved
    // and stops. A crash mid-chunk skips at most one chunk instead of repeating it.
    const claim = await db.emailCampaign.updateMany({
      where: { id: campaignId, sentCount: start + i, status: 'SENDING' }, // a cancelled campaign stops here
      data: { sentCount: start + i + chunkPos.length },
    })
    if (claim.count === 0) { lostClaim = true; break }
    cursor = start + i + chunkPos.length

    const eligible = chunkPos.filter((e) => !skip.has(e.toLowerCase()))

    if (eligible.length) {
      if (provider === 'microsoft') {
        const [to] = eligible // one at a time
        const began = Date.now()
        const body = fillFeedback(personalize(campaign.htmlBody, to, firstNameMap), to)
        const { ok, error, later } = await sendFromMailbox({ to, subject: campaign.subject, html: noFooter ? body : injectUnsubscribeFooter(body, to), cc, bcc, attachments: graphAttachments })
        if (later) { paused = error; await giveBack(start + i); break }
        if (ok) { sent++; refusals = 0 } else { failed++; refusals++ }
        await logEmailBatch(campaignId, [to], ok ? 'SENT' : 'FAILED', error)
        if (refusals >= MICROSOFT_MAX_REFUSALS) {
          paused = `Stopped after ${refusals} refusals in a row to protect the mailbox. ${error ?? ''}`.trim()
          await db.emailCampaign.updateMany({ where: { id: campaignId, status: 'SENDING' }, data: { status: 'FAILED' } })
          return { sent, failed, cursor, total, completed: false, status: 'FAILED', paused }
        }
        if (cursor < end || end < total) await new Promise((r) => setTimeout(r, Math.max(0, MICROSOFT_GAP_MS - (Date.now() - began))))
      } else if (provider === 'resend') {
        const batch = eligible.map((to) => ({
          from: FROM, to, subject: campaign.subject,
          html: injectUnsubscribeFooter(fillFeedback(personalize(campaign.htmlBody, to, firstNameMap), to), to),
          // Gmail and Yahoo expect one-click unsubscribe on bulk email
          headers: { 'List-Unsubscribe': `<${unsubscribeApiUrl(to)}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
          ...(cc.length ? { cc } : {}), ...(bcc.length ? { bcc } : {}),
        }))
        // Permissive: one refused address no longer stops the other 99
        const deliver = async () => {
          if (!resendAttachments) return resend!.batch.send(batch, { batchValidation: 'permissive' })
          await new Promise((r) => setTimeout(r, 600)) // Resend allows about 2 requests a second
          const one = await resend!.emails.send({ ...batch[0], attachments: resendAttachments })
          return { data: { data: [], errors: [] as { index: number; message: string }[] }, error: one.error }
        }
        let { data, error } = await deliver()
        if (error?.name === 'rate_limit_exceeded') {
          await new Promise((r) => setTimeout(r, 1500))
          ;({ data, error } = await deliver())
        }
        if (error && RESEND_TRY_LATER.includes(error.name)) {
          console.warn('[email] paused', campaignId, error.name)
          paused = error.name === 'rate_limit_exceeded' ? 'Resend asked us to slow down' : 'The Resend plan limit is used up for now'
          await giveBack(start + i)
          break
        }
        if (!error) {
          const refused = new Map((data?.errors ?? []).map((e) => [e.index, e.message]))
          const good = eligible.filter((_, n) => !refused.has(n))
          sent += good.length; failed += refused.size
          if (good.length) await logEmailBatch(campaignId, good, 'SENT')
          for (const [n, why] of Array.from(refused)) await logEmailBatch(campaignId, [eligible[n]], 'FAILED', why)
        }
        else { failed += eligible.length; await logEmailBatch(campaignId, eligible, 'FAILED', error.message || error.name || 'Resend failed') }
      } else {
        const results = await Promise.allSettled(eligible.map(async (to) => {
          const text = injectUnsubscribePlainFooter(fillFeedback(personalize(campaign.textBody, to, firstNameMap, 'text'), to), to)
          const toName = firstNameMap.get(to.toLowerCase()) ?? 'Scholar'
          const { ok, error } = await sendchampOne({ to, toName, from: scFrom!, subject: campaign.subject, text })
          if (!ok) throw new Error(error)
          return to
        }))
        const okList = results.flatMap((r, idx) => r.status === 'fulfilled' ? [eligible[idx]] : [])
        const badList = results.flatMap((r, idx) => r.status === 'rejected' ? [eligible[idx]] : [])
        if (okList.length) { sent += okList.length; await logEmailBatch(campaignId, okList, 'SENT') }
        if (badList.length) { failed += badList.length; await logEmailBatch(campaignId, badList, 'FAILED', 'SendChamp delivery failed') }
      }
    }

    if (Date.now() - started > TIME_BUDGET_MS) break // pause; resume/cron picks up the rest
  }

  // Another run owns the campaign now; leave its status alone
  if (lostClaim) {
    const now = await db.emailCampaign.findUnique({ where: { id: campaignId }, select: { sentCount: true, status: true } })
    return { sent, failed, cursor: now?.sentCount ?? cursor, total, completed: now?.status === 'COMPLETED', status: now?.status ?? 'SENDING', lostClaim }
  }

  const completed = cursor >= total
  // Only while still sending: a cancel that arrived during the last chunk must stick
  await db.emailCampaign.updateMany({ where: { id: campaignId, status: 'SENDING' }, data: { status: completed ? 'COMPLETED' : 'SENDING' } })
  return { sent, failed, cursor, total, completed, status: completed ? 'COMPLETED' : 'SENDING', paused }
}
