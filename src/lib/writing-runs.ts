import { createHash } from 'crypto'
import { Prisma } from '@prisma/client'
import prisma from '@/lib/prisma'
import { finishAiRun } from '@/lib/ai-usage'
import { refundCredit } from '@/lib/credits'

const MINUTE = 60_000
/** Longer than any draft takes, so a run this old was cut off (a restart, for example). */
const STUCK_MS = 10 * MINUTE
const KEEP_MS = 24 * 60 * MINUTE
/** App versions before 15.4 send no request id. The same answers again within this time count as the same tap. */
const NO_ID_MS = 15 * MINUTE

export interface SavedAnswer { text: string; draftId: string | null; [k: string]: unknown }
export interface Run { id: string; startedAt: Date }

/**
 * What makes two requests the same tap. Null when they can't be told apart safely: without an id,
 * "write a new version" of an open draft with the same answers is a real second run.
 */
export function runKey(requestId: unknown, body: { action: string; draftId: unknown } & Record<string, unknown>): { key: string; maxAge: number } | null {
  const hash = createHash('sha256').update(JSON.stringify(body)).digest('base64url')
  if (typeof requestId === 'string' && /^[\w-]{8,64}$/.test(requestId)) return { key: `${requestId}:${hash}`, maxAge: KEEP_MS }
  return body.action === 'generate' && !body.draftId ? { key: `same:${hash}`, maxAge: NO_ID_MS } : null
}

/** Start this run, or find the one already started for the same tap: its answer, or 'busy' when it takes too long. */
export async function startRun(userId: string, { key, maxAge }: { key: string; maxAge: number }, waitMs = 45_000): Promise<{ run: Run } | { answer: SavedAnswer } | 'busy'> {
  const until = Date.now() + waitMs
  const where = { userId_key: { userId, key } }
  for (;;) {
    const startedAt = new Date()
    const mine = await prisma.writingRun.createMany({ data: [{ userId, key, startedAt }], skipDuplicates: true })
    const row = await prisma.writingRun.findUnique({ where })
    if (!row) continue // it failed and was cleared in between: start it here
    if (mine.count) return { run: { id: row.id, startedAt } }

    const age = Date.now() - row.startedAt.getTime()
    const answer = row.result && age < maxAge ? await current(userId, row.result as SavedAnswer) : null
    if (answer) return { answer }
    if (row.result || age > STUCK_MS) {
      const took = await prisma.writingRun.updateMany({
        where: { id: row.id, startedAt: row.startedAt }, data: { startedAt, result: Prisma.DbNull, aiRunId: null },
      })
      if (!took.count) continue
      if (!row.result && row.aiRunId) {
        await refundCredit(userId, row.aiRunId)
        await finishAiRun(row.aiRunId, { outcome: 'cut-off' }, false).catch(console.error)
      }
      return { run: { id: row.id, startedAt } }
    }
    if (Date.now() > until) return 'busy'
    await new Promise((r) => setTimeout(r, 1500))
  }
}

/** The answer with the draft as it is now, so edits made since are not replaced. Null when that draft was deleted. */
async function current(userId: string, answer: SavedAnswer): Promise<SavedAnswer | null> {
  if (!answer.draftId) return answer
  const draft = await prisma.writingDraft.findFirst({ where: { id: answer.draftId, userId, trashedAt: null }, select: { output: true } })
  return draft && { ...answer, text: draft.output }
}

export const noteCharge = (run: Run, aiRunId: string) => prisma.writingRun.updateMany({ where: run, data: { aiRunId } })

/** Keep the answer for a repeat, or clear a failed run so the next tap starts again. */
export async function endRun(run: Run, answer: SavedAnswer | null): Promise<void> {
  if (answer) await prisma.writingRun.updateMany({ where: run, data: { result: answer as unknown as Prisma.InputJsonValue } })
  else await prisma.writingRun.deleteMany({ where: run })
}

export const clearOldRuns = () => prisma.writingRun.deleteMany({ where: { startedAt: { lt: new Date(Date.now() - KEEP_MS) } } })
