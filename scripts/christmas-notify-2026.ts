/**
 * Christmas 2026: tell everyone who got the 50-credit gift, in-app and by push.
 * Safe to re-run: a unique dedupeKey per user, and only newly created notices are pushed.
 *
 *   npx tsx --env-file=.env.local scripts/christmas-notify-2026.ts            (dry run)
 *   npx tsx --env-file=.env.local scripts/christmas-notify-2026.ts --confirm  (sends)
 */
import prisma from '../src/lib/prisma'
import { sendPush } from '../src/lib/push'

const TITLE = 'Merry Christmas from Xcel360!'
const MESSAGE = "We've added 50 free credits to your account. Use them on your CV, SOP or cover letter."
const LINK = '/dashboard/billing'
const KEY = 'christmas-2026:'

// sendPush never reports failures, so count Expo's answers here
const tally: Record<string, number> = {}
const add = (k: string, n = 1) => { tally[k] = (tally[k] ?? 0) + n }
const realFetch = globalThis.fetch
globalThis.fetch = async (input, init) => {
  try {
    const res = await realFetch(input, init)
    if (String(input).includes('exp.host')) {
      if (!res.ok) add(`request failed: HTTP ${res.status}`)
      const json = await res.clone().json().catch(() => null)
      for (const t of json?.data ?? []) add(t.status === 'ok' ? 'accepted' : `error: ${t.details?.error ?? t.message}`)
    }
    return res
  } catch (e) { add('request failed: network'); throw e }
}

async function main() {
  const [gifts, users, sent] = await Promise.all([
    prisma.creditEntry.findMany({ where: { reference: { startsWith: KEY } }, select: { userId: true } }),
    prisma.user.findMany({ where: { status: 'ACTIVE' }, select: { id: true, profile: { select: { notifyInApp: true } } } }),
    prisma.notification.findMany({ where: { dedupeKey: { startsWith: KEY } }, select: { userId: true } }),
  ])
  const gifted = new Set(gifts.map((g) => g.userId))
  const done = new Set(sent.map((s) => s.userId))
  const todo = users.filter((u) => gifted.has(u.id) && u.profile?.notifyInApp !== false && !done.has(u.id)).map((u) => u.id)
  const phones = await prisma.pushToken.count({ where: { userId: { in: todo } } })
  console.log('Already notified:', done.size, '| to notify:', todo.length, '| phones:', phones)
  if (!process.argv.includes('--confirm')) return console.log('Dry run. Re-run with --confirm to send.')

  const res = await prisma.notification.createMany({
    data: todo.map((userId) => ({ userId, type: 'GENERAL' as const, title: TITLE, message: MESSAGE, link: LINK, dedupeKey: KEY + userId })),
    skipDuplicates: true,
  })
  console.log('In-app notifications created:', res.count)
  if (res.count !== todo.length) throw new Error('Another run overlapped; push not sent')
  await sendPush(todo.map((userId) => ({ userId, title: TITLE, body: MESSAGE, link: LINK })))
  console.log('Push results:', tally)
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1 })
  .finally(() => prisma.$disconnect())
