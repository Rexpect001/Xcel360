export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { registrationForKey } from '@/lib/event-feedback-key'
import { AGAIN, HELPED, MAX_NAME, MAX_TEXT, MAX_TOPIC } from '@/lib/event-feedback'
import { clientIp } from '@/lib/security/client-ip'
import { limitKey } from '@/lib/security/rate-limiter'

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '') || null

export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id: eventId } = await props.params
  try {
    // Room for a hall of people on one network; stops a script
    if (!(await limitKey('event-feedback-ip', clientIp(req.headers), 60, 3600))) {
      return NextResponse.json({ error: 'Too many answers from this network. Please try again later.' }, { status: 429 })
    }
    const body = await req.json().catch(() => null)
    if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Invalid request' }, { status: 400 })

    const event = await prisma.event.findUnique({ where: { id: eventId, published: true }, select: { date: true } })
    if (!event) return NextResponse.json({ error: 'Event not found' }, { status: 404 })
    if (event.date > new Date()) return NextResponse.json({ error: 'Feedback opens when the event starts.' }, { status: 400 })

    const rating = body.rating
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return NextResponse.json({ error: 'Please choose a rating before you send.' }, { status: 400 })
    }

    const person = await registrationForKey(body.key, eventId)
    const comment = text(body.comment, MAX_TEXT)
    const data = {
      rating,
      helped: Array.isArray(body.helped) ? HELPED.filter((h) => body.helped.includes(h)) : [],
      comment,
      improve: text(body.improve, MAX_TEXT),
      again: AGAIN.find((a) => a.value === body.again)?.value ?? null,
      topic: text(body.topic, MAX_TOPIC),
      mayShare: body.mayShare === true && !!comment,
      name: person?.fullName ?? text(body.name, MAX_NAME),
      featured: false, // a changed comment needs a fresh look before it is shown
    }
    if (person) {
      // One answer per person: sending again replaces the first one
      await prisma.eventFeedback.upsert({
        where: { registrationId: person.id },
        create: { ...data, eventId, registrationId: person.id },
        update: data,
      })
    } else {
      await prisma.eventFeedback.create({ data: { ...data, eventId } })
    }
    return NextResponse.json({ ok: true }, { status: 201 })
  } catch (err) {
    console.error('[event-feedback]', err)
    return NextResponse.json({ error: 'Your feedback was not saved. Please try again.' }, { status: 500 })
  }
}
