export const dynamic = 'force-dynamic'
import prisma from '@/lib/prisma'
import { fail, ok, preflight, readJson, withUser } from '@/lib/mobile/http'
import { logActivity } from '@/lib/activity-logger'

export const OPTIONS = preflight

const REASONS: Record<string, string> = {
  offensive: 'Offensive or harmful',
  misleading: 'Wrong or misleading',
  other: 'Other problem',
}

/**
 * POST { reason, note? } -> report an AI-generated draft (Google Play AI-generated content policy).
 * Stored in the activity log with an excerpt, and every admin gets a notification to review it.
 */
export async function POST(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  return withUser(req, async (user) => {
    const body = await readJson(req)
    const reason = typeof body?.reason === 'string' && REASONS[body.reason] ? body.reason : null
    if (!reason) return fail('Choose what is wrong with the draft.')
    const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 500) : ''
    const draft = await prisma.writingDraft.findFirst({ where: { id: params.id, userId: user.id }, select: { id: true, tool: true, title: true, output: true } })
    if (!draft) return fail('Draft not found.', 404)

    await logActivity({
      userId: user.id, userEmail: user.email, userRole: user.role,
      action: 'UPDATE', resource: 'ai-report', resourceId: draft.id, resourceName: `${REASONS[reason]}: ${draft.title}`.slice(0, 200),
      details: `Tool: ${draft.tool}${note ? ` | Note: ${note}` : ''} | Excerpt: ${(draft.output ?? '').slice(0, 600)}`,
      source: 'app', req,
    })
    const admins = await prisma.user.findMany({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true } })
    if (admins.length) {
      await prisma.notification.createMany({
        data: admins.map((a) => ({
          userId: a.id, type: 'GENERAL' as const,
          title: 'AI draft reported',
          message: `${user.email} reported a ${draft.tool} draft: ${REASONS[reason]}. Review it in Admin > Activity (search "ai-report").`,
          link: '/admin/activity?q=ai-report',
        })),
      })
    }
    return ok({ reported: true })
  })
}
