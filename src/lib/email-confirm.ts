import { createHash, randomBytes } from 'crypto'
import prisma from '@/lib/prisma'
import { sendMail } from '@/lib/mailer'
import { ensureWallet, hasConfirmedEmail, waitingCredits } from '@/lib/credits'
import { payReferral } from '@/lib/referrals'
import { spend } from '@/lib/security/shared-limiter'
import { escapeHtml } from '@/lib/security/escape-html'

const LINK_DAYS = 3
const code = (token: string) => `verify_${createHash('sha256').update(token).digest('hex')}`

/**
 * Email the link that unlocks the welcome credits. `gapMinutes`: say nothing new was sent when a link
 * went out this recently. At most 6 a day for one person.
 */
export async function sendConfirmLink(userId: string, gapMinutes: number): Promise<'sent' | 'recent' | 'confirmed' | 'limit'> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, name: true } })
  if (!user || await hasConfirmedEmail(userId)) return 'confirmed'
  const last = await prisma.verificationToken.findFirst({ where: { identifier: userId, token: { startsWith: 'verify_' } }, orderBy: { expires: 'desc' } })
  if (last && last.expires.getTime() - LINK_DAYS * 864e5 > Date.now() - gapMinutes * 60_000) return 'recent'
  if (!(await spend([{ name: 'confirm-email', key: userId, points: 6, seconds: 86400 }]))) return 'limit'

  const token = randomBytes(32).toString('hex')
  // Links sent earlier keep working, in case the emails arrive in a different order
  await prisma.verificationToken.create({ data: { identifier: userId, token: code(token), expires: new Date(Date.now() + LINK_DAYS * 864e5) } })
  await prisma.verificationToken.deleteMany({ where: { token: { startsWith: 'verify_' }, expires: { lt: new Date() } } })
  const freeCredits = await waitingCredits(userId)
  const url = `${process.env.NEXT_PUBLIC_APP_URL ?? 'https://thexcel360.com'}/verify-email?token=${token}`
  const first = escapeHtml(user.name?.split(' ')[0] || 'there')
  await sendMail({
    to: user.email,
    subject: freeCredits > 0 ? `Confirm your email to get your ${freeCredits} free credits` : 'Confirm your email for Xcel360',
    html: `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#eef5fc;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<div style="max-width:560px;margin:24px auto;background:#ffffff;border-radius:18px;overflow:hidden;">
  <div style="background:#163b67;padding:26px 28px;"><img src="https://thexcel360.com/brand/xcel-white.png" alt="Xcel360" height="26" style="display:block;height:26px;width:auto;color:#ffffff;"></div>
  <div style="padding:28px;color:#253144;font-size:16px;line-height:25px;">
    <h1 style="margin:0 0 12px;font-size:24px;line-height:31px;color:#131c2b;">Hello ${first}, please confirm your email</h1>
    <p style="margin:0 0 22px;">${freeCredits > 0 ? `This adds ${freeCredits} free credits to your account, for writing your CV, statement of purpose and more.` : 'This confirms that this address is yours.'}</p>
    <a href="${url}" style="display:inline-block;background:#2266b1;color:#ffffff;padding:14px 28px;border-radius:10px;text-decoration:none;font-weight:700;">Confirm my email</a>
    <p style="margin:24px 0 0;font-size:14px;line-height:21px;color:#4b5a70;">The link works for ${LINK_DAYS} days. If you did not join Xcel360, you can ignore this email.</p>
  </div>
</div></body></html>`,
  }, { keepHours: LINK_DAYS * 24 })
  return 'sent'
}

/** The person showed they can read this inbox: give the credits that were waiting. Safe to repeat. */
export async function emailIsConfirmed(userId: string): Promise<void> {
  await prisma.user.updateMany({ where: { id: userId, emailVerified: null }, data: { emailVerified: new Date() } })
  await ensureWallet(userId)
  await payReferral(userId)
}

/** Opened from the email. Opening it again is harmless. */
export async function confirmWithLink(token: string): Promise<{ userId: string } | null> {
  const row = await prisma.verificationToken.findUnique({ where: { token: code(token) } })
  if (!row || row.expires < new Date()) return null
  if (!(await prisma.user.count({ where: { id: row.identifier } }))) return null
  await emailIsConfirmed(row.identifier)
  // Kept until it expires: mail apps and people open links twice, and the second time should not look like a failure
  return { userId: row.identifier }
}
