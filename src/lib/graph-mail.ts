import type { AttachmentMeta } from '@/lib/email-utils'

/**
 * Emails from the founder's Microsoft 365 mailbox, through Microsoft Graph.
 * Microsoft allows 10,000 recipients a day and 30 messages a minute for one mailbox, and can
 * block a mailbox that gets many bounces or spam reports. The owner chose to use it for group
 * email too (Dec 2026), so group sends are paced, capped, carry an unsubscribe link and stop
 * by themselves when Microsoft keeps refusing (see runCampaignSend).
 * Set up with scripts/setup-microsoft-mailbox.ps1, which limits the app to this one mailbox.
 */
/** Up to this many typed-in people counts as a personal email: no unsubscribe footer. */
export const PERSONAL_MAX = 20
/** Recipients in any 24 hours. Leaves room for the owner's own mail under Microsoft's 10,000. */
export const MICROSOFT_DAILY_LIMIT = 9500
export const isPersonal = (audience: string, recipients: number) => audience === 'none' && recipients <= PERSONAL_MAX
/** Graph takes attachments this way only while the whole request is under 4 MB (base64 adds a third). */
const MAX_ATTACHMENT_BYTES = 2.5 * 1024 * 1024
/** Exchange Online allows 30 messages a minute per mailbox. */
export const MICROSOFT_GAP_MS = 2100

function config() {
  const tenant = process.env.MICROSOFT_MAIL_TENANT_ID?.trim()
  const clientId = process.env.MICROSOFT_MAIL_CLIENT_ID?.trim()
  const secret = process.env.MICROSOFT_MAIL_CLIENT_SECRET?.trim()
  const sender = process.env.MICROSOFT_MAIL_SENDER?.trim()
  return tenant && clientId && secret && sender ? { tenant, clientId, secret, sender } : null
}

/** The mailbox address when everything is set, otherwise null. */
export const microsoftSender = (): string | null => config()?.sender ?? null

/** Why this email cannot go from the mailbox, or null when it can. */
export function microsoftProblem(recipients: number, copies: number, attachments: { size?: number }[]): string | null {
  // Everyone gets their own email, so each CC address would receive one copy per person
  if (copies > 0 && recipients > PERSONAL_MAX) return `Remove the CC and BCC addresses. They work for up to ${PERSONAL_MAX} people.`
  if (copies > PERSONAL_MAX) return `Add at most ${PERSONAL_MAX} CC and BCC addresses.`
  if (attachments.reduce((n, a) => n + (Number(a.size) || 0), 0) > MAX_ATTACHMENT_BYTES) return 'Attachments from your Microsoft mailbox can be 2.5 MB in total. Share a link instead.'
  return null
}

let token: { value: string; expires: number } | null = null

async function getToken(c: NonNullable<ReturnType<typeof config>>): Promise<string> {
  if (token && token.expires > Date.now()) return token.value
  const res = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(c.tenant)}/oauth2/v2.0/token`, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: c.clientId, client_secret: c.secret, scope: 'https://graph.microsoft.com/.default' }),
    signal: AbortSignal.timeout(15_000),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.access_token) {
    console.error('[graph-mail] sign-in failed', res.status, data.error, data.error_codes)
    // 7000222 = the app's secret has run out; they last a year
    throw new Error(data.error_codes?.includes(7000222) ? 'The Microsoft mailbox key has expired. Run the setup script again.' : 'Microsoft did not accept the mailbox sign-in')
  }
  token = { value: data.access_token, expires: Date.now() + (Number(data.expires_in) - 300) * 1000 }
  return token.value
}

const address = (a: string) => ({ emailAddress: { address: a } })

export interface GraphAttachment { filename: string; content: string; contentType: string }

/** Download attachments once per send, as base64. */
export function loadGraphAttachments(list: AttachmentMeta[]): Promise<GraphAttachment[]> {
  return Promise.all(list.map(async (a) => {
    const res = await fetch(a.url)
    if (!res.ok) throw new Error(`Could not read the attachment ${a.filename}`)
    return { filename: a.filename, contentType: a.contentType, content: Buffer.from(await res.arrayBuffer()).toString('base64') }
  }))
}

/** Send one email from the mailbox. It also appears in the mailbox's Sent Items. */
export async function sendFromMailbox(mail: {
  to: string; subject: string; html: string; cc?: string[]; bcc?: string[]; attachments?: GraphAttachment[]
}): Promise<{ ok: boolean; error?: string; /** Not sent, and worth trying again later */ later?: boolean }> {
  const c = config()
  if (!c) return { ok: false, error: 'The Microsoft mailbox is not set up' }
  const body = JSON.stringify({
    message: {
      subject: mail.subject,
      body: { contentType: 'HTML', content: mail.html },
      toRecipients: [address(mail.to)],
      ccRecipients: (mail.cc ?? []).map(address),
      bccRecipients: (mail.bcc ?? []).map(address),
      attachments: (mail.attachments ?? []).map((a) => ({
        '@odata.type': '#microsoft.graph.fileAttachment', name: a.filename, contentType: a.contentType || 'application/octet-stream', contentBytes: a.content,
      })),
    },
    saveToSentItems: true,
  })
  let bearer: string
  try { bearer = await getToken(c) } catch (e) { return { ok: false, later: true, error: e instanceof Error ? e.message : 'Could not reach Microsoft' } }
  try {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(c.sender)}/sendMail`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
        body,
        signal: AbortSignal.timeout(20_000),
      })
      if (res.ok) return { ok: true }
      // Asked to slow down: wait once if it is short. Nothing was sent, so this cannot send twice.
      const wait = Number(res.headers.get('retry-after')) || 5
      if (res.status === 429 && attempt === 0 && wait <= 10) { await new Promise((r) => setTimeout(r, wait * 1000)); continue }
      const data = await res.json().catch(() => ({}))
      if (res.status === 401) token = null
      const why = data?.error?.message || data?.error?.code || `Microsoft error ${res.status}`
      return { ok: false, later: [401, 403, 429].includes(res.status), error: res.status === 403 ? `This app may not send from ${c.sender} yet. A new setup can take up to 2 hours. (${why})` : why }
    }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Could not reach Microsoft' }
  }
}
