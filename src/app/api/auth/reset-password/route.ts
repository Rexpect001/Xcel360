export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import prisma from '@/lib/prisma'
import { verifyPasswordResetToken, clearPasswordResetToken } from '@/lib/security/email-verification'
import { revokeAllMobileSessions } from '@/lib/mobile/auth'
import { forgetAccount } from '@/lib/security/account-check'
import { passwordWasReset } from '@/lib/security/login-limit'
import { emailIsConfirmed } from '@/lib/email-confirm'
import { clientIp } from '@/lib/security/client-ip'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { token, password } = body

    if (!token || !password) {
      return NextResponse.json(
        { error: 'Token and password are required.' },
        { status: 400 }
      )
    }

    if (password.length < 8) {
      return NextResponse.json(
        { error: 'Password must be at least 8 characters.' },
        { status: 400 }
      )
    }

    const userId = await verifyPasswordResetToken(token)
    if (!userId) {
      return NextResponse.json(
        { error: 'Invalid or expired reset link.' },
        { status: 400 }
      )
    }

    const hashed = await bcrypt.hash(password, 10)

    const { email } = await prisma.user.update({
      where: { id: userId },
      data: { password: hashed },
      select: { email: true },
    })

    await clearPasswordResetToken(userId)
    // Whoever had the old password is signed out: app sessions now, website
    // sessions on their next request (the cookie carries a password fingerprint)
    await revokeAllMobileSessions(userId)
    forgetAccount(userId)
    await passwordWasReset(email, clientIp(req.headers))
    // The reset link reached this inbox, so the address is confirmed
    await emailIsConfirmed(userId).catch((e) => console.error('[RESET PASSWORD] credits', e))

    return NextResponse.json(
      { message: 'Password reset successfully.' },
      { status: 200 }
    )
  } catch (error) {
    console.error('[RESET PASSWORD ERROR]', error)
    return NextResponse.json(
      { error: 'Something went wrong. Please try again.' },
      { status: 500 }
    )
  }
}
