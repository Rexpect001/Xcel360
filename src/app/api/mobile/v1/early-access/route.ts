export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import prisma from '@/lib/prisma'
import { rateLimitMiddleware } from '@/lib/security/rate-limiter'
import { logActivity } from '@/lib/activity-logger'

/** Tag on Contact rows for Android early-access testers (the Play closed test needs 12+). */
const TAG = 'android-early-access'

const schema = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  name: z.string().trim().max(100).optional(),
})

/** POST { email, name? } from thexcel360.com/app -> joins the Android early-access list. */
export async function POST(req: NextRequest) {
  const limited = await rateLimitMiddleware('api')(req)
  if (limited) return NextResponse.json({ error: 'Too many requests. Please try again in a minute.' }, { status: 429 })
  const parsed = schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 })
  const { email, name } = parsed.data

  const existing = await prisma.contact.findUnique({ where: { email }, select: { tags: true } })
  await prisma.contact.upsert({
    where: { email },
    update: { tags: Array.from(new Set([...(existing?.tags ?? []), TAG])), ...(name && { name }) },
    create: { email, name: name || null, source: 'subscriber', tags: [TAG] },
  })
  if (!existing?.tags.includes(TAG)) {
    await logActivity({ userEmail: email, action: 'CREATE', resource: 'early-access', resourceName: email, details: 'Joined the Android early-access list', source: 'web', req })
  }
  return NextResponse.json({ ok: true })
}
