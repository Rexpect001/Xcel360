// Event feedback: the questions, and the email that asks for it. No server-only
// imports, so the form and the admin page use the same lists the API checks against.

export const RATING_WORDS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent']
export const HELPED = ['The speaker', 'The topic', 'Practical advice', 'Questions and answers', 'Meeting others']
export const AGAIN = [
  { value: 'yes', label: 'Yes' },
  { value: 'maybe', label: 'Maybe' },
  { value: 'no', label: 'No' },
] as const
export const MAX_TEXT = 2000
export const MAX_TOPIC = 200
export const MAX_NAME = 100

export const feedbackPath = (eventId: string) => `/feedback/${eventId}`

/** Swapped for each person's own key when a campaign is sent (event-feedback-key.ts). */
export const KEY_PLACEHOLDER = 'FEEDBACKKEY'
export const KEY_LINK = new RegExp(`(/feedback/([a-z0-9]+)\\?k=)${KEY_PLACEHOLDER}`, 'gi')
export const withoutFeedbackKeys = (body: string) => body.replace(KEY_LINK, '$1')

/** First name only. Some people type a phone number or email as their name; those are never shown. */
export function publicName(name: string | null | undefined): string {
  const first = (name ?? '').trim().split(/\s+/)[0]
  return !first || /[\d@]/.test(first) ? 'A participant' : first
}

export const eventDay = (date: string | Date) =>
  new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Lagos' })

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Tables and inline styles only, because mail apps drop everything else. */
export function feedbackEmail(event: { id: string; title: string; date: string | Date }, site: string) {
  const link = (rating?: number) => `${site}${feedbackPath(event.id)}?k=${KEY_PLACEHOLDER}${rating ? `&amp;r=${rating}` : ''}`
  const font = "font-family:'Segoe UI',Arial,Helvetica,sans-serif;"
  const table = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"'
  const cell = (n: number) =>
    `<td width="20%" align="center" style="padding:0 4px;">${table}><tr><td align="center" bgcolor="#eef5fc" style="background:#eef5fc;border:1px solid #b8d4f1;border-radius:10px;"><a href="${link(n)}" style="${font}display:block;padding:14px 0;font-size:20px;line-height:24px;font-weight:bold;color:#1d579a;text-decoration:none;">${n}</a></td></tr></table></td>`
  const p = `${font}font-size:16px;line-height:25px;color:#253144;margin:0 0 16px;`
  return {
    subject: `${event.title}: how was it?`,
    html: `${table} bgcolor="#f5f8fc" style="background:#f5f8fc;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;background:#ffffff;border:1px solid #dbe4ef;">
<tr><td bgcolor="#0e2643" style="background:#0e2643;padding:26px 28px;"><p style="${font}margin:0 0 6px;font-size:15px;line-height:20px;color:#cbe6fb;">Xcel360 event feedback</p><h1 style="${font}margin:0;font-size:24px;line-height:31px;font-weight:bold;color:#ffffff;">${esc(event.title)}: how was it?</h1></td></tr>
<tr><td style="padding:28px;">
<p style="${p}">Hello [First Name],</p>
<p style="${p}">Thank you for registering for our event on ${eventDay(event.date)}. If you joined us, how would you rate it? Tap a number to answer.</p>
${table} style="margin:20px 0 8px;"><tr>${[1, 2, 3, 4, 5].map(cell).join('')}</tr></table>
${table} style="margin:0 0 20px;"><tr><td align="left" style="${font}font-size:14px;line-height:20px;color:#3f4d63;">1 is poor</td><td align="right" style="${font}font-size:14px;line-height:20px;color:#3f4d63;">5 is excellent</td></tr></table>
<p style="${p}">Your rating opens a short page where you can write your own comment. It takes about a minute, and we read every answer.</p>
<p style="${p}margin-bottom:0;">Thank you,<br>The Xcel360 team</p>
</td></tr></table></td></tr></table>`,
  }
}
