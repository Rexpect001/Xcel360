import prisma from '@/lib/prisma'
import { PRIORITY, queueMail } from '@/lib/mailer'
import { mailRoom } from '@/lib/mail-room'
import { rankOpportunities, profileCompleteness } from '@/lib/matching'
import { formatDate } from '@/lib/utils'
import { known } from '@/lib/opportunity-display'
import { escapeHtml } from '@/lib/security/escape-html'

// People per daily run at most. The day's email limit is usually lower, and then decides.
const DAILY_LIMIT = 500
const STATE_KEY = 'weekly_digest_state'
const BASE = process.env.NEXT_PUBLIC_APP_URL ?? 'https://thexcel360.com'

/**
 * Progress through this week's round. `lastId` is the last user id already claimed: paging by
 * id doesn't shift when people switch emails on or off (the old offset cursor skipped or
 * repeated people). An unfinished round carries on into the next week instead of restarting,
 * so everyone gets a turn even when there are more people than a week of runs can reach.
 */
interface DigestState {
  week: string
  lastId: string
  completed: boolean
}

type DigestMatch = {
  id: string
  title: string
  hostOrg: string
  country: string
  fundingType: string
  deadline: Date | null
  score: number
  reasons: string[]
}

function weekKey(date = new Date()): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const day = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  const week = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7)
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

async function readState(): Promise<DigestState> {
  const currentWeek = weekKey()
  const fresh = { week: currentWeek, lastId: '', completed: false }
  const setting = await prisma.siteSetting.findUnique({ where: { key: STATE_KEY } })
  if (!setting) return fresh
  try {
    const parsed = JSON.parse(setting.value) as Partial<DigestState>
    if (typeof parsed.lastId !== 'string') return fresh // old offset-based state
    if (parsed.week === currentWeek) return parsed as DigestState
    // New week: start over only if last week's round finished
    return parsed.completed ? fresh : { week: currentWeek, lastId: parsed.lastId, completed: false }
  } catch {
    return fresh
  }
}

async function writeState(state: DigestState) {
  await prisma.siteSetting.upsert({
    where: { key: STATE_KEY },
    update: { value: JSON.stringify(state) },
    create: { key: STATE_KEY, value: JSON.stringify(state) },
  })
}

function digestHtml(name: string, matches: DigestMatch[], completeness: number): string {
  const items = matches.map((opp) => {
    const url = `${BASE}/opportunities/${opp.id}`
    return `
      <tr>
        <td style="padding:18px 0;border-bottom:1px solid #e5e7eb;">
          <a href="${url}" style="font-size:16px;font-weight:700;color:#002b5c;text-decoration:none;">${escapeHtml(opp.title)}</a>
          <p style="margin:6px 0;color:#4b5563;font-size:14px;line-height:1.5;">${[opp.hostOrg, opp.country, opp.fundingType].map(known).filter(Boolean).map(escapeHtml).join(' • ')}</p>
          <p style="margin:0;color:#64748b;font-size:13px;">Deadline: ${escapeHtml(formatDate(opp.deadline))} | Match: ${opp.score}% | ${escapeHtml(opp.reasons.join(', '))}</p>
        </td>
      </tr>`
  }).join('')

  const profileNote = completeness < 100
    ? `<p style="background:#eef5fc;border:1px solid #b9d4fd;color:#163b67;padding:12px 14px;border-radius:10px;font-size:13px;">Your profile is ${completeness}% complete. Add your study level, countries, and fields to improve next week's matches.</p>`
    : ''

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:Inter,Segoe UI,Arial,sans-serif;">
  <div style="max-width:620px;margin:32px auto;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e5e7eb;">
    <div style="background:linear-gradient(135deg,#002b5c,#005fc9);padding:30px 34px;">
      <h1 style="margin:0;color:#ffffff;font-size:23px;">Your Xcel360 opportunity matches</h1>
      <p style="margin:8px 0 0;color:#dbeafe;font-size:14px;">A quick weekly roundup based on your profile.</p>
    </div>
    <div style="padding:30px 34px;">
      <p style="margin:0 0 18px;color:#374151;font-size:15px;line-height:1.6;">Hi ${escapeHtml(name || 'there')}, here are the strongest opportunities we found for you this week.</p>
      ${profileNote}
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin-top:10px;">${items}</table>
      <div style="text-align:center;margin-top:28px;">
        <a href="${BASE}/dashboard" style="display:inline-block;background:#004ca3;color:#ffffff;text-decoration:none;padding:13px 22px;border-radius:11px;font-weight:700;font-size:14px;">Open my dashboard</a>
      </div>
    </div>
  </div>
</body></html>`
}

/**
 * One daily slice of the weekly digest: as many people as the day's email limit leaves room for
 * after everything already waiting. The rest get their turn on the following days.
 */
export async function sendWeeklyDigestBatch(max = DAILY_LIMIT) {
  if (!process.env.RESEND_API_KEY) {
    return { ok: false, reason: 'RESEND_API_KEY is not configured', processed: 0 }
  }

  const state = await readState()
  if (state.completed) return { ok: true, week: state.week, processed: 0, completed: true }
  const limit = Math.min(max, DAILY_LIMIT, await mailRoom(PRIORITY.digest))
  if (limit <= 0) return { ok: true, week: state.week, processed: 0, completed: false, waiting: 'no room in today’s email limit' }

  const where = { status: 'ACTIVE' as const, profile: { notifyEmail: true }, ...(state.lastId && { id: { gt: state.lastId } }) }
  const users = await prisma.user.findMany({
    where,
    orderBy: { id: 'asc' },
    take: limit,
    select: {
      id: true,
      email: true,
      name: true,
      profile: {
        select: {
          level: true, targetCountries: true, targetFields: true, courseOfStudy: true, department: true,
          degree: true, graduationYear: true,
          // Eligibility, so the digest doesn't suggest listings the student can't apply for
          nationality: true, birthYear: true, degreeClass: true, cgpa: true, cgpaScale: true, workYears: true, gender: true, fundingNeed: true,
        },
      },
    },
  })

  const completed = users.length < limit
  const save = () => writeState({ week: state.week, lastId: users.at(-1)?.id ?? state.lastId, completed })
  if (!users.length) {
    await save()
    return { ok: true, week: state.week, processed: 0, completed }
  }

  const opportunities = await prisma.opportunity.findMany({
    where: { status: 'OPEN', deadline: { gt: new Date() }, category: 'SCHOLARSHIP' },
    orderBy: [{ featured: 'desc' }, { deadline: 'asc' }],
    take: 80,
  })

  const mails = users
    .map((u) => ({ user: u, matches: rankOpportunities(opportunities, u.profile, 6) }))
    .filter((m) => m.matches.length > 0)
    .map(({ user, matches }) => ({
      to: user.email,
      subject: 'Your weekly Xcel360 scholarship matches',
      html: digestHtml(user.name ?? '', matches, profileCompleteness(user.profile)),
      dedupeKey: `digest:${state.week}:${user.id}`,
    }))
  // Saved before the progress: a run cut off here is repeated, and the keys stop anyone getting two
  const queued = await queueMail(mails, { priority: PRIORITY.digest, keepHours: 72, bulk: true })
  await save()
  return { ok: true, week: state.week, processed: users.length, queued, completed }
}
