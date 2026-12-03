import Anthropic from '@anthropic-ai/sdk'
import { z } from 'zod/v4' // the SDK's zodOutputFormat needs the v4 API
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import prisma from '@/lib/prisma'
import { REGION_TOKENS, nationalityAllowed } from './countries'

/**
 * Phase 2: hard eligibility.
 *
 * A scholarship a student cannot apply for is a bad suggestion however well it
 * matches their field, so these checks remove listings before ranking.
 * Only clear conflicts block: when either side is missing, the result is "unknown".
 */

export type EligibilityProfile = {
  nationality?: string | null
  birthYear?: number | null
  degreeClass?: string | null
  cgpa?: number | null
  cgpaScale?: number | null
  workYears?: number | null
  gender?: string | null
  graduationYear?: number | null
}

export type EligibilityListing = {
  eligibleNationalities?: string[] | null
  minAge?: number | null
  maxAge?: number | null
  minDegreeClass?: string | null
  minWorkYears?: number | null
  maxYearsSinceGraduation?: number | null
  genderOnly?: string | null
  deadline?: Date | string | null
  eligibilityParsedAt?: Date | string | null
}

export interface EligibilityResult {
  status: 'eligible' | 'ineligible' | 'unknown'
  /** Why the student can't apply, in plain words. */
  blockers: string[]
}

const CLASS_RANK: Record<string, number> = { FIRST: 4, SECOND_UPPER: 3, SECOND_LOWER: 2, THIRD: 1, PASS: 0 }
export const DEGREE_CLASS_LABEL: Record<string, string> = {
  FIRST: 'First Class', SECOND_UPPER: 'Second Class Upper (2:1)', SECOND_LOWER: 'Second Class Lower (2:2)', THIRD: 'Third Class', PASS: 'Pass',
}

/** CGPA on any scale -> degree class (Nigerian 5-point bands, scaled). */
export function classFromCgpa(cgpa?: number | null, scale?: number | null): string | null {
  if (cgpa == null || !scale || scale <= 0) return null
  const r = cgpa / scale
  if (r >= 0.9) return 'FIRST'
  if (r >= 0.7) return 'SECOND_UPPER'
  if (r >= 0.48) return 'SECOND_LOWER'
  if (r >= 0.3) return 'THIRD'
  return 'PASS'
}

export function checkEligibility(p: EligibilityProfile | null | undefined, o: EligibilityListing): EligibilityResult {
  if (!p || !o.eligibilityParsedAt) return { status: 'unknown', blockers: [] }
  const blockers: string[] = []
  let checked = 0

  const nat = nationalityAllowed(p.nationality, o.eligibleNationalities)
  if (nat !== null) {
    checked++
    if (!nat) blockers.push(`Not open to citizens of ${p.nationality}`)
  }

  if (p.birthYear && (o.minAge || o.maxAge)) {
    checked++
    const ref = o.deadline ? new Date(o.deadline) : new Date()
    const age = ref.getFullYear() - p.birthYear // may be a year high before the birthday; give the benefit of the doubt
    if (o.maxAge && age - 1 > o.maxAge) blockers.push(`Age limit ${o.maxAge}`)
    if (o.minAge && age < o.minAge) blockers.push(`Minimum age ${o.minAge}`)
  }

  const cls = p.degreeClass ?? classFromCgpa(p.cgpa, p.cgpaScale)
  if (cls && o.minDegreeClass && CLASS_RANK[o.minDegreeClass] !== undefined && CLASS_RANK[cls] !== undefined) {
    checked++
    if (CLASS_RANK[cls] < CLASS_RANK[o.minDegreeClass]) blockers.push(`Needs at least ${DEGREE_CLASS_LABEL[o.minDegreeClass]}`)
  }

  if (p.workYears != null && o.minWorkYears) {
    checked++
    if (p.workYears < o.minWorkYears) blockers.push(`Needs ${o.minWorkYears}+ years of work experience`)
  }

  if (o.genderOnly === 'FEMALE' && p.gender) {
    checked++
    if (p.gender === 'MALE') blockers.push('For women only')
  }

  if (p.graduationYear && o.maxYearsSinceGraduation) {
    checked++
    if (new Date().getFullYear() - p.graduationYear > o.maxYearsSinceGraduation) {
      blockers.push(`For graduates of the last ${o.maxYearsSinceGraduation} years`)
    }
  }

  if (blockers.length) return { status: 'ineligible', blockers }
  return { status: checked > 0 ? 'eligible' : 'unknown', blockers: [] }
}

// ─── Reading eligibility text with AI ────────────────────────────────────────

