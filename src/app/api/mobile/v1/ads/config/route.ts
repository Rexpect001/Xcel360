export const dynamic = 'force-dynamic'
import prisma from '@/lib/prisma'
import { ok, optionalUser, preflight } from '@/lib/mobile/http'
import { adConfigFor } from '@/lib/monetization'

export const OPTIONS = preflight

/** GET ?platform=android|ios -> where and how often the app may show ads for this person. */
export async function GET(req: Request) {
  const platform = new URL(req.url).searchParams.get('platform') === 'ios' ? 'ios' : 'android'
  const { user: mobileUser, retry } = await optionalUser(req)
  if (retry) return retry
  const user = mobileUser ? await prisma.user.findUnique({ where: { id: mobileUser.id }, select: { id: true, createdAt: true } }) : null
  return ok(await adConfigFor(user, platform))
}
