import { Prisma } from '@prisma/client'
import prisma from '@/lib/prisma'
import { sendPush } from '@/lib/push'
import { categoryMeta } from '@/lib/opportunity-display'
import {
  COMMENTS_PER_10_MIN, COMMENTS_PER_DAY, COMMENT_MODERATOR_ROLES, HIDE_AFTER_REPORTS,
  commentProblem, displayName, toPublic, type CommentRow, type PublicComment,
} from '@/lib/comments'

/**
 * Comment logic shared by the website routes (/api/comments, cookie session) and
 * the app routes (/api/mobile/v1/..., bearer token), so both follow the same rules.
 */

export type Viewer = { id: string; role: string } | null
export type Result<T> = { ok: true; data: T } | { ok: false; status: number; error: string }

const PAGE = 30
const REPORT_REASONS = ['SCAM', 'SPAM', 'ABUSE', 'WRONG_INFO', 'OTHER']
const rowSelect = {
  id: true, body: true, createdAt: true, userId: true, parentId: true,
  user: { select: { name: true, image: true, role: true } },
} as const

const fail = (status: number, error: string) => ({ ok: false as const, status, error })

export async function listComments(opportunityId: string, viewer: Viewer, beforeRaw?: string | null): Promise<Result<{
  comments: PublicComment[]; total: number; nextBefore: string | null
}>> {
  if (!/^[a-z0-9]{10,40}$/i.test(opportunityId)) return fail(400, 'Bad request')
  const before = beforeRaw ? new Date(beforeRaw) : null
  const [top, total] = await Promise.all([
    prisma.opportunityComment.findMany({
      where: { opportunityId, parentId: null, hidden: false, ...(before && !isNaN(before.getTime()) ? { createdAt: { lt: before } } : {}) },
      orderBy: { createdAt: 'desc' },
      take: PAGE + 1,
      select: { ...rowSelect, replies: { where: { hidden: false }, orderBy: { createdAt: 'asc' }, take: 50, select: rowSelect } },
    }),
    prisma.opportunityComment.count({ where: { opportunityId, hidden: false, OR: [{ parentId: null }, { parent: { hidden: false } }] } }),
  ])
  const page = top.slice(0, PAGE)
  return {
    ok: true,
    data: {
      comments: page.map((c) => toPublic(c as CommentRow, viewer, c.replies.map((r) => toPublic(r as CommentRow, viewer)))),
      total,
      nextBefore: top.length > PAGE ? page[page.length - 1].createdAt.toISOString() : null,
    },
  }
}

export async function createComment(userId: string, input: { opportunityId?: unknown; body?: unknown; parentId?: unknown }): Promise<Result<{
  comment: PublicComment; threadId: string | null
}>> {
  const opportunityId = typeof input.opportunityId === 'string' ? input.opportunityId : ''
  const body = typeof input.body === 'string' ? input.body.trim().replace(/\n{3,}/g, '\n\n') : ''
  const parentIdRaw = typeof input.parentId === 'string' && input.parentId ? input.parentId : null

  const problem = commentProblem(body)
  if (problem) return fail(400, problem)

  const [user, opp, recent, today] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { status: true, name: true, role: true } }),
    prisma.opportunity.findUnique({ where: { id: opportunityId }, select: { id: true, title: true, category: true } }),
    prisma.opportunityComment.count({ where: { userId, createdAt: { gte: new Date(Date.now() - 10 * 60_000) } } }),
    prisma.opportunityComment.count({ where: { userId, createdAt: { gte: new Date(Date.now() - 864e5) } } }),
  ])
  if (!user || user.status !== 'ACTIVE') return fail(403, 'Your account cannot post comments.')
  if (!opp) return fail(404, 'Listing not found.')
  if (recent >= COMMENTS_PER_10_MIN || today >= COMMENTS_PER_DAY) return fail(429, 'You are posting very fast. Please wait a little and try again.')

  // Replies are one level deep: a reply to a reply joins the same thread
  let parent: { id: string; userId: string; parentId: string | null } | null = null
  if (parentIdRaw) {
    const p = await prisma.opportunityComment.findUnique({ where: { id: parentIdRaw }, select: { id: true, userId: true, parentId: true, opportunityId: true, hidden: true } })
    if (!p || p.opportunityId !== opportunityId || p.hidden) return fail(404, 'That comment is no longer available.')
    parent = p
  }
  const threadId = parent ? parent.parentId ?? parent.id : null

  const created = await prisma.opportunityComment.create({ data: { opportunityId, userId, body, parentId: threadId }, select: rowSelect })
  if (parent && parent.userId !== userId) void notifyReply(parent.userId, displayName(user.name), body, opp)
  return { ok: true, data: { comment: toPublic(created as CommentRow, { id: userId, role: user.role }), threadId } }
}

export async function deleteComment(viewer: { id: string; role: string }, id: string): Promise<Result<null>> {
  const comment = await prisma.opportunityComment.findUnique({ where: { id }, select: { userId: true } })
  if (!comment) return { ok: true, data: null }
  if (comment.userId !== viewer.id && !COMMENT_MODERATOR_ROLES.includes(viewer.role)) return fail(403, 'You can only delete your own comments.')
  await prisma.opportunityComment.delete({ where: { id } })
  return { ok: true, data: null }
}

export async function reportComment(viewerId: string, id: string, reason: unknown): Promise<Result<null>> {
  const why = typeof reason === 'string' && REPORT_REASONS.includes(reason) ? reason : 'OTHER'
  const comment = await prisma.opportunityComment.findUnique({ where: { id }, select: { userId: true } })
  if (!comment) return fail(404, 'Comment not found.')
  if (comment.userId === viewerId) return fail(400, 'You cannot report your own comment.')
  try {
    await prisma.$transaction(async (tx) => {
      await tx.commentReport.create({ data: { commentId: id, userId: viewerId, reason: why } })
      const updated = await tx.opportunityComment.update({ where: { id }, data: { reportCount: { increment: 1 } }, select: { reportCount: true, hidden: true } })
      if (!updated.hidden && updated.reportCount >= HIDE_AFTER_REPORTS) {
        await tx.opportunityComment.update({ where: { id }, data: { hidden: true, hiddenReason: 'REPORTS' } })
      }
    })
  } catch (e) {
    // Already reported by this user: fine
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return { ok: true, data: null }
    throw e
  }
  return { ok: true, data: null }
}

async function notifyReply(toUserId: string, fromName: string, body: string, opp: { id: string; title: string; category: string }) {
  try {
    const profile = await prisma.profile.findUnique({ where: { userId: toUserId }, select: { notifyInApp: true } })
    if (profile?.notifyInApp === false) return
    const link = `${categoryMeta(opp.category).href(opp.id)}#comments`
    const snippet = body.length > 90 ? `${body.slice(0, 87)}...` : body
    const n = await prisma.notification.create({
      data: { userId: toUserId, type: 'GENERAL', title: `${fromName} replied to your comment`, message: `On "${opp.title}": ${snippet}`, link, opportunityId: opp.id },
      select: { id: true, title: true, message: true },
    })
    await sendPush([{ userId: toUserId, title: n.title, body: n.message, link, notificationId: n.id, opportunityId: opp.id }])
  } catch (e) {
    console.error('[comments] reply notification failed', e)
  }
}