const ParsedEligibility = z.object({
  eligibleNationalities: z.array(z.string()).describe(
    `Countries whose citizens may apply, as English country names, or these region tokens: ${REGION_TOKENS.join(', ')}. ` +
    'A citizen of ANY entry qualifies. When the text combines conditions (e.g. "Commonwealth countries in Africa"), ' +
    'list the individual countries that meet all of them instead of the region tokens. ' +
    'Empty array when open to all nationalities or when nationality is not mentioned.',
  ),
  minAge: z.number().nullable(),
  maxAge: z.number().nullable(),
  minDegreeClass: z.enum(['FIRST', 'SECOND_UPPER', 'SECOND_LOWER', 'THIRD']).nullable()
    .describe('Minimum degree classification. Convert GPA rules: 3.5/4 or 4.5/5 -> FIRST, 3.0/4 or 3.5/5 -> SECOND_UPPER, 2.5/4 or 2.4/5 -> SECOND_LOWER.'),
  minWorkYears: z.number().nullable(),
  maxYearsSinceGraduation: z.number().nullable(),
  englishTestRequired: z.boolean().nullable(),
  genderOnly: z.enum(['FEMALE']).nullable().describe('FEMALE only when the award is explicitly for women'),
})

// The SDK's types are written against zod 3, but at runtime its helper needs the zod 4 schema
const FORMAT = zodOutputFormat(ParsedEligibility as unknown as Parameters<typeof zodOutputFormat>[0])

const SYSTEM = `You read scholarship and job listings and record their hard eligibility rules.
Record only rules the text states. When the text does not mention a rule, return null (or an empty array).
Do not guess from the host country or the organisation.`

/** The model is set by RECOMMENDER_AI_MODEL; claude-haiku-5-5 costs far less per listing. */
const MODEL = process.env.RECOMMENDER_AI_MODEL || 'claude-opus-5-5'

let client: Anthropic | null = null
function anthropic() {
  if (!process.env.ANTHROPIC_API_KEY) return null
  client ??= new Anthropic()
  return client
}

export async function parseOne(o: { title: string; eligibility: string; description: string | null; country: string }) {
  const ai = anthropic()
  if (!ai) throw new Error('ANTHROPIC_API_KEY is not set')
  const text = [
    `Title: ${o.title}`, `Host country: ${o.country}`,
    `Eligibility:\n${o.eligibility}`,
    o.description ? `Description:\n${o.description.slice(0, 6000)}` : '',
  ].filter(Boolean).join('\n\n')
  const res = await ai.messages.parse({
    model: MODEL,
    max_tokens: 2000,
    system: SYSTEM,
    output_config: { format: FORMAT, ...(MODEL.includes('haiku') ? {} : { effort: 'low' as const }) },
    messages: [{ role: 'user', content: text }],
  })
  if (res.stop_reason === 'refusal') throw new Error('refused')
  const out = res.parsed_output as z.infer<typeof ParsedEligibility> | null
  if (!out) throw new Error('no structured output')
  return out
}

/**
 * Read eligibility for open listings that haven't been read yet, newest first.
 * Stops at `limit` listings or when `budgetMs` runs out, so the daily job stays short.
 */
export async function parseEligibilityBatch({ limit = 40, budgetMs = 40_000, concurrency = 4 } = {}) {
  if (!anthropic()) return { parsed: 0, failed: 0, remaining: null, skipped: 'ANTHROPIC_API_KEY not set' }
  const started = Date.now()
  const todo = await prisma.opportunity.findMany({
    where: { status: 'OPEN', eligibilityParsedAt: null },
    orderBy: { createdAt: 'desc' },
    take: limit,
    select: { id: true, title: true, eligibility: true, description: true, country: true },
  })
  let parsed = 0
  let failed = 0
  const queue = [...todo]
  const worker = async () => {
    while (queue.length && Date.now() - started < budgetMs) {
      const o = queue.shift()!
      try {
        const r = await parseOne(o)
        await prisma.opportunity.update({
          where: { id: o.id },
          data: {
            eligibleNationalities: r.eligibleNationalities.slice(0, 80),
            minAge: r.minAge != null ? Math.round(r.minAge) : null,
            maxAge: r.maxAge != null ? Math.round(r.maxAge) : null,
            minDegreeClass: r.minDegreeClass,
            minWorkYears: r.minWorkYears != null ? Math.round(r.minWorkYears) : null,
            maxYearsSinceGraduation: r.maxYearsSinceGraduation != null ? Math.round(r.maxYearsSinceGraduation) : null,
            englishTestRequired: r.englishTestRequired,
            genderOnly: r.genderOnly,
            eligibilityParsedAt: new Date(),
          },
        })
        parsed++
      } catch (e) {
        failed++
        console.error('[recommender] eligibility parse failed', o.id, e instanceof Error ? e.message : e)
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker))
  const remaining = await prisma.opportunity.count({ where: { status: 'OPEN', eligibilityParsedAt: null } })
  return { parsed, failed, remaining, model: MODEL }
}
