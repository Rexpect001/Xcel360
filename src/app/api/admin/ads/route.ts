export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getAuth } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { loadAdSettings } from '@/lib/monetization'

/** GET / PUT the app's ad rules (SiteSetting "mobile_ads"). The app reads them on its next start; no update needed. */
const schema = z.object({
  enabled: z.boolean(),
  graceDays: z.number().int().min(0).max(30),
  feed: z.object({ first: z.number().int().min(2).max(20), every: z.number().int().min(4).max(30), minList: z.number().int().min(3).max(30) }),
  interstitial: z.object({
    enabled: z.boolean(),
    baseCooldownSec: z.number().int().min(60).max(3600),
    growth: z.number().min(0).max(3),
    maxPerDay: z.number().int().min(0).max(10),
    minViews: z.number().int().min(1).max(20),
  }),
  placements: z.object({ homeFeed: z.boolean(), exploreFeed: z.boolean(), detailBanner: z.boolean() }),
})

async function admin() {
  const session = await getAuth()
  return session?.user.role === 'ADMIN'
}

export async function GET() {
  if (!(await admin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return NextResponse.json(await loadAdSettings())
}

export async function PUT(req: NextRequest) {
  if (!(await admin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const parsed = schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.errors[0]?.message ?? 'Invalid settings' }, { status: 400 })
  const value = JSON.stringify(parsed.data)
  await prisma.siteSetting.upsert({ where: { key: 'mobile_ads' }, update: { value }, create: { key: 'mobile_ads', value } })
  return NextResponse.json(parsed.data)
}
