import { PRIORITY, sendMail } from '@/lib/mailer'
import { escapeHtml } from '@/lib/security/escape-html'
import { categoryMeta, deadlineInfo } from '@/lib/opportunity-display'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://thexcel360.com'

// Escape HTML then linkify URLs and preserve line breaks for plain-text blocks.
function renderMeetingDetails(raw: string): string {
  const esc = raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
  return esc
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#004ca3;word-break:break-all;">$1</a>')
    .replace(/\n/g, '<br>')
}

export async function sendRegistrationConfirmation({
  to,
  fullName,
  eventTitle,
  eventDate,
  meetingDetails,
}: {
  to: string
  fullName: string
  eventTitle: string
  eventDate: Date
  meetingDetails?: string | null
}) {
  const dateStr = new Date(eventDate).toLocaleDateString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  })

  const meetingBlock = meetingDetails?.trim()
    ? `<div style="background:#eef5ff;border:1px solid #b9d4fd;border-radius:10px;padding:16px 20px;margin-bottom:24px;">
        <p style="margin:0 0 8px 0;font-size:13px;font-weight:700;color:#004ca3;text-transform:uppercase;letter-spacing:0.05em;">Joining Details</p>
        <p style="margin:0;font-size:14px;line-height:1.7;color:#374151;">${renderMeetingDetails(meetingDetails.trim())}</p>
      </div>`
    : ''

  await sendMail({
    to,
    subject: `You're registered for ${eventTitle}!`,
    html: `<!DOCTYPE html>
<html><head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:'Segoe UI',Arial,sans-serif;">
  <div style="max-width:560px;margin:40px auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.06);">
    <div style="background:linear-gradient(135deg,#004ca3,#005fc9);padding:32px 40px;">
      <h1 style="color:#fff;margin:0;font-size:22px;font-weight:700;">Xcel360</h1>
    </div>
    <div style="padding:40px;">
      <p style="color:#6b7280;font-size:14px;margin:0 0 8px 0;">Registration Confirmed</p>
      <h2 style="color:#111827;margin:0 0 24px 0;font-size:24px;font-weight:700;">You're in, ${escapeHtml(fullName)}!</h2>
      <div style="background:#eff6ff;border-left:4px solid #004ca3;border-radius:8px;padding:16px 20px;margin-bottom:24px;">
        <p style="margin:0;font-size:15px;font-weight:600;color:#004ca3;">${escapeHtml(eventTitle)}</p>
        <p style="margin:4px 0 0 0;font-size:13px;color:#005fc9;">${dateStr}</p>
      </div>
      ${meetingBlock}
      <p style="color:#374151;font-size:15px;line-height:1.6;margin:0 0 28px 0;">
        ${meetingBlock
          ? 'Your registration is confirmed. Save the joining details above  -  we look forward to seeing you there.'
          : "Your registration has been received. We'll send joining details closer to the event date."}
      </p>
      <a href="${APP_URL}/events" style="display:inline-block;background:linear-gradient(135deg,#004ca3,#005fc9);color:#fff;padding:12px 24px;border-radius:10px;text-decoration:none;font-weight:600;font-size:14px;">View All Events</a>
    </div>
    <div style="background:#f8fafc;padding:20px 40px;border-top:1px solid #f1f5f9;">
      <p style="color:#9ca3af;font-size:12px;margin:0;">Warm regards, <strong>The Xcel360 Team</strong></p>
    </div>
  </div>
</body></html>`,
  }, { priority: PRIORITY.notice, keepHours: 72 })
}

