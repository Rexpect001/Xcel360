export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { sendRegistrationConfirmation } from '@/lib/email'
import { validateAnswer } from '@/lib/event-questions'
import { clientIp } from '@/lib/security/client-ip'
import { limitKey } from '@/lib/security/rate-limiter'

// This form is public and sends an email to the address typed in, so it is kept from
// becoming a way to mail strangers: no links or markup in the name, field length caps,
// per-address and per-email limits, and one confirmation per person per event.
const MAX_NAME = 100
const MAX_EMAIL = 254
const MAX_PHONE = 30
const MAX_ANSWER = 2000
const LINKISH = /[<>]|:\/\/|www\.|\.(com|net|org|xyz|io|ly|me|info|top|site|link|app|ru|cn|tk|ml|ga|cf|gq|co|biz|online|click|shop)\b/i

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  try {
    // Generous for a campus or office sharing one address; stops a script
    if (!(await limitKey('event-reg-ip', clientIp(req.headers), 30, 3600))) {
      return NextResponse.json({ error: 'Too many registrations from this network. Please try again later.' }, { status: 429 })
    }

    const event = await prisma.event.findUnique({
      where: { id: params.id, published: true },
    })
    if (!event) {
      return NextResponse.json({ error: 'Event not found' }, { status: 404 })
    }

    const body = await req.json().catch(() => null)
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
    }
    const fullName = str(body.fullName)
    const email = str(body.email).toLowerCase()
    const phone = str(body.phone)
    const whatsappPhone = str(body.whatsappPhone)
    const answers = body.answers

    if (!fullName || !email) {
      return NextResponse.json({ error: 'Full name and email are required' }, { status: 400 })
    }
    if (fullName.length > MAX_NAME || LINKISH.test(fullName)) {
      return NextResponse.json({ error: 'Please enter just your name.' }, { status: 400 })
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (email.length > MAX_EMAIL || !emailRegex.test(email)) {
      return NextResponse.json({ error: 'Invalid email address' }, { status: 400 })
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = prisma as any

    // Check every custom question: required ones answered, choices and scale
    // values from the question's own list. Answers to unknown ids are dropped.
    const questions: { id: string; label: string; type: string; options: string[]; required: boolean }[] =
      await db.eventQuestion.findMany({ where: { eventId: params.id }, orderBy: { sortOrder: 'asc' } })
    const given: Record<string, unknown> = answers && typeof answers === 'object' ? answers : {}
    for (const q of questions) {
      const error = validateAnswer(q, given[q.id])
      if (error) return NextResponse.json({ error }, { status: 400 })
      const v = given[q.id]
      if (typeof v === 'string' && v.length > MAX_ANSWER) {
        return NextResponse.json({ error: `Your answer to "${q.label}" is too long.` }, { status: 400 })
      }
    }

    if (!phone) {
      return NextResponse.json({ error: 'Phone number is required' }, { status: 400 })
    }
    if (phone.length > MAX_PHONE || whatsappPhone.length > MAX_PHONE) {
      return NextResponse.json({ error: 'Please check the phone number.' }, { status: 400 })
    }

    // Already registered: confirm again on screen, but don't create a second row
    // (or a second certificate later) and don't send another email.
    const existing = await db.eventRegistration.findFirst({
      where: { eventId: params.id, email },
      select: { id: true },
    })
    if (existing) {
      return NextResponse.json({ ok: true, id: existing.id, already: true }, { status: 200 })
    }

    // One email address can't be signed up to many events in a burst by someone else
    if (!(await limitKey('event-reg-email', email, 5, 86400))) {
      return NextResponse.json({ error: 'Too many registrations for this email today. Please try again tomorrow.' }, { status: 429 })
    }

    const toSave = questions
      .map((q) => ({ questionId: q.id, answer: typeof given[q.id] === 'string' ? (given[q.id] as string).trim() : '' }))
      .filter((a) => a.answer)

    // Registration and answers in one write, so a failure can't leave one without the other
    const registration = await db.eventRegistration.create({
      data: {
        eventId: params.id,
        fullName,
        email,
        phone,
        whatsappPhone: whatsappPhone || null,
        ...(toSave.length && { answers: { create: toSave } }),
      },
    })

    // Send confirmation email (non-blocking)
    sendRegistrationConfirmation({
      to: registration.email,
      fullName: registration.fullName,
      eventTitle: event.title,
      eventDate: event.date,
      meetingDetails: (event as any).meetingDetails,
    }).catch(() => {})

    return NextResponse.json({ ok: true, id: registration.id }, { status: 201 })
  } catch (err) {
    console.error('[register]', err)
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
  }
}
