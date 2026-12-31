import { PRIORITY, sendMail } from '@/lib/mailer'
import { escapeHtml } from '@/lib/security/escape-html'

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

export interface MatchItem { id: string; title: string; hostOrg: string; country: string; score: number; reasons: string[] }

/** One email a morning with everything new that fits the student, however many listings were posted. */
export function newMatchesMail({ to, name, items, more }: { to: string; name: string; items: MatchItem[]; more: number }) {
  const one = items.length === 1 && !more
  const total = items.length + more
  const cards = items.map((o) => `
      <div style="background:#eff6ff;border-left:4px solid #004ca3;border-radius:8px;padding:16px 20px;margin-bottom:14px;">
        <a href="${APP_URL}/opportunities/${o.id}" style="font-size:15px;font-weight:600;color:#004ca3;text-decoration:none;">${escapeHtml(o.title)}</a>
        <p style="margin:4px 0 0 0;font-size:13px;color:#4b5563;">${escapeHtml(o.hostOrg)} · ${escapeHtml(o.country)}</p>
        <p style="margin:8px 0 0 0;font-size:13px;color:#047857;"><strong>${o.score}% match</strong>${o.reasons.length ? ` · ${escapeHtml(o.reasons.join(', '))}` : ''}</p>
      </div>`).join('')
  return {
    to,
    subject: one ? `${items[0].score}% match: ${items[0].title}` : `${total} new opportunities match your profile`,
    html: `<!DOCTYPE html>
<html><head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:'Segoe UI',Arial,sans-serif;">
  <div style="max-width:560px;margin:40px auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.06);">
    <div style="background:linear-gradient(135deg,#004ca3,#005fc9);padding:32px 40px;">
      <h1 style="color:#fff;margin:0;font-size:22px;font-weight:700;">Xcel360</h1>
    </div>
    <div style="padding:40px;">
      <h2 style="color:#111827;margin:0 0 12px 0;font-size:22px;font-weight:700;">Hi ${escapeHtml(name)}, ${one ? "this one's for you" : 'these are for you'}</h2>
      <p style="color:#374151;font-size:15px;line-height:1.6;margin:0 0 24px 0;">${one ? 'A new opportunity that fits your profile was just posted.' : `${total} new opportunities that fit your profile were just posted.`} Check the details and apply before the deadline.</p>${cards}
      <a href="${APP_URL}${one ? `/opportunities/${items[0].id}` : '/dashboard'}" style="display:inline-block;margin-top:14px;background:linear-gradient(135deg,#004ca3,#005fc9);color:#fff;padding:12px 24px;border-radius:10px;text-decoration:none;font-weight:600;font-size:14px;">${one ? 'View opportunity' : more ? `See all ${total}` : 'Open my dashboard'}</a>
    </div>
    <div style="background:#f8fafc;padding:20px 40px;border-top:1px solid #f1f5f9;">
      <p style="color:#6b7280;font-size:12px;margin:0;">The Xcel360 Team · <a href="${APP_URL}/dashboard/profile" style="color:#6b7280;">Change what we email you</a></p>
    </div>
  </div>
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
