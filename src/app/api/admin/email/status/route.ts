export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { requireRole } from '@/lib/auth'
import { resendDailyLimit } from '@/lib/email-utils'
import { microsoftSender } from '@/lib/graph-mail'

export async function GET() {
  try { await requireRole('ADMIN') } catch { return NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }

  return NextResponse.json({
    resendConfigured:     !!process.env.RESEND_API_KEY?.trim(),
    sendchampConfigured:  !!process.env.SENDCHAMP_API_KEY?.trim(),
    microsoftSender:      microsoftSender(),
    resendDailyLimit:     resendDailyLimit(),
    fromAddress:          process.env.EMAIL_FROM ?? '',
  })
}
