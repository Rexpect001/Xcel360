import { Resend } from 'resend'
import { injectUnsubscribeFooter, unsubscribeApiUrl } from '@/lib/email-utils'

const FROM = process.env.EMAIL_FROM ?? 'Xcel360 <noreply@thexcel360.com>'

function getClient(): Resend {
  const key = process.env.RESEND_API_KEY
  if (!key) throw new Error('RESEND_API_KEY is not set')
  return new Resend(key)
}

export interface MailOptions {
  to: string
  subject: string
  html: string
  /**
   * Set for bulk mail (digest, match alerts, reminders), never for account mail (password
   * reset, receipts). Adds the unsubscribe footer and the List-Unsubscribe headers Gmail and
   * Yahoo require from bulk senders, which give the one-click "Unsubscribe" button.
   */
  bulk?: boolean
}

export async function sendMail({ bulk, ...opts }: MailOptions): Promise<void> {
  const resend = getClient()
  const { error } = await resend.emails.send({
    from: FROM,
    ...opts,
    ...(bulk && {
      html: injectUnsubscribeFooter(opts.html, opts.to),
      headers: {
        'List-Unsubscribe': `<${unsubscribeApiUrl(opts.to)}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    }),
  })
  if (error) throw new Error(`Resend error: ${JSON.stringify(error)}`)
}

/**
 * Send a list of emails one at a time, about 0.6 s apart: Resend allows ~2 requests a second,
 * and firing them all at once made the extra ones fail. A failure is logged and skipped.
 * Callers usually don't await this, so a long list doesn't hold up the request (the app
 * keeps at least one replica running).
 */
export async function sendPaced<T>(items: T[], send: (item: T) => Promise<unknown>, gapMs = 600): Promise<number> {
  let sent = 0
  for (const item of items) {
    try {
      await send(item)
      sent++
    } catch (error) {
      console.error('[mail] send failed', error)
    }
    await new Promise((r) => setTimeout(r, gapMs))
  }
  return sent
}
