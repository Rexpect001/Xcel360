export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { FieldError, eventFields } from '@/lib/security/admin-fields'

export async function PATCH(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  try {
    await requireAdmin('/events')
    const event = await prisma.event.update({ where: { id: params.id }, data: eventFields(await req.json()) })
    return NextResponse.json(event)
  } catch (e) {
    return NextResponse.json({ error: e instanceof FieldError ? e.message : 'Error' }, { status: 400 })
  }
}

export async function DELETE(_req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  try {
    await requireAdmin('/events')
    await prisma.event.delete({ where: { id: params.id } })
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Error' }, { status: 400 })
  }
}
