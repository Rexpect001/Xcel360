export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { forgetAccount } from '@/lib/security/account-check'
import { revokeAllMobileSessions } from '@/lib/mobile/auth'
import { passwordWasReset } from '@/lib/security/login-limit'
import bcrypt from 'bcryptjs'

export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  try {
    await requireRole("ADMIN")

    const { newPassword } = await req.json()
    if (!newPassword || newPassword.length < 8) {
      return NextResponse.json({ error: 'Password must be at least 8 characters' }, { status: 400 })
    }

    const hashed = await bcrypt.hash(newPassword, 12)
    const { email } = await prisma.user.update({
      where: { id: params.id },
      data: { password: hashed },
      select: { email: true },
    })
    await revokeAllMobileSessions(params.id)
    forgetAccount(params.id)
    await passwordWasReset(email)

    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
}