/** Queued by the daily reminders. */
export function deadlineReminderMail({
  to,
  name,
  opportunityTitle,
  opportunityId,
  daysLeft,
}: {
  to: string
  name: string
  opportunityTitle: string
  opportunityId: string
  daysLeft: number
}) {
  const urgency = daysLeft <= 7 ? '#dc2626' : '#2266b1'
  const label = daysLeft === 1 ? 'tomorrow' : `in ${daysLeft} days`

  return {
    to,
    subject: `Deadline ${label}: ${opportunityTitle}`,
    html: `<!DOCTYPE html>
<html><head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:'Segoe UI',Arial,sans-serif;">
  <div style="max-width:560px;margin:40px auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.06);">
    <div style="background:linear-gradient(135deg,#004ca3,#005fc9);padding:32px 40px;">
      <h1 style="color:#fff;margin:0;font-size:22px;font-weight:700;">Xcel360</h1>
    </div>
    <div style="padding:40px;">
      <p style="color:#6b7280;font-size:14px;margin:0 0 8px 0;">Deadline Reminder</p>
      <h2 style="color:#111827;margin:0 0 24px 0;font-size:22px;font-weight:700;">Hi ${escapeHtml(name)}, don't miss this!</h2>
      <div style="background:#fef2f2;border-left:4px solid ${urgency};border-radius:8px;padding:16px 20px;margin-bottom:24px;">
        <p style="margin:0;font-size:15px;font-weight:600;color:#111827;">${escapeHtml(opportunityTitle)}</p>
        <p style="margin:6px 0 0 0;font-size:14px;font-weight:700;color:${urgency};">Deadline closes ${label}</p>
      </div>
      <p style="color:#374151;font-size:15px;line-height:1.6;margin:0 0 28px 0;">You saved this opportunity  -  make sure you submit before it closes.</p>
      <a href="${APP_URL}/opportunities/${opportunityId}" style="display:inline-block;background:linear-gradient(135deg,#004ca3,#005fc9);color:#fff;padding:12px 24px;border-radius:10px;text-decoration:none;font-weight:600;font-size:14px;">View Opportunity</a>
    </div>
    <div style="background:#f8fafc;padding:20px 40px;border-top:1px solid #f1f5f9;">
      <p style="color:#9ca3af;font-size:12px;margin:0;">The Xcel360 Team · <a href="${APP_URL}/dashboard/notifications" style="color:#9ca3af;">Manage notifications</a></p>
    </div>
  </div>
</body></html>`,
  }
}

export interface MatchItem {
  id: string; title: string; hostOrg: string; country: string; category: string; fellowship: boolean
  fundingType: string; salary: string | null; deadline: Date | null; score: number; reasons: string[]
}

const FONT = "font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;"

