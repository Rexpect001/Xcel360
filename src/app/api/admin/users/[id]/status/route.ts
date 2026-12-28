export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { forgetAccount } from '@/lib/security/account-check'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = prisma as any

const VALID = ['ACTIVE', 'SUSPENDED', 'DISABLED']

export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  try {
    await requireRole("ADMIN")
    const { status } = await req.json()

    if (!VALID.includes(status)) {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400 })
    }

    const user = await db.user.update({
      where: { id: params.id },
      data: { status },
      select: { id: true, name: true, email: true, status: true, role: true },
    })
    forgetAccount(params.id)

    return NextResponse.json(user)
  } catch {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
}
