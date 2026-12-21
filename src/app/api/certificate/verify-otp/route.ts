export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { clientIp } from '@/lib/security/client-ip'
import { limitKey } from '@/lib/security/rate-limiter'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = prisma as any

const MAX_ATTEMPTS_WINDOW_MS = 15 * 60 * 1000

// Verify an OTP and, on success, return all issued certificates for the email.
export async function POST(req: NextRequest) {
  try {
    const { email, code } = await req.json()
    const clean = String(email ?? '').trim().toLowerCase()
    const cleanCode = String(code ?? '').trim()

    if (!clean || !/^\d{6}$/.test(cleanCode)) {
      return NextResponse.json({ error: 'Enter the 6-digit code' }, { status: 400 })
    }

    // A 6-digit code can't be guessed in 5 tries per email (or 30 per network) every 15 minutes
    if (!(await limitKey('cert-otp-ip', clientIp(req.headers), 30, 900)) || !(await limitKey('cert-otp-email', clean, 5, 900))) {
      return NextResponse.json({ error: 'Too many attempts. Please wait a few minutes and try again.' }, { status: 429 })
    }

    const otp = await db.certificateOtp.findFirst({
      where: {
        email: clean,
        code: cleanCode,
        consumed: false,
        expiresAt: { gt: new Date() },
        createdAt: { gt: new Date(Date.now() - MAX_ATTEMPTS_WINDOW_MS) },
      },
      orderBy: { createdAt: 'desc' },
    })

    if (!otp) {
      return NextResponse.json({ error: 'Invalid or expired code' }, { status: 400 })
    }

    await db.certificateOtp.update({ where: { id: otp.id }, data: { consumed: true } })

    const certs = await db.certificate.findMany({
      where: { email: clean, status: 'ISSUED' },
      orderBy: { issuedAt: 'desc' },
      include: { event: { select: { title: true, date: true } } },
    })

    const certificates = certs.map((c: any) => ({
      certificateId: c.certificateId,
      eventName: c.event?.title ?? '',
      eventDate: c.event?.date ?? null,
      certificateType: c.certificateType,
      issuedAt: c.issuedAt,
      // Serve via the app proxy so the raw Blob storage URL is never exposed.
      pdfUrl: c.pdfUrl ? `/api/certificate/download/${c.certificateId}` : null,
      verifyUrl: `/verify/${c.certificateId}`,
    }))

    return NextResponse.json({ ok: true, fullName: certs[0]?.fullName ?? null, certificates })
  } catch {
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 })
  }
}
