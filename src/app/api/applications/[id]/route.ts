export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { ApplicationStatus } from '@prisma/client'
import { trackActivity } from '@/lib/activity-logger'

export async function PATCH(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  try {
    const session = await requireAuth()
    const { status, notes } = await req.json()
    if (status !== undefined && !Object.values(ApplicationStatus).includes(status)) {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400 })
    }
    if (notes !== undefined && (typeof notes !== 'string' || notes.length > 3000)) {
      return NextResponse.json({ error: 'Notes are too long' }, { status: 400 })
    }

    const app = await prisma.application.update({
      where: { id: params.id, userId: session.user.id },
      data: { ...(status && { status }), ...(notes !== undefined && { notes }) },
      include: { opportunity: true, checklist: true },
    })

    trackActivity({
      userId: session.user.id, userEmail: session.user.email ?? undefined, userRole: session.user.role, action: 'APPLICATION_STATUS', resource: 'opportunity', resourceId: app.opportunityId, resourceName: app.opportunity.title,
      details: [status && `Status: ${status}`, notes !== undefined && 'Notes updated'].filter(Boolean).join(' · ') || undefined, req,
    })
    return NextResponse.json(app)
  } catch {
    return NextResponse.json({ error: 'Error' }, { status: 400 })
  }
}

export async function DELETE(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  try {
    const session = await requireAuth()
    const removed = await prisma.application.delete({ where: { id: params.id, userId: session.user.id }, include: { opportunity: { select: { title: true } } } })
    trackActivity({ userId: session.user.id, userEmail: session.user.email ?? undefined, userRole: session.user.role, action: 'APPLICATION_STATUS', resource: 'opportunity', resourceId: removed.opportunityId, resourceName: removed.opportunity.title, details: 'Stopped tracking this application', req })
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Error' }, { status: 400 })
  }
}
