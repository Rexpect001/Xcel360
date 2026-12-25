/**
 * Christmas 2026: add 50 credits to every account, once.
 * Safe to re-run: each grant has a unique reference, so nobody gets it twice.
 * Sends no notifications or emails.
 *
 *   npx tsx --env-file=.env.local scripts/christmas-credits-2026.ts            (dry run)
 *   npx tsx --env-file=.env.local scripts/christmas-credits-2026.ts --confirm  (writes)
 */
import prisma from '../src/lib/prisma'
import { ensureWallet } from '../src/lib/credits'

const AMOUNT = 50
const PREFIX = 'christmas-2026:'
const confirm = process.argv.includes('--confirm')

async function main() {
  const [users, free, converted, done] = await Promise.all([
    prisma.user.findMany({ select: { id: true, role: true, status: true, profile: { select: { notifyEmail: true, notifyInApp: true } } } }),
    prisma.creditEntry.findMany({ where: { reference: { startsWith: 'free:' } }, select: { userId: true, delta: true } }),
    prisma.creditEntry.findMany({ where: { reference: { startsWith: 'units-v2:' } }, select: { userId: true } }),
    prisma.creditEntry.findMany({ where: { reference: { startsWith: PREFIX } }, select: { userId: true } }),
  ])
  const count = (keys: string[]) => keys.reduce<Record<string, number>>((a, k) => ({ ...a, [k]: (a[k] ?? 0) + 1 }), {})
  const doneIds = new Set(done.map((d) => d.userId))
  const convertedIds = new Set(converted.map((c) => c.userId))
  // Old-unit wallets must be converted BEFORE the gift, or the gift would be multiplied too.
  const legacy = free.filter((f) => f.delta <= 3 && !convertedIds.has(f.userId)).map((f) => f.userId)
  const todo = users.filter((u) => !doneIds.has(u.id))

  console.log('Users:', users.length, count(users.map((u) => `${u.role}/${u.status}`)))
  console.log('Email allowed:', users.filter((u) => u.profile?.notifyEmail !== false).length, '| in-app allowed:', users.filter((u) => u.profile?.notifyInApp !== false).length)
  console.log('Already gifted:', doneIds.size, '| to gift:', todo.length, '| old-unit wallets to convert first:', legacy.length)
  if (!confirm) return console.log('Dry run. Re-run with --confirm to save.')

  for (const id of legacy) await ensureWallet(id)
  const res = await prisma.creditEntry.createMany({
    data: todo.map((u) => ({ userId: u.id, delta: AMOUNT, reason: 'ADMIN', reference: PREFIX + u.id, note: 'Christmas gift from Xcel360' })),
    skipDuplicates: true,
  })
  const check = await prisma.creditEntry.aggregate({ where: { reference: { startsWith: PREFIX } }, _count: true, _sum: { delta: true } })
  console.log('Granted now:', res.count, '| total gifts in DB:', check._count, '| credits:', check._sum.delta)
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1 })
  .finally(() => prisma.$disconnect())
