export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import prisma from '@/lib/prisma'

export async function PATCH(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  try {
    const session = await requireAuth()
    const { itemId, completed } = await req.json()

    // Verify ownership
    const app = await prisma.application.findUnique({ where: { id: params.id } })
    if (!app || app.userId !== session.user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    if (typeof itemId !== 'string' || typeof completed !== 'boolean') {
      return NextResponse.json({ error: 'Invalid item' }, { status: 400 })
    }
    // The item must be on this (the student's own) checklist
    const { count } = await prisma.checklistItem.updateMany({
      where: { id: itemId, applicationId: app.id },
      data: { completed },
    })
    if (!count) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    return NextResponse.json({ id: itemId, completed })
  } catch {
    return NextResponse.json({ error: 'Error' }, { status: 400 })
  }
}
