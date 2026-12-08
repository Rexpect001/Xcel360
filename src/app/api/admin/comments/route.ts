export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import { getAuth } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { canAccess } from '@/lib/permissions'
import { logActivity } from '@/lib/activity-logger'

async function requireModerator() {
  const session = await getAuth()
  return session && canAccess(session.user.role as string, '/comments') ? session : null
}

/** GET ?filter=reported|hidden|all&page=1 - comments for moderation, newest first. */
export async function GET(req: NextRequest) {
  if (!(await requireModerator())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const filter = req.nextUrl.searchParams.get('filter') ?? 'reported'
  const page = Math.max(1, parseInt(req.nextUrl.searchParams.get('page') ?? '1', 10) || 1)
  const take = 40
  const where: Prisma.OpportunityCommentWhereInput =
    filter === 'hidden' ? { hidden: true } : filter === 'all' ? {} : { reportCount: { gt: 0 }, hidden: false }

  const [rows, total, counts] = await Promise.all([
    prisma.opportunityComment.findMany({
      where,
      orderBy: filter === 'reported' ? [{ reportCount: 'desc' }, { createdAt: 'desc' }] : { createdAt: 'desc' },
      skip: (page - 1) * take,
      take,
      select: {
        id: true, body: true, createdAt: true, hidden: true, hiddenReason: true, reportCount: true, parentId: true,
        user: { select: { id: true, name: true, email: true } },
        opportunity: { select: { id: true, title: true, category: true } },
        reports: { select: { reason: true } },
      },
    }),
    prisma.opportunityComment.count({ where }),
    Promise.all([
      prisma.opportunityComment.count({ where: { reportCount: { gt: 0 }, hidden: false } }),
      prisma.opportunityComment.count({ where: { hidden: true } }),
      prisma.opportunityComment.count(),
    ]),
  ])
  return NextResponse.json({
    comments: rows.map(({ reports, ...r }) => ({
      ...r,
      reasons: Object.entries(reports.reduce<Record<string, number>>((acc, x) => { const k = x.reason ?? 'OTHER'; acc[k] = (acc[k] ?? 0) + 1; return acc }, {})),
    })),
    total,
    pages: Math.max(1, Math.ceil(total / take)),
    counts: { reported: counts[0], hidden: counts[1], all: counts[2] },
  })
}

/** PATCH { id, hidden } - hide or restore. Restoring clears the reports. */
export async function PATCH(req: NextRequest) {
  const session = await requireModerator()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { id, hidden } = await req.json().catch(() => ({}))
  if (typeof id !== 'string' || typeof hidden !== 'boolean') return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  const updated = await prisma.$transaction(async (tx) => {
    if (!hidden) await tx.commentReport.deleteMany({ where: { commentId: id } })
    return tx.opportunityComment.update({
      where: { id },
      data: hidden ? { hidden: true, hiddenReason: 'ADMIN' } : { hidden: false, hiddenReason: null, reportCount: 0 },
      select: { id: true, body: true },
    })
  })
  void logActivity({
    userId: session.user.id, userEmail: session.user.email ?? undefined, userRole: session.user.role as string,
    action: hidden ? 'COMMENT_HIDE' : 'COMMENT_RESTORE', resource: 'comment', resourceId: id, resourceName: updated.body.slice(0, 80),
  }).catch(() => {})
  return NextResponse.json({ ok: true })
}

/** DELETE ?id= - remove for good (replies go with it). */
export async function DELETE(req: NextRequest) {
  const session = await requireModerator()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const id = req.nextUrl.searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  const gone = await prisma.opportunityComment.delete({ where: { id }, select: { body: true } }).catch(() => null)
  if (gone) {
    void logActivity({
      userId: session.user.id, userEmail: session.user.email ?? undefined, userRole: session.user.role as string,
      action: 'COMMENT_DELETE', resource: 'comment', resourceId: id, resourceName: gone.body.slice(0, 80),
    }).catch(() => {})
  }
  return NextResponse.json({ ok: true })
}
