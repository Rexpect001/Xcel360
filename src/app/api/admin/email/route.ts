export const dynamic = 'force-dynamic'
export const maxDuration = 60 // allow time to send a large SendChamp batch in one request
import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { resendDailyLimit, runCampaignSend, textToHtml } from '@/lib/email-utils'
import { startMailboxWorker } from '@/lib/mailbox-worker'
import { microsoftProblem, microsoftSender, PERSONAL_MAX } from '@/lib/graph-mail'

// Resend's limit depends on the plan; SendChamp is paid with no hard cap
function maxLimit(provider: string) { return provider === 'sendchamp' ? 5000 : resendDailyLimit() }

// GET  -  campaigns list, delivery log or unsubscribed people
export async function GET(req: NextRequest) {
  try { await requireRole('ADMIN') } catch { return NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }

  const db = prisma as any
  const { searchParams } = new URL(req.url)
  const view = searchParams.get('view')

  if (view === 'log' || view === 'unsubscribed') {
    const page = Math.max(1, parseInt(searchParams.get('page') ?? '1') || 1)
    const q = searchParams.get('q')?.trim()
    const limit = 100
    const paging = { skip: (page - 1) * limit, take: limit }

    if (view === 'unsubscribed') {
      const where = q ? { email: { contains: q, mode: 'insensitive' } } : {}
      const [people, total] = await Promise.all([
        db.emailUnsubscribe.findMany({ where, orderBy: { createdAt: 'desc' }, ...paging }),
        db.emailUnsubscribe.count({ where }),
      ])
      return NextResponse.json({ people, total, page, pages: Math.ceil(total / limit) })
    }

    const status = searchParams.get('status')
    const where = {
      ...(q ? { to: { contains: q, mode: 'insensitive' } } : {}),
      ...(status === 'SENT' || status === 'FAILED' ? { status } : {}),
    }
    const [logs, total] = await Promise.all([
      db.emailLog.findMany({ where, orderBy: { sentAt: 'desc' }, ...paging }),
      db.emailLog.count({ where }),
    ])
    return NextResponse.json({ logs, total, page, pages: Math.ceil(total / limit) })
  }

  // The message and recipient lists are large; /api/admin/email/[id]?full=1 returns them for one campaign
  const [campaigns, counts] = await Promise.all([
    db.emailCampaign.findMany({
      orderBy: { updatedAt: 'desc' },
      select: { id: true, subject: true, audience: true, provider: true, status: true, totalCount: true, sentCount: true, createdAt: true, updatedAt: true },
    }),
    db.emailLog.groupBy({ by: ['campaignId', 'status'], _count: { _all: true } }),
  ])
  const count = (id: string, status: string) => counts.find((c: any) => c.campaignId === id && c.status === status)?._count._all ?? 0
  return NextResponse.json(campaigns.map((c: any) => ({ ...c, delivered: count(c.id, 'SENT'), failed: count(c.id, 'FAILED') })))
}

const emailList = (v: unknown): string[] =>
  Array.isArray(v) ? Array.from(new Set(v.filter((e): e is string => typeof e === 'string').map((e) => e.toLowerCase().trim()).filter(Boolean))) : []

