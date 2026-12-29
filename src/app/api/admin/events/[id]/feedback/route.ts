export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { requireAdmin, requireRole } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { microsoftSender } from '@/lib/graph-mail'
import { feedbackEmail } from '@/lib/event-feedback'

type Ctx = { params: Promise<{ id: string }> }
const SITE = process.env.NEXT_PUBLIC_APP_URL ?? 'https://thexcel360.com'
const forbidden = () => NextResponse.json({ error: 'Forbidden' }, { status: 403 })

// GET  -  all answers for one event, or ?format=csv
export async function GET(req: NextRequest, props: Ctx) {
  const { id } = await props.params
  try { await requireAdmin('/events') } catch { return forbidden() }

  const event = await prisma.event.findUnique({
    where: { id }, select: { id: true, title: true, date: true, published: true, _count: { select: { registrations: true } } },
  })
  if (!event) return NextResponse.json({ error: 'Event not found' }, { status: 404 })
  const feedback = await prisma.eventFeedback.findMany({
    where: { eventId: id }, orderBy: { createdAt: 'desc' }, include: { registration: { select: { email: true } } },
  })

  if (req.nextUrl.searchParams.get('format') === 'csv') {
    // A leading apostrophe stops Excel from running an answer that starts like a formula
    const cell = (v: unknown) => `"${String(v ?? '').replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`
    const rows = [
      ['Date', 'Name', 'Email', 'Rating', 'What helped', 'Comment', 'What to do better', 'Would come again', 'Next topic', 'May share'],
      ...feedback.map((f) => [f.createdAt.toISOString(), f.name, f.registration?.email, f.rating, f.helped.join('; '), f.comment, f.improve, f.again, f.topic, f.mayShare ? 'yes' : 'no']),
    ]
    return new NextResponse('\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n'), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="feedback-${event.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.csv"`,
      },
    })
  }
  return NextResponse.json({ event, feedback, site: SITE, email: feedbackEmail(event, SITE) })
}

// POST  -  save the "how was it" email as a draft. Nothing is sent from here.
export async function POST(_req: NextRequest, props: Ctx) {
  const { id } = await props.params
  try { await requireRole('ADMIN') } catch { return NextResponse.json({ error: 'Only a full admin can prepare emails.' }, { status: 403 }) }

  const event = await prisma.event.findUnique({ where: { id }, select: { id: true, title: true, date: true, published: true } })
  if (!event) return NextResponse.json({ error: 'Event not found' }, { status: 404 })
  if (!event.published) return NextResponse.json({ error: 'Publish the event first, or the links in the email will not open.' }, { status: 400 })

  const { subject, html } = feedbackEmail(event, SITE)
  const audience = `event:${id}`
  // A second click opens the same draft instead of making another
  const old = await prisma.emailCampaign.findFirst({ where: { status: 'DRAFT', audience, subject }, select: { id: true } })
  if (old) return NextResponse.json({ ok: true, existing: true })
  const people = await prisma.eventRegistration.findMany({ where: { eventId: id }, distinct: ['email'], select: { email: true } })
  const recipients = Array.from(new Set(people.map((p) => p.email.toLowerCase().trim())))
  await prisma.emailCampaign.create({
    data: {
      subject, htmlBody: html, audience, status: 'DRAFT', provider: microsoftSender() ? 'microsoft' : 'resend',
      recipients: JSON.stringify(recipients), totalCount: recipients.length,
    },
  })
  return NextResponse.json({ ok: true })
}

// PATCH  -  show a comment on the event page, or take it off
export async function PATCH(req: NextRequest, props: Ctx) {
  const { id } = await props.params
  try { await requireAdmin('/events') } catch { return forbidden() }
  const { feedbackId, featured } = await req.json().catch(() => ({}))
  const { count } = await prisma.eventFeedback.updateMany({
    // Only comments the person agreed to share can be switched on
    where: { id: String(feedbackId), eventId: id, ...(featured ? { mayShare: true, comment: { not: null } } : {}) },
    data: { featured: featured === true },
  })
  if (!count) return NextResponse.json({ error: 'This comment cannot be shown. Refresh to see the latest.' }, { status: 409 })
  revalidatePath(`/events/${id}`)
  return NextResponse.json({ ok: true })
}

export async function DELETE(req: NextRequest, props: Ctx) {
  const { id } = await props.params
  try { await requireAdmin('/events') } catch { return forbidden() }
  const { feedbackId } = await req.json().catch(() => ({}))
  await prisma.eventFeedback.deleteMany({ where: { id: String(feedbackId), eventId: id } })
  revalidatePath(`/events/${id}`)
  return NextResponse.json({ ok: true })
}
