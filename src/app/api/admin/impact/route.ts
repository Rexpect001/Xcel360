export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { getAuth } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { impactSchema } from '@/lib/impact-schema'
import { getImpactContent, IMPACT_SETTING_KEY } from '@/lib/impact'
import { DEFAULT_IMPACT } from '@/data/track-record'

/** Content of the public /impact page (SiteSetting "impact"). Admins only. */

async function admin() {
  return (await getAuth())?.user.role === 'ADMIN'
}

export async function GET() {
  if (!(await admin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const saved = await prisma.siteSetting.findUnique({ where: { key: IMPACT_SETTING_KEY }, select: { updatedAt: true } })
  return NextResponse.json({ content: await getImpactContent(), savedAt: saved?.updatedAt ?? null, defaults: DEFAULT_IMPACT })
}

export async function PUT(req: NextRequest) {
  if (!(await admin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const parsed = impactSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    const issue = parsed.error.errors[0]
    const where = issue?.path.length ? ` (${issue.path.join(' > ')})` : ''
    return NextResponse.json({ error: `${issue?.message ?? 'Invalid content'}${where}` }, { status: 400 })
  }
  const ids = parsed.data.entries.map((e) => e.id)
  if (new Set(ids).size !== ids.length) return NextResponse.json({ error: 'Two activities share the same id' }, { status: 400 })

  const value = JSON.stringify(parsed.data)
  const row = await prisma.siteSetting.upsert({
    where: { key: IMPACT_SETTING_KEY },
    update: { value },
    create: { key: IMPACT_SETTING_KEY, value },
  })
  revalidatePath('/impact')
  return NextResponse.json({ content: parsed.data, savedAt: row.updatedAt })
}
