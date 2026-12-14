export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { sendRegistrationConfirmation } from '@/lib/email'
import { validateAnswer } from '@/lib/event-questions'

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const event = await prisma.event.findUnique({
      where: { id: params.id, published: true },
    })
    if (!event) {
      return NextResponse.json({ error: 'Event not found' }, { status: 404 })
    }

    const body = await req.json()
    const { fullName, email, phone, whatsappPhone, answers } = body

    if (!fullName?.trim() || !email?.trim()) {
      return NextResponse.json({ error: 'Full name and email are required' }, { status: 400 })
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(email.trim())) {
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
    }

    if (!phone?.trim()) {
      return NextResponse.json({ error: 'Phone number is required' }, { status: 400 })
    }

    const registration = await db.eventRegistration.create({
      data: {
        eventId: params.id,
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
        whatsappPhone: whatsappPhone?.trim() || null,
      },
    })

    // Save custom answers
    const toSave = questions
      .map((q) => ({ questionId: q.id, answer: typeof given[q.id] === 'string' ? (given[q.id] as string).trim() : '' }))
      .filter((a) => a.answer)
    if (toSave.length) {
      await db.eventAnswer.createMany({
        data: toSave.map((a) => ({ registrationId: registration.id, ...a })),
      })
    }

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
