import { createHmac, timingSafeEqual } from 'crypto'
import prisma from '@/lib/prisma'
import { KEY_LINK } from '@/lib/event-feedback'

// The key in a person's feedback link: their registration id plus a signature.
// The id alone is not enough, because the registration form returns it.

function sign(registrationId: string) {
  const secret = process.env.NEXTAUTH_SECRET
  if (!secret) throw new Error('NEXTAUTH_SECRET is not configured')
  return createHmac('sha256', secret).update(`event-feedback:${registrationId}`).digest('hex').slice(0, 32)
}

export const feedbackKey = (registrationId: string) => `${registrationId}.${sign(registrationId)}`

/** The registration a link belongs to, or null when it is missing, altered or for another event. */
export async function registrationForKey(key: unknown, eventId: string): Promise<{ id: string; fullName: string } | null> {
  if (typeof key !== 'string') return null
  const [id, signature = ''] = key.split('.')
  if (!id) return null
  const expected = Buffer.from(sign(id)), given = Buffer.from(signature)
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
  return prisma.eventRegistration.findFirst({ where: { id, eventId }, select: { id: true, fullName: true } })
}

/** Puts each person's own key into the feedback links of a campaign. People who did not register get the shared link. */
export async function feedbackLinkFiller(body: string, emails: string[]): Promise<(html: string, email: string) => string> {
  const eventIds = Array.from(new Set(Array.from(body.matchAll(KEY_LINK), (m) => m[2])))
  if (!eventIds.length) return (html) => html
  const rows = await prisma.eventRegistration.findMany({
    where: { eventId: { in: eventIds }, email: { in: emails.flatMap((e) => [e, e.toLowerCase()]) } },
    orderBy: { createdAt: 'desc' }, // someone registered twice always gets the same (first) one
    select: { id: true, email: true, eventId: true },
  })
  const keys = new Map(rows.map((r) => [`${r.eventId} ${r.email.toLowerCase()}`, feedbackKey(r.id)]))
  return (html, email) => html.replace(KEY_LINK, (_, start, eventId) => start + (keys.get(`${eventId} ${email.toLowerCase()}`) ?? ''))
}