// POST  -  save a draft, or send. With draftId the existing draft is updated instead of creating a copy.
export async function POST(req: NextRequest) {
  try { await requireRole('ADMIN') } catch { return NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }

  const body = await req.json().catch(() => ({}))
  const { subject, textBody = '', audience, eventId, draftId, attachments = [], isDraft = false } = body
  const provider = ['sendchamp', 'microsoft'].includes(body.provider) ? (body.provider as 'sendchamp' | 'microsoft') : 'resend'
  // SendChamp sends plain text; the HTML copy is only for the preview
  const htmlBody: string = provider === 'sendchamp' ? textToHtml(textBody) : body.htmlBody ?? ''

  if (!subject?.trim()) return NextResponse.json({ error: 'Subject is required' }, { status: 400 })
  if (!audience) return NextResponse.json({ error: 'Audience is required' }, { status: 400 })

  const manualRecipients = emailList(body.manualRecipients)
  const ccRecipients = emailList(body.ccRecipients)
  const bccRecipients = emailList(body.bccRecipients)
  const db = prisma as any
  const emails = new Set<string>()
  const add = (rows: { email: string | null }[]) => rows.forEach((r) => { const e = r.email?.toLowerCase().trim(); if (e) emails.add(e) })
  const pick = { select: { email: true } }
  if (audience === 'users' || audience === 'both') add(await prisma.user.findMany(pick))
  if (audience === 'subscribers' || audience === 'both') add(await db.emailSubscriber.findMany(pick))
  if (audience === 'contacts') add(await db.contact.findMany(pick))
  if (audience === 'event' && eventId) add(await db.eventRegistration.findMany({ where: { eventId }, ...pick }))
  manualRecipients.forEach((e) => emails.add(e))
  const recipients = Array.from(emails)

  if (!isDraft) {
    if (audience === 'event' && !eventId) return NextResponse.json({ error: 'Select an event for this audience' }, { status: 400 })
    if (!(provider === 'sendchamp' ? textBody : htmlBody).trim()) return NextResponse.json({ error: 'Email body is required' }, { status: 400 })
    if (recipients.length === 0) return NextResponse.json({ error: 'No recipients found' }, { status: 400 })
    if (provider === 'microsoft') {
      if (!microsoftSender()) return NextResponse.json({ error: 'The Microsoft mailbox is not set up yet' }, { status: 503 })
      const problem = microsoftProblem(recipients.length, ccRecipients.length + bccRecipients.length, Array.isArray(attachments) ? attachments : [])
      if (problem) return NextResponse.json({ error: problem }, { status: 400 })
    }
    // Check the provider key before anything is marked as sending
    if (provider === 'resend' && !process.env.RESEND_API_KEY) return NextResponse.json({ error: 'RESEND_API_KEY not configured' }, { status: 503 })
    if (provider === 'sendchamp' && !process.env.SENDCHAMP_API_KEY) return NextResponse.json({ error: 'SENDCHAMP_API_KEY not configured' }, { status: 503 })
  }

  const data = {
    subject: subject.trim(), htmlBody, textBody: textBody || null, provider,
    // The event is kept with the audience so a draft can be opened again with it selected
    audience: audience === 'event' && eventId ? `event:${eventId}` : audience,
    dailyLimit: Math.min(Math.max(1, Number(body.dailyLimit) || 100), maxLimit(provider)),
    recipients: JSON.stringify(recipients),
    manualRecipients: JSON.stringify(manualRecipients),
    ccRecipients: JSON.stringify(ccRecipients),
    bccRecipients: JSON.stringify(bccRecipients),
    attachments: JSON.stringify(attachments),
    totalCount: recipients.length,
    sentCount: 0,
    status: isDraft ? 'DRAFT' : 'SENDING',
  }

  let campaignId: string
  if (draftId) {
    // Only while it is still a draft, so two open tabs cannot send it twice
    const { count } = await db.emailCampaign.updateMany({ where: { id: String(draftId), status: 'DRAFT' }, data })
    if (count === 0) return NextResponse.json({ error: 'This draft was already sent or deleted. Refresh to see the latest.' }, { status: 409 })
    campaignId = String(draftId)
  } else {
    campaignId = (await db.emailCampaign.create({ data })).id
  }
  if (isDraft) return NextResponse.json({ ok: true, campaignId, status: 'DRAFT', total: recipients.length })

  if (provider === 'microsoft' && recipients.length > PERSONAL_MAX) {
    startMailboxWorker()
    return NextResponse.json({ ok: true, campaignId, total: recipients.length, sent: 0, failed: 0, remaining: recipients.length, status: 'SENDING', background: true })
  }

  // Durable, resumable send. For very large lists this returns after a time
  // budget with status SENDING; the Resume button / daily cron finishes the rest.
  try {
    const result = await runCampaignSend(campaignId)
    if (provider === 'microsoft' && result.status === 'SENDING') startMailboxWorker() // tries again by itself
    return NextResponse.json({
      ok: true, campaignId, total: result.total, sent: result.sent, failed: result.failed,
      remaining: result.total - result.cursor, status: result.status, paused: result.paused,
    })
  } catch (e) {
    console.error('[admin/email] send stopped', campaignId, e)
    return NextResponse.json({ error: 'Sending stopped part way. Open Outbox to continue it.', campaignId }, { status: 500 })
  }
}
