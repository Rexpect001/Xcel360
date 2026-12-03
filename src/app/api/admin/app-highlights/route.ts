export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getAuth } from '@/lib/auth'
import prisma from '@/lib/prisma'

/** Promo cards in the app's Home highlights (SiteSetting "app_highlights"). Shown after the personal cards. */
const schema = z.array(z.object({
  title: z.string().trim().min(2).max(80),
  text: z.string().trim().max(140).default(''),
  link: z.string().trim().max(300).regex(/^(\/|https:\/\/)/, 'Links start with / or https://').or(z.literal('')).default(''),
  active: z.boolean().default(true),
})).max(4)

async function admin() {
  return (await getAuth())?.user.role === 'ADMIN'
}

export async function GET() {
  if (!(await admin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const row = await prisma.siteSetting.findUnique({ where: { key: 'app_highlights' } })
  try {
    return NextResponse.json(row ? JSON.parse(row.value) : [])
  } catch {
    return NextResponse.json([])
  }
}

export async function PUT(req: NextRequest) {
  if (!(await admin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const parsed = schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.errors[0]?.message ?? 'Invalid cards' }, { status: 400 })
  const value = JSON.stringify(parsed.data)
  await prisma.siteSetting.upsert({ where: { key: 'app_highlights' }, update: { value }, create: { key: 'app_highlights', value } })
  return NextResponse.json(parsed.data)
}
