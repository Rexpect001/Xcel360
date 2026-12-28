export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { QUESTION_TYPES, cleanQuestionOptions } from '@/lib/event-questions'

const TYPES: string[] = QUESTION_TYPES.map((t) => t.value)

// GET  -  fetch questions for an event
export async function GET(_req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  try {
    await requireAdmin('/events')
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = prisma as any
    const questions = await db.eventQuestion.findMany({
      where: { eventId: params.id },
      orderBy: { sortOrder: 'asc' },
    })
    return NextResponse.json(questions)
  } catch {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
}

// PUT  -  sync the event's questions to the list sent. Questions sent with an
// id are updated in place so registrants' answers to them are kept; questions
// left out are deleted (their answers go with them); the rest are created.
export async function PUT(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  try {
    await requireAdmin('/events')
  } catch {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  try {
    const body = await req.json()
    if (!Array.isArray(body)) return NextResponse.json({ error: 'Expected a list of questions' }, { status: 400 })

    const questions = body
      .filter((q) => typeof q?.label === 'string' && q.label.trim())
      .map((q, i) => {
        const type = TYPES.includes(q.type) ? q.type : 'text'
        return {
          id: typeof q.id === 'string' ? q.id : undefined,
          data: {
            label: q.label.trim().slice(0, 500),
            type,
            options: cleanQuestionOptions(type, q.options),
            required: Boolean(q.required),
            sortOrder: i,
          },
        }
      })

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = prisma as any
    const existing: { id: string }[] = await db.eventQuestion.findMany({
      where: { eventId: params.id },
      select: { id: true },
    })
    const existingIds = new Set(existing.map((q) => q.id))
    const keptIds = new Set(questions.map((q) => q.id).filter((id): id is string => !!id && existingIds.has(id)))

    const saved = await prisma.$transaction([
      db.eventQuestion.deleteMany({ where: { eventId: params.id, id: { notIn: Array.from(keptIds) } } }),
      ...questions.map((q) =>
        q.id && keptIds.has(q.id)
          ? db.eventQuestion.update({ where: { id: q.id }, data: q.data })
          : db.eventQuestion.create({ data: { ...q.data, eventId: params.id } })
      ),
    ])

    return NextResponse.json(saved.slice(1))
  } catch (err) {
    console.error('[questions PUT]', err)
    return NextResponse.json({ error: 'Error' }, { status: 400 })
  }
}
