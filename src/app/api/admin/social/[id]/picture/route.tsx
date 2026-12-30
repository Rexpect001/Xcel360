import { requireAdmin } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { postPicture } from '@/lib/social/picture'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(_req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  try { await requireAdmin('/social') } catch { return new Response('Forbidden', { status: 403 }) }
  const post = await prisma.socialPost.findUnique({ where: { id: params.id } })
  if (!post) return new Response('Not found', { status: 404 })
  return postPicture(post)
}
