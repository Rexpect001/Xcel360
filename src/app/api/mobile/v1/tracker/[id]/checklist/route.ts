export const dynamic = 'force-dynamic'
import prisma from '@/lib/prisma'
import { fail, ok, preflight, readJson, withUser } from '@/lib/mobile/http'
import { MAX_CHECKLIST, trackerItem, validId } from '@/lib/tracker'

export const OPTIONS = preflight

async function myApplication(userId: string, opportunityId: string) {
  if (!validId(opportunityId)) return null
  return prisma.application.findUnique({ where: { userId_opportunityId: { userId, opportunityId } }, select: { id: true, _count: { select: { checklist: true } } } })
}

/** PATCH { itemId, completed } -> ticks or unticks a document. */
export async function PATCH(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  return withUser(req, async (user) => {
    const app = await myApplication(user.id, params.id)
    if (!app) return fail('Start tracking this first.', 404)
    const body = await readJson(req)
    if (typeof body?.itemId !== 'string' || typeof body?.completed !== 'boolean') return fail('Choose a document.')
    const { count } = await prisma.checklistItem.updateMany({ where: { id: body.itemId, applicationId: app.id }, data: { completed: body.completed } })
    if (!count) return fail('That document is not on this checklist.', 404)
    return ok(await trackerItem(user.id, params.id))
  })
}

/** POST { item } -> adds a document to the checklist. */
export async function POST(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  return withUser(req, async (user) => {
    const app = await myApplication(user.id, params.id)
    if (!app) return fail('Start tracking this first.', 404)
    const body = await readJson(req)
    const item = typeof body?.item === 'string' ? body.item.trim().slice(0, 120) : ''
    if (!item) return fail('Name the document.')
    if (app._count.checklist >= MAX_CHECKLIST) return fail(`A checklist can hold up to ${MAX_CHECKLIST} documents.`)
    await prisma.checklistItem.create({ data: { applicationId: app.id, item } })
    return ok(await trackerItem(user.id, params.id))
  })
}

/** DELETE ?itemId= -> removes a document from the checklist. */
export async function DELETE(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  return withUser(req, async (user) => {
    const app = await myApplication(user.id, params.id)
    if (!app) return fail('Start tracking this first.', 404)
    const itemId = new URL(req.url).searchParams.get('itemId')
    if (!itemId) return fail('Choose a document.')
    await prisma.checklistItem.deleteMany({ where: { id: itemId, applicationId: app.id } })
    return ok(await trackerItem(user.id, params.id))
  })
}
