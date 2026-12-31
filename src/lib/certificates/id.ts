import { randomInt } from 'crypto'
import prisma from '@/lib/prisma'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = prisma as any

const PREFIX = 'XCL360'
// No 0/O, 1/I/L: people type these from paper
const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'

/**
 * Generate the next human-readable certificate ID, e.g. XCL360-2026-001018-7KQF.
 * The random ending means nobody can find other people's certificates by counting
 * (IDs issued before 30 Dec 2026 have none, and keep working). Uses a per-year counter row updated atomically so
 * concurrent generations never collide.
 */
export async function nextCertificateId(year = new Date().getFullYear()): Promise<string> {
  const yearStr = String(year)

  // Atomic increment: upsert + return the new seq inside a single statement.
  const row = await db.certificateSequence.upsert({
    where: { year: yearStr },
    create: { year: yearStr, seq: 1 },
    update: { seq: { increment: 1 } },
  })

  const seq = String(row.seq).padStart(6, '0')
  const ending = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('')
  return `${PREFIX}-${yearStr}-${seq}-${ending}`
}