/** One listing. The best match gets the solid button, so there is one clear first step. */
function matchCard(o: MatchItem, best: boolean): string {
  const kind = categoryMeta(o.category, o.fellowship)
  const url = `${APP_URL}${kind.href(o.id)}`
  // Imported jobs carry a made-up deadline with milliseconds; real ones are whole dates
  const real = o.deadline && o.deadline.getTime() % 1000 === 0 ? deadlineInfo(o.deadline) : null
  const facts: [string, string, string][] = [['Where', o.country, '#131c2b']]
  if (kind.key === 'SCHOLARSHIP') facts.push(['Funding', o.fundingType, '#131c2b'])
  else if (o.salary) facts.push(['Pay', o.salary, '#131c2b'])
  // No "5 days left": the email may wait a day or two for the daily limit
  const soon = !!real && real.days !== null && real.days <= 7
  if (real) facts.push(['Closes', real.date + (soon ? ', closing soon' : ''), soon ? '#b91c1c' : '#131c2b'])
  const rows = facts.filter(([, v]) => v).map(([k, v, colour]) => `
          <tr>
            <td width="76" valign="top" style="${FONT}padding:3px 0;font-size:14px;line-height:21px;color:#526279;">${k}</td>
            <td valign="top" style="${FONT}padding:3px 0;font-size:14px;line-height:21px;font-weight:600;color:${colour};">${escapeHtml(v)}</td>
          </tr>`).join('')
  const button = best ? 'background:#2266b1;border:1px solid #2266b1;color:#ffffff;' : 'background:#ffffff;border:1px solid #8ab7e6;color:#1d579a;'
  return `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 16px;border:1px solid ${best ? '#8ab7e6' : '#d8e0ea'};border-radius:14px;border-collapse:separate;">
      <tr><td style="padding:22px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>
          <td style="${FONT}font-size:13px;font-weight:600;color:#526279;">${kind.label}</td>
          <td align="right"><span style="${FONT}display:inline-block;padding:4px 11px;border-radius:20px;background:#e6f6ee;font-size:13px;font-weight:700;color:#04633f;white-space:nowrap;">${o.score}% match</span></td>
        </tr></table>
        <a href="${url}" style="${FONT}display:block;margin:10px 0 3px;font-size:19px;line-height:26px;font-weight:700;color:#163b67;text-decoration:none;">${escapeHtml(o.title)}</a>
        <p style="${FONT}margin:0 0 12px;font-size:15px;line-height:22px;color:#3f4d63;">${escapeHtml(o.hostOrg)}</p>
        <table role="presentation" cellspacing="0" cellpadding="0" border="0">${rows}</table>${o.reasons.length ? `
        <p style="${FONT}margin:12px 0 0;font-size:14px;line-height:21px;color:#04633f;">&#10003;&nbsp; ${o.reasons.map(escapeHtml).join(' &nbsp;&#10003;&nbsp; ')}</p>` : ''}
        <a href="${url}" style="${FONT}display:inline-block;margin-top:18px;padding:12px 22px;border-radius:10px;font-size:15px;font-weight:700;text-decoration:none;${button}">See details and apply</a>
      </td></tr>
    </table>`
}

/** One email a morning with everything new that fits the student, however many listings were posted. */
export function newMatchesMail({ to, name, items, more }: { to: string; name: string; items: MatchItem[]; more: number }) {
  const one = items.length === 1 && !more
  const total = items.length + more
  const first = name.trim().split(/\s+/)[0] || 'there'
  const heading = one ? `${first}, this one fits you` : `${first}, ${total} new matches for you`
  // Shown next to the subject in the inbox
  const preview = one ? `${items[0].hostOrg}, ${items[0].country}` : items.map((o) => o.title).join(' · ').slice(0, 140)
  return {
    to,
    subject: one ? `${items[0].score}% match: ${items[0].title}` : `${total} new opportunities match your profile`,
    html: `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:0;background:#eef5fc;"><!--no-footer-->
<div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(preview)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#eef5fc;"><tr><td align="center" style="padding:24px 12px;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background:#ffffff;border-radius:18px;overflow:hidden;">
    <tr><td style="background:#163b67;padding:26px 24px 28px;">
      <img src="https://thexcel360.com/brand/xcel-white.png" alt="Xcel360" height="26" style="display:block;height:26px;width:auto;border:0;${FONT}font-size:20px;font-weight:700;color:#ffffff;">
      <h1 style="${FONT}margin:24px 0 6px;font-size:26px;line-height:33px;font-weight:700;color:#ffffff;">${escapeHtml(heading)}</h1>
      <p style="${FONT}margin:0;font-size:16px;line-height:24px;color:#dbeaf8;">Just posted, and chosen from what you told us in your profile.</p>
    </td></tr>
    <tr><td style="padding:24px 24px 8px;">${items.map((o, i) => matchCard(o, i === 0)).join('')}${one ? '' : `
      <p style="${FONT}margin:4px 0 20px;text-align:center;font-size:15px;"><a href="${APP_URL}/dashboard" style="font-weight:700;color:#1d579a;">${more ? `See all ${total} on your dashboard` : 'Open my dashboard'}</a></p>`}
    </td></tr>
    <tr><td style="padding:18px 24px 24px;border-top:1px solid #edf1f6;">
      <p style="${FONT}margin:0;font-size:14px;line-height:21px;color:#526279;">Not quite right? <a href="${APP_URL}/dashboard/profile" style="font-weight:600;color:#1d579a;">Update your profile</a> for better matches, or <a href="${APP_URL}/dashboard/profile" style="font-weight:600;color:#1d579a;">change what we email you</a>.</p>
    </td></tr>
  </table>
</td></tr></table>
</body></html>`,
  }
}

/** Sent whenever credits land in a user's balance (admin gift, referral reward). */
export async function sendCreditsReceivedEmail({
  to,
  name,
  amount,
  reason,
  balance,
}: {
  to: string
  name: string
  amount: number
  reason: string
  balance: number
}) {
  await sendMail({
    to,
    subject: `You received ${amount} Xcel360 credits`,
    html: `<!DOCTYPE html>
<html><head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#f5f8fc;font-family:'Segoe UI',Arial,sans-serif;">
  <div style="max-width:560px;margin:40px auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.06);">
    <div style="background:linear-gradient(160deg,#163b67,#2266b1);padding:28px 40px;">
      <h1 style="color:#fff;margin:0;font-size:22px;font-weight:700;">Xcel360</h1>
    </div>
    <div style="padding:36px 40px;">
      <h2 style="color:#131c2b;margin:0 0 12px 0;font-size:22px;font-weight:700;">Hi ${escapeHtml(name)}, ${amount} credits are yours</h2>
      <p style="color:#2d3a4f;font-size:15px;line-height:1.6;margin:0 0 20px 0;">${escapeHtml(reason)}</p>
      <div style="background:#eef5fc;border-left:4px solid #2266b1;border-radius:8px;padding:14px 20px;margin-bottom:24px;">
        <p style="margin:0;font-size:15px;font-weight:600;color:#1d579a;">Your balance: ${balance} credits</p>
        <p style="margin:4px 0 0 0;font-size:13px;color:#3c4b62;">Use them on the CV Builder, SOP Generator and Cover Letter Builder.</p>
      </div>
      <a href="${APP_URL}/dashboard/tools" style="display:inline-block;background:#2266b1;color:#fff;padding:12px 24px;border-radius:10px;text-decoration:none;font-weight:600;font-size:14px;">Open the writing tools</a>
    </div>
    <div style="background:#f5f8fc;padding:20px 40px;border-top:1px solid #ebf1f8;">
      <p style="color:#4d5d75;font-size:12px;margin:0;">The Xcel360 Team · <a href="${APP_URL}/dashboard/notifications" style="color:#4d5d75;">Manage notifications</a></p>
    </div>
  </div>
</body></html>`,
  })
}
