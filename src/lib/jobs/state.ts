import prisma from '@/lib/prisma'

/**
 * Remembers when each background job ran, in the database, so that several running copies of
 * the site never do the same job twice and a job that failed or was cut off is tried again.
 */
const LEASE_MS = 15 * 60_000 // a run older than this was cut off by a restart
const RETRY_MS = 20 * 60_000
const DAY = 864e5

export const utcDay = (d: Date) => d.toISOString().slice(0, 10)

export interface DailyOptions {
  now?: Date
  /** Attempts a day. 1 for jobs that spend AI credit. */
  tries?: number
  /** Only jobs the morning schedule has started before, so adding a new job never makes it run at an odd hour. */
  knownOnly?: boolean
}
export type DailyResult = { ok: boolean; skipped?: true; error?: string; [k: string]: unknown }

/** Run a job once a day. `missedDays` tells it how many whole days passed without a run (0 normally). */
export async function runDaily(name: string, job: (missedDays: number) => Promise<unknown>, { now = new Date(), tries = 3, knownOnly = false }: DailyOptions = {}): Promise<DailyResult> {
  const today = utcDay(now)
  if (!knownOnly) await prisma.jobState.createMany({ data: { name }, skipDuplicates: true })
  const mine = await prisma.$queryRaw<{ day: string | null }[]>`
    UPDATE "JobState" SET
      "lockedUntil" = ${new Date(now.getTime() + LEASE_MS)},
      "tries" = CASE WHEN "tryDay" = ${today} THEN "tries" + 1 ELSE 1 END,
      "tryDay" = ${today}
    WHERE "name" = ${name} AND "day" IS DISTINCT FROM ${today}
      AND ("lockedUntil" IS NULL OR "lockedUntil" < ${now})
      AND ("tryDay" IS DISTINCT FROM ${today} OR ("tries" < ${tries} AND ("nextAt" IS NULL OR "nextAt" <= ${now})))
    RETURNING "day"`
  if (!mine.length) return { ok: true, skipped: true }
  const last = mine[0].day
  const missed = last ? Math.max(0, Math.round((Date.parse(today) - Date.parse(last)) / DAY) - 1) : 0
  try {
    const result = await job(missed)
    await prisma.jobState.update({ where: { name }, data: { day: today, lockedUntil: null, nextAt: null, error: null } })
    return { ok: true, ...(result && typeof result === 'object' ? result : {}) }
  } catch (e) {
    const error = e instanceof Error ? e.message : 'Unknown'
    console.error(`[jobs] ${name} failed`, e)
    await prisma.jobState.update({ where: { name }, data: { lockedUntil: null, nextAt: new Date(now.getTime() + RETRY_MS), error: error.slice(0, 500) } }).catch(() => {})
    return { ok: false, error }
  }
}

/** Take a job for the next `ms`. False while another copy of the site has it. */
export async function takeTurn(name: string, ms: number): Promise<boolean> {
  const now = new Date()
  const next = new Date(now.getTime() + ms)
  const mine = await prisma.$queryRaw<unknown[]>`
    INSERT INTO "JobState" ("name", "nextAt") VALUES (${name}, ${next})
    ON CONFLICT ("name") DO UPDATE SET "nextAt" = ${next}
      WHERE "JobState"."nextAt" IS NULL OR "JobState"."nextAt" <= ${now}
    RETURNING 1`
  return mine.length > 0
}

/** Change when the job may be taken next: later while it is still running, now when it is done. */
export const nextTurn = (name: string, at: Date) => prisma.jobState.updateMany({ where: { name }, data: { nextAt: at } })

/** Whether the morning run has started this job today. */
export const startedToday = async (name: string) =>
  !!(await prisma.jobState.findFirst({ where: { name, tryDay: utcDay(new Date()) }, select: { name: true } }))
