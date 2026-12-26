import type { AttachmentMeta } from '@/lib/email-utils'

/**
 * Personal emails from the founder's Microsoft 365 mailbox, through Microsoft Graph.
 * For a handful of people at a time only: Exchange Online is not a bulk sender, and a
 * blocked mailbox could not send any mail at all. Bulk email goes through Resend.
 * Set up with scripts/setup-microsoft-mailbox.ps1, which limits the app to this one mailbox.
 */
export const MICROSOFT_MAX_RECIPIENTS = 20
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
export function microsoftProblem(audience: string, recipients: number, copies: number, attachments: { size?: number }[]): string | null {
  if (audience !== 'none') return 'Your Microsoft mailbox sends only to people you type in. Use Resend for groups.'
  if (recipients > MICROSOFT_MAX_RECIPIENTS) return `Your Microsoft mailbox can send to ${MICROSOFT_MAX_RECIPIENTS} people at a time. Use Resend for more.`
  if (copies > MICROSOFT_MAX_RECIPIENTS) return `Add at most ${MICROSOFT_MAX_RECIPIENTS} CC and BCC addresses.`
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
}): Promise<{ ok: boolean; error?: string }> {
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
  try {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(c.sender)}/sendMail`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${await getToken(c)}`, 'Content-Type': 'application/json' },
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
      return { ok: false, error: res.status === 403 ? `This app may not send from ${c.sender} yet. A new setup can take up to 2 hours. (${why})` : why }
    }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Could not reach Microsoft' }
  }
}
