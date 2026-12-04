export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import { getAuth } from '@/lib/auth'
import prisma from '@/lib/prisma'

const DAY = 864e5
const MAX_ROWS = 50_000

/** CSV of credit movements for /admin/credits, with the same period / type / person filters. */
export async function GET(req: NextRequest) {
  const session = await getAuth()
  if (session?.user.role !== 'ADMIN') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const sp = req.nextUrl.searchParams
  const days = sp.get('days') ?? '30'
  const n = Number(days)
  const since = days !== 'all' && n > 0 ? new Date(Date.now() - n * DAY) : null
  const reason = sp.get('reason')?.replace(/[^A-Z_]/g, '') || null
  const q = (sp.get('q') ?? '').trim().slice(0, 100)

  const where: Prisma.CreditEntryWhereInput = {
    delta: { not: 0 },
    ...(since ? { createdAt: { gte: since } } : {}),
    ...(reason ? { reason } : {}),
    ...(q ? { user: { OR: [{ email: { contains: q, mode: 'insensitive' } }, { name: { contains: q, mode: 'insensitive' } }] } } : {}),
  }
  const rows = await prisma.creditEntry.findMany({
    where, orderBy: { createdAt: 'desc' }, take: MAX_ROWS,
    select: { createdAt: true, delta: true, reason: true, note: true, reference: true, user: { select: { name: true, email: true } } },
  })

  // Quote every cell; a leading = + - @ is prefixed so spreadsheets don't run it as a formula
  const cell = (v: unknown) => {
    let s = v == null ? '' : String(v)
    if (/^[=+\-@\t\r]/.test(s) && typeof v === 'string') s = `'${s}`
    return `"${s.replace(/"/g, '""')}"`
  }
  const lines = [['date', 'name', 'email', 'type', 'credits', 'details', 'reference'].map(cell).join(',')]
  for (const r of rows) {
    lines.push([r.createdAt.toISOString(), r.user?.name ?? '', r.user?.email ?? '', r.reason, r.delta, r.note ?? '', r.reference].map(cell).join(','))
  }
  return new NextResponse(lines.join('\r\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="xcel360-credits-${days}-${new Date().toISOString().slice(0, 10)}.csv"`,
      'Cache-Control': 'no-store',
    },
  })
}
