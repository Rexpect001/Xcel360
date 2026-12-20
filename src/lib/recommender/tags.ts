import { z } from 'zod/v4' // the SDK's zodOutputFormat needs the v4 API
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import prisma from '@/lib/prisma'
import { FIELD_TAGS, PROGRAM_LEVELS } from '@/types'
import { levelKeys } from '@/lib/matching'
import { MODEL, anthropic } from './eligibility'

/**
 * Subject tags and study levels, filled in by AI where a listing lacks them.
 *
 * "Your field" matches a student's chosen fields against a listing's tags. In Dec 2026
 * two thirds of open listings had only the field "STEM" and no tags, so they could
 * never match a field. This reads each such listing once and adds tags from the same
 * list students choose from (FIELD_TAGS), plus the levels it is open to.
 * Existing tags and levels are kept; this only adds.
 */

const LEVELS = [...PROGRAM_LEVELS, 'Any'] as const
const DONE_KEY = 'recommender_tagged_ids' // listings the AI found no tags for, so they aren't read again
const FIELD_SET = new Set<string>(FIELD_TAGS)
const CANONICAL_LEVELS = new Set(['undergrad', 'masters', 'phd', 'postdoc', 'any'])

const Parsed = z.object({
  fieldTags: z.array(z.enum(FIELD_TAGS as unknown as [string, ...string[]])).max(4).describe(
    'Subject areas this award is for, from the allowed list, most relevant first (at most 4). ' +
    'Empty when it is open to any field of study.',
  ),
  programLevel: z.array(z.enum(LEVELS as unknown as [string, ...string[]])).describe(
    'Study levels it funds. Undergrad = bachelor\'s; Postdoc = after a PhD; Any = all levels. Empty when not stated.',
  ),
})
const FORMAT = zodOutputFormat(Parsed as unknown as Parameters<typeof zodOutputFormat>[0])

const SYSTEM = `You classify scholarship and fellowship listings for a matching service.
Pick subject tags only from the allowed list, and only when the listing names those subjects or clearly targets them.
A general award open to all fields gets no tags. Do not guess from the host country or organisation.`

export const needsTags = (tags: string[]) => !tags.some((t) => FIELD_SET.has(t))
export const needsLevel = (levels: string[]) => !levels.flatMap(levelKeys).some((k) => CANONICAL_LEVELS.has(k))

async function readDone(): Promise<Set<string>> {
  const row = await prisma.siteSetting.findUnique({ where: { key: DONE_KEY } })
  try { return new Set(row ? (JSON.parse(row.value) as string[]) : []) } catch { return new Set() }
}

async function saveDone(done: Set<string>) {
  const value = JSON.stringify(Array.from(done).slice(-5000))
  await prisma.siteSetting.upsert({ where: { key: DONE_KEY }, update: { value }, create: { key: DONE_KEY, value } })
}

export async function classifyOne(o: { title: string; field: string; eligibility: string; description: string | null }) {
  const ai = anthropic()
  if (!ai) throw new Error('ANTHROPIC_API_KEY is not set')
  const text = [
    `Title: ${o.title}`, `Broad field: ${o.field}`,
    `Eligibility:\n${o.eligibility.slice(0, 3000)}`,
    o.description ? `Description:\n${o.description.slice(0, 4000)}` : '',
  ].filter(Boolean).join('\n\n')
  const res = await ai.messages.parse({
    model: MODEL,
    max_tokens: 800,
    system: SYSTEM,
    output_config: { format: FORMAT, ...(MODEL.includes('haiku') ? {} : { effort: 'low' as const }) },
    messages: [{ role: 'user', content: text }],
  })
  if (res.stop_reason === 'refusal') throw new Error('refused')
  const out = res.parsed_output as z.infer<typeof Parsed> | null
  if (!out) throw new Error('no structured output')
  return out
}

/**
 * Tag open scholarship listings that have no subject tag or no clear level, newest first.
 * Stops at `limit` listings or when `budgetMs` runs out, so the daily job stays short.
 */
export async function tagListingsBatch({ limit = 60, budgetMs = 40_000, concurrency = 4 } = {}) {
  if (!anthropic()) return { tagged: 0, failed: 0, remaining: null, skipped: 'ANTHROPIC_API_KEY not set' }
  const started = Date.now()
  const done = await readDone()
  const open = await prisma.opportunity.findMany({
    where: { status: 'OPEN', category: { not: 'JOB' } },
    orderBy: { createdAt: 'desc' },
    select: { id: true, title: true, field: true, fieldTags: true, programLevel: true, eligibility: true, description: true },
  })
  const todo = open.filter((o) => !done.has(o.id) && (needsTags(o.fieldTags) || needsLevel(o.programLevel)))
  const queue = todo.slice(0, limit)
  let tagged = 0, failed = 0, nothingFound = 0
  const worker = async () => {
    while (queue.length && Date.now() - started < budgetMs) {
      const o = queue.shift()!
      try {
        const r = await classifyOne(o)
        const addTags = needsTags(o.fieldTags) ? r.fieldTags.filter((t) => FIELD_SET.has(t)) : []
        const addLevels = needsLevel(o.programLevel) ? r.programLevel : []
        const fieldTags = Array.from(new Set([...addTags, ...o.fieldTags])).slice(0, 12)
        const programLevel = Array.from(new Set([...o.programLevel, ...addLevels]))
        if (addTags.length || addLevels.length) {
          await prisma.opportunity.update({ where: { id: o.id }, data: { fieldTags, programLevel } })
          tagged++
        }
        // Still missing something the AI couldn't find: don't read this listing again
        if (needsTags(fieldTags) || needsLevel(programLevel)) { done.add(o.id); nothingFound++ }
      } catch (e) {
        failed++
        console.error('[recommender] tagging failed', o.id, e instanceof Error ? e.message : e)
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker))
  if (nothingFound) await saveDone(done)
  return { tagged, failed, nothingFound, remaining: Math.max(0, todo.length - tagged - failed - nothingFound), model: MODEL }
}
